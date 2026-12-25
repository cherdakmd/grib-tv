import WebSocket from "ws";
import { parseChat } from "./game";

// ===========================================================================
// twitch-relay.ts — reads a Twitch channel's chat over IRC (WSS).
//
// Works in two modes:
//   * anonymous («justinfan…») — zero setup, no keys, read-only;
//   * authenticated (OAuth token from the UI) — real nickname, stable join,
//     higher rate limits and IRCv3 tags with proper display names.
// Supported commands are forwarded into the influence engine.
// ===========================================================================

export type RelayStatus = {
  status: "idle" | "connecting" | "connected" | "error" | "stopped";
  channel: string | null;
  connectedAt: string | null;
  lastMessageAt: string | null;
  messagesSeen: number;
  effectsApplied: number;
  lastError: string | null;
  authMode: "anonymous" | "token";
  login: string | null;
};

type RelayAuth = { token: string; login: string | null } | null;

type RelayGlobal = {
  ws: WebSocket | null;
  state: RelayStatus;
  want: boolean;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  attempts: number;
  auth: RelayAuth;
  channel: string | null;
  fellBack: boolean;
};

const g = globalThis as typeof globalThis & { __gribTwitchRelay?: RelayGlobal };

function store(): RelayGlobal {
  if (!g.__gribTwitchRelay) {
    g.__gribTwitchRelay = {
      ws: null,
      want: false,
      reconnectTimer: null,
      attempts: 0,
      auth: null,
      channel: null,
      fellBack: false,
      state: {
        status: "idle",
        channel: null,
        connectedAt: null,
        lastMessageAt: null,
        messagesSeen: 0,
        effectsApplied: 0,
        lastError: null,
        authMode: "anonymous",
        login: null,
      },
    };
  }
  return g.__gribTwitchRelay;
}

export function relayStatus(): RelayStatus {
  return { ...store().state };
}

