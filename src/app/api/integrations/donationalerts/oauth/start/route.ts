import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { buildAuthorizeUrl, daConfig } from "@/lib/donationalerts";
import { requestOrigin } from "@/lib/integrations/apps";

export const dynamic = "force-dynamic";

function safeNext(value: string | null): string | null {
  if (!value) return null;
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 200) : null;
}

// Starts the DonationAlerts OAuth 2.0 authorization-code flow with the app
// credentials saved in the interface (or DONATIONALERTS_CLIENT_ID/SECRET).
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${origin}/login?next=/integrations`);

  const cfg = await daConfig(origin);
  if (!cfg.configured) {
    return NextResponse.redirect(`${origin}/integrations?da=not_configured`);
  }

  const state = crypto.randomUUID();
  const jar = await cookies();
  jar.set("da_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  if (next) {
    jar.set("da_oauth_next", next, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }

  return NextResponse.redirect(await buildAuthorizeUrl(state, cfg.redirectUri));
}
