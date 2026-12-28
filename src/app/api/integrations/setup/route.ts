import { getSession } from "@/lib/auth";
import { apiError, intClamp, json, readBody, str } from "@/lib/server";
import { requestOrigin } from "@/lib/integrations/apps";
import { regenerateDonationWebhookToken } from "@/lib/integrations/donations";
import { getSetupSnapshot, markSetup } from "@/lib/setup";

export const dynamic = "force-dynamic";

// GET /api/integrations/setup — wizard state, connections and the webhook token
// (token only for signed-in streamers; anonymous visitors get the checklist).
export async function GET(req: Request) {
  const session = await getSession();
  const snapshot = await getSetupSnapshot(session, requestOrigin(req));

  // The webhook token is a password: only the signed-in streamer gets it.
  return json({
    ...snapshot,
    webhook: session ? snapshot.webhook : null,
    session,
  });
}

// PATCH { step?, completed?, overlayDone?, reset?, regenerateWebhook? }
export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы сохранить прогресс мастера.");

  const body = await readBody(req);
  const regenerate = Boolean(body.regenerateWebhook);

  await markSetup({
    // Шаг — это число 0…4; строку «abc» превращаем в null и не падаем.
    step: body.step === undefined ? undefined : intClamp(body.step, 0, 4, Number.NaN),
    completed: body.completed === undefined ? undefined : Boolean(body.completed),
    overlayDone: body.overlayDone === undefined ? undefined : Boolean(body.overlayDone),
    reset: body.reset === undefined ? undefined : Boolean(body.reset),
  });

  if (regenerate) {
    const token = await regenerateDonationWebhookToken();
    const base = requestOrigin(req);
    return json({
      ok: true,
      webhook: { token, url: `${base}/api/webhooks/donations?token=${token}` },
      snapshot: await getSetupSnapshot(session, base),
    });
  }

  const snapshot = await getSetupSnapshot(session, requestOrigin(req));
  return json({ ok: true, snapshot });
}

// Small helper for clients that only need the human-readable step name.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы отметить шаг мастера.");

  const body = await readBody(req);
  const step = str(body.step);
  if (!step) return apiError(400, "Укажите шаг.");
  await markSetup({ step: Number(step) || 0 });
  return json({ ok: true, step });
}
