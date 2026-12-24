import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function doneRedirect(origin: string, status: "connected" | "error"): NextResponse {
  return NextResponse.redirect(`${origin}/integrations?da=${status}`);
}

export async function GET(req: Request) {
  const origin = req.url.split("/api/")[0];
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login?next=/integrations", req.url));

  const clientId = process.env.DONATIONALERTS_CLIENT_ID;
  const clientSecret = process.env.DONATIONALERTS_CLIENT_SECRET;
  const redirectUri = process.env.DONATIONALERTS_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri || !code) return doneRedirect(origin, "error");

  const jar = await cookies();
  if (!state || state !== jar.get("da_oauth_state")?.value) return doneRedirect(origin, "error");
  jar.delete("da_oauth_state");

  const tokenRes = await fetch("https://www.donationalerts.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (!tokenRes.ok) return doneRedirect(origin, "error");
  const tokens = (await tokenRes.json()) as { access_token?: string };

  const meRes = await fetch("https://www.donationalerts.com/api/v1/user", {
    headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json" },
  });
  if (!meRes.ok || !tokens.access_token) return doneRedirect(origin, "error");
  const me = (await meRes.json()) as { data?: { id: number; code?: string; name?: string } };
  const daUser = me.data;
  if (!daUser?.id) return doneRedirect(origin, "error");

  await db
    .update(users)
    .set({
      daUserId: String(daUser.id),
      daAccessToken: tokens.access_token,
      daConnected: true,
    })
    .where(eq(users.id, session.id));

  return doneRedirect(origin, "connected");
}
