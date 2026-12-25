import { getSession } from "@/lib/auth";
import { apiError, json } from "@/lib/server";
import { runDiagnostics } from "@/lib/diagnostics";
import { ensureDonationPoller } from "@/lib/donation-poller";
import { ensureRewardPoller } from "@/lib/reward-poller";

export const dynamic = "force-dynamic";

// GET /api/diagnostics — проверка всей цепочки «чат/донат → гриб».
// Только для владельца: в ответе логин канала и состояние токенов.
export async function GET() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы запустить проверку подключений.");

  ensureDonationPoller();
  ensureRewardPoller();

  const report = await runDiagnostics();
  return json(report);
}
