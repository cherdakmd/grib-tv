import { getSession } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";
import { providerAppViews, requestOrigin, isProviderId, saveCredentials, clearCredentials } from "@/lib/integrations/apps";
import { twitchStatus } from "@/lib/integrations/twitch";
import { daStatus } from "@/lib/donationalerts";

export const dynamic = "force-dynamic";

// ===========================================================================
// GET  /api/integrations/apps — public, masked view of the OAuth app settings.
// PUT  /api/integrations/apps — save Client ID / Secret (session required).
// DELETE /api/integrations/apps?provider=twitch — forget the credentials.
// ===========================================================================
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  const [apps, twitch, da] = await Promise.all([providerAppViews(origin), twitchStatus(origin), daStatus(origin)]);
  return json({
    apps,
    connections: {
      twitch: {
        connected: twitch.connected,
        configured: twitch.configured,
        login: twitch.login,
        mode: twitch.mode,
        expiresAt: twitch.expiresAt,
        expired: twitch.expired,
      },
      donationalerts: {
        connected: da.connected,
        configured: da.configured,
        accountName: da.accountName,
        expiresAt: da.expiresAt,
        expired: da.expired,
      },
    },
  });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы сохранить приложение.");

  const body = await readBody(req);
  const provider = str(body.provider);
  if (!isProviderId(provider)) return apiError(400, "Неизвестный провайдер. Ожидается twitch или donationalerts.");

  const clientId = str(body.clientId).trim();
  const clientSecret = body.clientSecret === undefined ? null : str(body.clientSecret).trim();
  if (!clientId && !clientSecret) return apiError(400, "Укажите Client ID (и Secret для нового приложения).");

  const credentials = await saveCredentials(provider, {
    clientId,
    clientSecret,
    redirectUri: body.redirectUri === undefined ? null : str(body.redirectUri).trim() || null,
    origin: requestOrigin(req),
  });

  const status = provider === "twitch" ? await twitchStatus(requestOrigin(req)) : await daStatus(requestOrigin(req));
  return json({
    ok: true,
    saved: { provider, configured: credentials.configured, clientId: credentials.clientId, redirectUri: credentials.redirectUri },
    status,
  });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы удалить приложение.");

  const url = new URL(req.url);
  const provider = url.searchParams.get("provider") ?? "";
  if (!isProviderId(provider)) return apiError(400, "Укажите ?provider=twitch или ?provider=donationalerts.");

  await clearCredentials(provider);
  return json({ ok: true, cleared: provider });
}
