import { getSession } from "@/lib/auth";
import { apiError, json } from "@/lib/server";
import { disconnectDonationAlerts, syncDonationAlerts } from "@/lib/donationalerts";

export const dynamic = "force-dynamic";

// POST /api/integrations/donationalerts/sync — pull newest alerts from the API.
// DELETE — forget the stored OAuth token.
export async function POST() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы синхронизировать донаты.");

  const result = await syncDonationAlerts();
  if (!result.ok) return apiError(400, result.error ?? "Синхронизация не удалась", { sync: result });
  return json({ ok: true, sync: result });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы отключить интеграцию.");
  await disconnectDonationAlerts();
  return json({ ok: true, disconnected: true });
}
