import { applyInfluence, json, num, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

export async function GET() {
  return json({
    ok: true,
    endpoint: "donationalerts-webhook",
    method: "POST",
    accepts: ["DonationAlerts donation object", "Centrifugo push { result: { data: { data: donation } } }"],
    dedupe: "by donation id (stored as da-<id>)",
    docs: "/integrations",
  });
}

// Accepts the official DonationAlerts donation object (or the Centrifugo
// wrapper used by the realtime API) and runs it through the influence engine.
export async function POST(req: Request) {
  const payload = await readBody(req);

  // Unwrap Centrifugo realtime envelope if present.
  const root = asRecord(payload);
  const wrapped = asRecord(asRecord(asRecord(root?.result)?.data)?.data);
  const d: Record<string, unknown> = wrapped ?? root ?? {};

  const rawId = d.id;
  const externalId = rawId !== undefined && rawId !== null && String(rawId) !== "" ? `da-${String(rawId)}` : null;
  const amount = num(d.amount ?? d.amount_in_user_currency, 0);
  const actorName = str(d.username ?? d.name ?? d.donor_name, "Анонимный донатер");
  const message = str(d.message, "");
  const currency = str(d.currency, "RUB");

  if (amount <= 0) {
    return json({ ok: true, ignored: true, reason: "zero-amount alert" });
  }

  const result = await applyInfluence({
    source: "donation_alerts",
    actorName,
    message,
    amount,
    currency,
    externalId,
  });

  return json({ ok: result.status < 300, ...result.body }, { status: result.status });
}
