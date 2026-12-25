import { getSession } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";
import { requestOrigin } from "@/lib/integrations/apps";
import { connectTwitchWithToken, disconnectTwitch, getTwitchAccessToken, refreshTwitchToken, twitchStatus } from "@/lib/integrations/twitch";
import { connectTwitchRelay, disconnectTwitchRelay, relayStatus } from "@/lib/twitch-relay";

export const dynamic = "force-dynamic";

// GET — everything the UI needs: OAuth app, token state and live relay counters.
export async function GET(req: Request) {
  const [status, token] = await Promise.all([twitchStatus(requestOrigin(req)), getTwitchAccessToken().catch(() => null)]);
  return json({
    twitch: status,
    relay: relayStatus(),
    token: token ? { login: token.login, mode: token.mode, scopes: token.scopes, expiresAt: token.expiresAt } : null,
    help: {
      scopes: status.app.scopes,
      manual: status.manualHelp,
      console: status.app.consoleUrl,
    },
  });
}

// POST { token } — connect by pasting an OAuth token; { action: "refresh" }.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы подключить Twitch.");

  const body = await readBody(req);
  const action = str(body.action, "token");

  if (action === "refresh") {
    const result = await refreshTwitchToken();
    if (!result.ok) return apiError(400, result.error ?? "Не удалось обновить токен.");
    return json({ ok: true, refreshed: true, twitch: await twitchStatus(requestOrigin(req)) });
  }

  const token = str(body.token).trim();
  if (!token) return apiError(400, "Вставьте OAuth-токен Twitch.");

  const result = await connectTwitchWithToken(token);
  if (!result.ok) return apiError(400, result.error ?? "Twitch отклонил токен.");

  // The relay might already be reading chat anonymously — reconnect it right
  // away so the pasted token takes effect without stopping/starting manually.
  const relay = relayStatus();
  if (relay.channel && (relay.status === "connected" || relay.status === "connecting")) {
    await connectTwitchRelay(relay.channel);
  }

  return json({
    ok: true,
    login: result.login,
    relay: relayStatus(),
    twitch: await twitchStatus(requestOrigin(req)),
  });
}

// DELETE — forget the token and stop the authenticated chat relay.
export async function DELETE() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы отключить Twitch.");

  await disconnectTwitch();
  const relay = disconnectTwitchRelay();
  return json({ ok: true, disconnected: true, relay });
}
