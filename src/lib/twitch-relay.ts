import WebSocket from "ws";
import { parseChat } from "./game";

// ===========================================================================
// twitch-relay.ts — reads a Twitch channel's chat anonymously over IRC (WSS)
// using the well-known read-only "justinfan" login. No API keys required.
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
};

type RelayGlobal = {
  ws: WebSocket | null;
  state: RelayStatus;
  want: boolean;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  attempts: number;
};

const g = globalThis as typeof globalThis & { __gribTwitchRelay?: RelayGlobal };

function store(): RelayGlobal {
  if (!g.__gribTwitchRelay) {
    g.__gribTwitchRelay = {
      ws: null,
      want: false,
      reconnectTimer: null,
      attempts: 0,
      state: {
        status: "idle",
        channel: null,
        connectedAt: null,
        lastMessageAt: null,
        messagesSeen: 0,
        effectsApplied: 0,
        lastError: null,
      },
    };
  }
  return g.__gribTwitchRelay;
}

export function relayStatus(): RelayStatus {
  return { ...store().state };
}

function parsePrivmsg(line: string): { nick: string; text: string } | null {
  // :nick!nick@nick.tmi.twitch.tv PRIVMSG #channel :message
  const m = line.match(/^:([^!]+)![^@]*@[^\s]+\s+PRIVMSG\s+#[^\s]+\s+:(.*)$/);
  if (!m) return null;
  return { nick: m[1], text: m[2].replace(/[\u0001]/g, "").trim() };
}

function scheduleReconnect(s: RelayGlobal, channel: string) {
  if (!s.want || s.reconnectTimer) return;
  s.attempts += 1;
  const delay = Math.min(30000, 2000 * Math.min(10, s.attempts));
  s.reconnectTimer = setTimeout(() => {
    s.reconnectTimer = null;
    if (s.want) connectTwitchRelay(channel);
  }, delay);
}

export function connectTwitchRelay(channelRaw: string): RelayStatus {
  const s = store();
  const channel = channelRaw.replace(/^#/, "").replace(/^@/, "").trim().toLowerCase();
  if (!channel) {
    s.state = { ...s.state, status: "error", lastError: "Не указан Twitch-канал" };
    return relayStatus();
  }

  s.want = true;
  s.state.channel = channel;

  if (s.ws && (s.ws.readyState === WebSocket.OPEN || s.ws.readyState === WebSocket.CONNECTING)) {
    const current = s.state;
    if (current.channel === channel) return relayStatus();
    disconnectTwitchRelay();
    s.want = true;
  }

  s.state = { ...s.state, status: "connecting", channel, lastError: null };
  const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443", { handshakeTimeout: 12000 });
  s.ws = ws;

  ws.on("open", () => {
    if (s.ws !== ws) return;
    const nick = `justinfan${Math.floor(10000 + Math.random() * 80000)}`;
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands\r\n");
    ws.send("PASS SCHMOOPIIE\r\n");
    ws.send(`NICK ${nick}\r\n`);
    ws.send(`JOIN #${channel}\r\n`);
    s.attempts = 0;
    s.state = { ...s.state, status: "connected", connectedAt: new Date().toISOString(), lastError: null };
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
              actorName: msg.nick.slice(0, 40),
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
  s.state = { ...s.state, status: "stopped", connectedAt: null };
  return relayStatus();
}
