import { getSession } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";
import { DEVICE_FLOW_HELP, pollTwitchDeviceFlow, startTwitchDeviceFlow } from "@/lib/integrations/twitch-device";
import { requestOrigin } from "@/lib/integrations/apps";
import { twitchStatus } from "@/lib/integrations/twitch";
import { relayStatus } from "@/lib/twitch-relay";

export const dynamic = "force-dynamic";

// ===========================================================================
// POST /api/integrations/twitch/device
//   { action: "start" }        → user code + verification URI (poll by id)
//   { action: "poll", id }     → pending | connected | expired | denied | error
//
// No redirect URI is involved, so this works on desktop builds, localhost and
// behind any proxy without HTTPS chores.
// ===========================================================================

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы подключить Twitch по коду.");

  const body = await readBody(req);
  const action = str(body.action, "start");

  if (action === "start") {
    const result = await startTwitchDeviceFlow();
    if (!result.ok) return apiError(400, result.error);
    return json({ ...result, help: DEVICE_FLOW_HELP });
  }

  if (action === "poll") {
    const id = str(body.id);
    if (!id) return apiError(400, "Не передан идентификатор сессии подключения.");
    const result = await pollTwitchDeviceFlow(id);
    if (result.status === "connected") {
      return json({
        ...result,
        relay: relayStatus(),
        twitch: await twitchStatus(requestOrigin(req)),
      });
    }
    return json(result);
  }

  return apiError(400, "Неизвестное действие. Доступны: start, poll.");
}
