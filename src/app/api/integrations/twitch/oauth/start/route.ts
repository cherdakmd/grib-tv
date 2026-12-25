import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { buildTwitchAuthorizeUrl, twitchStatus } from "@/lib/integrations/twitch";
import { requestOrigin } from "@/lib/integrations/apps";

export const dynamic = "force-dynamic";

function safeNext(value: string | null): string | null {
  if (!value) return null;
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 200) : null;
}

// Starts the Twitch OAuth 2.0 authorization-code flow with the app credentials
// saved in the UI (or TWITCH_CLIENT_ID/SECRET from the environment).
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${origin}/login?next=/integrations`);

  const status = await twitchStatus(origin);
  if (!status.configured) {
    return NextResponse.redirect(`${origin}/integrations?tw=not_configured`);
  }

  const state = crypto.randomUUID();
  const jar = await cookies();
  jar.set("tw_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  if (next) {
    jar.set("tw_oauth_next", next, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }

  const url = await buildTwitchAuthorizeUrl(state, origin);
  if (!url) return NextResponse.redirect(`${origin}/integrations?tw=not_configured`);
  return NextResponse.redirect(url);
}
