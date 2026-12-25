import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { daConfig, exchangeCode } from "@/lib/donationalerts";

export const dynamic = "force-dynamic";

function originOf(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
  return host ? `${proto}://${host}` : "http://localhost:3000";
}

// Exchanges ?code for an access token and stores it for donation polling.
export async function GET(req: Request) {
  const origin = originOf(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) return NextResponse.redirect(`${origin}/integrations?da=denied`);
  if (!code) return NextResponse.redirect(`${origin}/integrations?da=no_code`);

  const jar = await cookies();
  const storedState = jar.get("da_oauth_state")?.value;
  jar.delete("da_oauth_state");
  if (!storedState || storedState !== state) {
    return NextResponse.redirect(`${origin}/integrations?da=bad_state`);
  }

  const cfg = daConfig(origin);
  const result = await exchangeCode(code, cfg.redirectUri);
  if (!result.ok) {
    return NextResponse.redirect(`${origin}/integrations?da=error`);
  }
  return NextResponse.redirect(`${origin}/integrations?da=connected`);
}
