import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { daConfig, exchangeCode } from "@/lib/donationalerts";
import { requestOrigin } from "@/lib/integrations/apps";

export const dynamic = "force-dynamic";

function safeNext(value: string | undefined): string | null {
  if (!value) return null;
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 200) : null;
}

function redirectWith(origin: string, next: string | null, value: string): NextResponse {
  const target = new URL(next ?? "/integrations", origin);
  target.searchParams.set("da", value);
  return NextResponse.redirect(target);
}

// Exchanges ?code for an access token and stores it for donation polling.
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const jar = await cookies();
  const storedState = jar.get("da_oauth_state")?.value;
  const next = safeNext(jar.get("da_oauth_next")?.value);
  jar.delete("da_oauth_state");
  jar.delete("da_oauth_next");

  if (error) return redirectWith(origin, next, "denied");
  if (!code) return redirectWith(origin, next, "no_code");
  if (!storedState || storedState !== state) return redirectWith(origin, next, "bad_state");

  const cfg = await daConfig(origin);
  const result = await exchangeCode(code, cfg.redirectUri);
  if (!result.ok) return redirectWith(origin, next, "error");
  return redirectWith(origin, next, "connected");
}
