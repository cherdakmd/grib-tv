import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, publicUser, setSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

function doneRedirect(origin: string, status: "connected" | "error"): NextResponse {
  return NextResponse.redirect(`${origin}/integrations?twitch=${status}`);
}

export async function GET(req: Request) {
  const origin = req.url.split("/api/")[0];
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  const redirectUri = process.env.TWITCH_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri || !code) return doneRedirect(origin, "error");

  const jar = await cookies();
  if (!state || state !== jar.get("twitch_oauth_state")?.value) return doneRedirect(origin, "error");
  jar.delete("twitch_oauth_state");

  // Exchange code for tokens.
  const tokenRes = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) return doneRedirect(origin, "error");
  const tokens = (await tokenRes.json()) as { access_token?: string; refresh_token?: string };

  // Fetch Twitch profile.
  const userRes = await fetch("https://api.twitch.tv/helix/users", {
    headers: { Authorization: `Bearer ${tokens.access_token}`, "Twitch-Client-Id": clientId },
  });
  if (!userRes.ok) return doneRedirect(origin, "error");
  const payload = (await userRes.json()) as { data?: Array<{ id: string; login: string; display_name: string; email?: string }> };
  const twitchUser = payload.data?.[0];
  if (!twitchUser) return doneRedirect(origin, "error");

  const existing = await db.query.users.findFirst({ where: eq(users.twitchUserId, twitchUser.id) });
  let userRow = existing ?? null;

  if (!userRow) {
    // Link to the currently signed-in account when possible.
    const { getSession } = await import("@/lib/auth");
    const session = await getSession();
    if (session) {
      userRow = await db.query.users.findFirst({ where: eq(users.id, session.id) }) ?? null;
    }
  }

  if (userRow) {
    await db
      .update(users)
      .set({
        twitchUserId: twitchUser.id,
        twitchChannel: twitchUser.login,
        twitchConnected: true,
        twitchAccessToken: tokens.access_token ?? null,
        twitchRefreshToken: tokens.refresh_token ?? null,
      })
      .where(eq(users.id, userRow.id));
  } else {
    const email = twitchUser.email ?? `${twitchUser.login}@twitch.local`;
    const clash = await db.query.users.findFirst({ where: or(eq(users.email, email), eq(users.username, twitchUser.login)) });
    if (clash) return doneRedirect(origin, "error");

    const passwordHash = await hashPassword(randomBytes(24).toString("hex"));
    const inserted = await db
      .insert(users)
      .values({
        username: twitchUser.login,
        email,
        passwordHash,
        displayName: twitchUser.display_name || twitchUser.login,
        role: "streamer",
        twitchUserId: twitchUser.id,
        twitchChannel: twitchUser.login,
        twitchConnected: true,
        twitchAccessToken: tokens.access_token ?? null,
        twitchRefreshToken: tokens.refresh_token ?? null,
      })
      .returning();
    userRow = inserted[0] ?? null;
  }

  if (!userRow) return doneRedirect(origin, "error");
  await setSessionCookie(publicUser(userRow));
  return doneRedirect(origin, "connected");
}
