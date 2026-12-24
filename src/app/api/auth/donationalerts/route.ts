import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { apiError, json } from "@/lib/server";

export const dynamic = "force-dynamic";

// GET /api/auth/donationalerts — begin DonationAlerts OAuth for the signed-in
// account (oauth-user-show + oauth-donation-index + oauth-donation-subscribe).
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.redirect(new URL("/login?next=/integrations", req.url));
  }

  const clientId = process.env.DONATIONALERTS_CLIENT_ID;
  const redirectUri = process.env.DONATIONALERTS_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return json(
      {
        configured: false,
        error: "DonationAlerts OAuth не настроен на сервере.",
        hint: "Задайте DONATIONALERTS_CLIENT_ID, DONATIONALERTS_CLIENT_SECRET и DONATIONALERTS_REDIRECT_URI в окружении (см. .env.example).",
      },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString("base64url");
  const jar = await cookies();
  jar.set("da_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "oauth-user-show oauth-donation-index oauth-donation-subscribe",
    state,
  });
  return NextResponse.redirect(`https://www.donationalerts.com/oauth/authorize?${params.toString()}`);
}