/** IRCv3 tags: "@display-name=Foo;user-id=1 :nick!nick@… PRIVMSG #ch :hi" */
function parsePrivmsg(line: string): { nick: string; displayName: string; text: string } | null {
  let rest = line;
  let displayName = "";
  if (rest.startsWith("@")) {
    const space = rest.indexOf(" ");
    if (space === -1) return null;
    const tags = rest.slice(1, space);
    rest = rest.slice(space + 1);
    for (const pair of tags.split(";")) {
      const [key, value] = pair.split("=");
      if (key === "display-name" && value) displayName = value.replace(/\\s/g, " ");
    }
  }
  const m = rest.match(/^:([^!]+)![^@]*@[^\s]+\s+PRIVMSG\s+#[^\s]+\s+:(.*)$/);
  if (!m) return null;
  return { nick: m[1], displayName: displayName || m[1], text: m[2].replace(/[\u0001]/g, "").trim() };
}

function scheduleReconnect(s: RelayGlobal, channel: string) {
  if (!s.want || s.reconnectTimer) return;
  s.attempts += 1;
  const delay = Math.min(30000, 2000 * Math.min(10, s.attempts));
  s.reconnectTimer = setTimeout(() => {
    s.reconnectTimer = null;
    if (s.want) void connectTwitchRelay(channel);
  }, delay);
}

/**
 * Connect to a channel's chat. When a Twitch token is stored (OAuth or manual)
 * the relay authenticates with it; otherwise it falls back to the classic
 * anonymous read-only account.
 */
export async function connectTwitchRelay(channelRaw: string, auth?: RelayAuth): Promise<RelayStatus> {
  const s = store();
  const channel = channelRaw.replace(/^#/, "").replace(/^@/, "").trim().toLowerCase();
  if (!channel) {
    s.state = { ...s.state, status: "error", lastError: "Не указан Twitch-канал" };
    return relayStatus();
  }

  let resolvedAuth = auth;
  if (resolvedAuth === undefined) {
    try {
      const { getTwitchAccessToken } = await import("./integrations/twitch");
      const info = await getTwitchAccessToken();
      resolvedAuth = info ? { token: info.accessToken, login: info.login } : null;
    } catch {
      resolvedAuth = null;
    }
  }

  s.want = true;
  s.channel = channel;

  if (s.ws && (s.ws.readyState === WebSocket.OPEN || s.ws.readyState === WebSocket.CONNECTING)) {
    const sameChannel = s.state.channel === channel;
    const sameAuth = (s.auth?.login ?? null) === (resolvedAuth?.login ?? null);
    if (sameChannel && sameAuth) return relayStatus();
    s.want = false;
    try {
      s.ws.close();
    } catch {
      /* ignore */
    }
    s.ws = null;
    s.want = true;
  }

  s.auth = resolvedAuth;
  s.fellBack = false;
  s.state = {
    ...s.state,
    status: "connecting",
    channel,
    lastError: null,
    authMode: resolvedAuth ? "token" : "anonymous",
    login: resolvedAuth?.login ?? null,
  };

  const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443", { handshakeTimeout: 12000 });
  s.ws = ws;

  ws.on("open", () => {
    if (s.ws !== ws) return;
    const nick = resolvedAuth?.login || `justinfan${Math.floor(10000 + Math.random() * 80000)}`;
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands\r\n");
    ws.send(resolvedAuth ? `PASS oauth:${resolvedAuth.token}\r\n` : "PASS SCHMOOPIIE\r\n");
    ws.send(`NICK ${nick}\r\n`);
    ws.send(`JOIN #${channel}\r\n`);
    s.attempts = 0;
    s.state = {
      ...s.state,
      status: "connected",
      connectedAt: new Date().toISOString(),
      lastError: null,
      authMode: resolvedAuth ? "token" : "anonymous",
      login: resolvedAuth?.login ?? null,
    };
  });

  ws.on("message", (raw) => {
    if (s.ws !== ws) return;
    const text = raw.toString("utf8");
    for (const line of text.split("\r\n")) {
      if (!line) continue;
      if (line.startsWith("PING")) {
        ws.send("PONG :tmi.twitch.tv\r\n");
        continue;
      }

      // Twitch rejects a bad/expired token with a NOTICE — fall back to
      // anonymous reading instead of leaving the stream without chat.
      if (/Login authentication failed|Improperly formatted auth/i.test(line)) {
        if (s.auth && !s.fellBack) {
          s.fellBack = true;
          s.auth = null;
          s.state = {
            ...s.state,
            status: "connecting",
            authMode: "anonymous",
            login: null,
            lastError: "Токен Twitch отклонён — читаем чат анонимно. Подключите токен заново.",
          };
          s.want = false;
          try {
            ws.close();
          } catch {
            /* ignore */
          }
          s.ws = null;
          s.want = true;
          setTimeout(() => void connectTwitchRelay(channel, null), 1200);
        }
        continue;
      }

      const msg = parsePrivmsg(line);
      if (!msg) continue;
      s.state.messagesSeen += 1;
      s.state.lastMessageAt = new Date().toISOString();

      // Only act on commands — plain chatter must not pollute the journal.
      const parsed = parseChat(msg.text);
      if (parsed.kind === "chat") continue;

      void import("./server")
        .then(({ applyInfluence, getSettingsRow }) =>
          getSettingsRow().then((settings) => {
            if (!settings.twitchBotEnabled) return null;
            return applyInfluence({
              source: "twitch_chat",
              actorName: msg.displayName.slice(0, 40),
              message: msg.text.slice(0, 300),
            });
          }),
        )
        .then((res) => {
          if (res && res.status === 200) s.state.effectsApplied += 1;
        })
        .catch((err) => {
          s.state.lastError = err instanceof Error ? err.message : String(err);
        });
    }
  });

  ws.on("error", (err) => {
    if (s.ws !== ws) return;
    s.state = { ...s.state, status: "error", lastError: err instanceof Error ? err.message : String(err) };
  });

  ws.on("close", () => {
    if (s.ws !== ws) return;
    s.ws = null;
    if (s.want) {
      s.state = { ...s.state, status: "connecting", connectedAt: null };
      scheduleReconnect(s, channel);
    } else {
      s.state = { ...s.state, status: "stopped", connectedAt: null };
    }
  });

  return relayStatus();
}

export function disconnectTwitchRelay(): RelayStatus {
  const s = store();
  s.want = false;
  if (s.reconnectTimer) {
    clearTimeout(s.reconnectTimer);
    s.reconnectTimer = null;
  }
  if (s.ws) {
    try {
      s.ws.close();
    } catch {
      /* ignore */
    }
    s.ws = null;
  }
  s.auth = null;
  s.state = { ...s.state, status: "stopped", connectedAt: null };
  return relayStatus();
}
