import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { json } from "@/lib/server";

export const dynamic = "force-dynamic";

// GET /api/auth/twitch — begin Twitch OAuth (chat:read + user:read:email).
export async function GET() {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const redirectUri = process.env.TWITCH_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return json(
      {
        configured: false,
        error: "Twitch OAuth не настроен на сервере.",
        hint: "Задайте TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET и TWITCH_REDIRECT_URI в окружении (см. .env.example).",
      },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString("base64url");
  const jar = await cookies();
  jar.set("twitch_oauth_state", state, {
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
    scope: "chat:read user:read:email",
    state,
  });
  return NextResponse.redirect(`https://id.twitch.tv/oauth2/authorize?${params.toString()}`);
}
