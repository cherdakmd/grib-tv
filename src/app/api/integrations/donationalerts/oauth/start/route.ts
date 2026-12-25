import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { buildAuthorizeUrl, daConfig } from "@/lib/donationalerts";

export const dynamic = "force-dynamic";

function originOf(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
  return host ? `${proto}://${host}` : "http://localhost:3000";
}

// Starts the DonationAlerts OAuth 2.0 authorization-code flow.
export async function GET(req: Request) {
  const origin = originOf(req);
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${origin}/login?next=/integrations`);

  const cfg = daConfig(origin);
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

  return NextResponse.redirect(buildAuthorizeUrl(state, cfg.redirectUri));
}
