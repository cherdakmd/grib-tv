import { applyInfluence, json, readBody } from "@/lib/server";
import { getDonationWebhookToken, normalizeGenericDonation, tokensMatch } from "@/lib/integrations/donations";

export const dynamic = "force-dynamic";

// ===========================================================================
// POST /api/webhooks/donations?token=…  (or header x-grib-token)
//
// Universal donation webhook: any service that can POST JSON can feed the
// mushroom — no OAuth application required.
//   { "username": "Вася", "amount": 300, "currency": "RUB",
//     "message": "На сахар!", "id": "order-42" }
// Aliases: name / donor, sum / value, comment / text. Optional { "data": {…} }.
// ===========================================================================
export async function GET() {
  return json({
    ok: true,
    endpoint: "universal-donation-webhook",
    method: "POST",
    auth: "?token=<token from /integrations> или заголовок x-grib-token",
    body: {
      username: "Вася",
      amount: 300,
      currency: "RUB",
      message: "На сахар!",
      id: "order-42 (optional — дедупликация)",
    },
    docs: "/integrations#donations",
  });
}

export async function POST(req: Request) {
  const expected = await getDonationWebhookToken();
  const url = new URL(req.url);
  const provided =
    url.searchParams.get("token") ??
    req.headers.get("x-grib-token") ??
    (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") ??
    null;

  if (!tokensMatch(expected, provided)) {
    return json({ ok: false, error: "Неверный или отсутствующий токен вебхука. Скопируйте ссылку со страницы «Интеграции»." }, { status: 401 });
  }

  const payload = await readBody(req);
  const donation = normalizeGenericDonation(payload);
  if (!donation.amount || donation.amount <= 0) {
    return json({ ok: true, ignored: true, reason: "amount must be > 0" });
  }

  const result = await applyInfluence({
    source: "donation_alerts",
    actorName: donation.actorName,
    message: donation.message,
    amount: donation.amount,
    currency: donation.currency,
    externalId: donation.externalId,
  });

  return json({ ok: result.status < 300, ...result.body }, { status: result.status });
}
