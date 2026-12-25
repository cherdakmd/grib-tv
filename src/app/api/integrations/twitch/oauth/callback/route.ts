import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeTwitchCode } from "@/lib/integrations/twitch";
import { requestOrigin } from "@/lib/integrations/apps";
import { connectTwitchRelay, relayStatus } from "@/lib/twitch-relay";

export const dynamic = "force-dynamic";

function safeNext(value: string | undefined): string | null {
  if (!value) return null;
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 200) : null;
}

function redirectWith(origin: string, next: string | null, key: string, value: string): NextResponse {
  const target = new URL(next ?? "/integrations", origin);
  target.searchParams.set(key, value);
  return NextResponse.redirect(target);
}

// Exchanges ?code for a Twitch access token, validates it and stores it.
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const jar = await cookies();
  const storedState = jar.get("tw_oauth_state")?.value;
  const next = safeNext(jar.get("tw_oauth_next")?.value);
  jar.delete("tw_oauth_state");
  jar.delete("tw_oauth_next");

  if (error) return redirectWith(origin, next, "tw", "denied");
  if (!code) return redirectWith(origin, next, "tw", "no_code");
  if (!storedState || storedState !== state) return redirectWith(origin, next, "tw", "bad_state");

  const result = await exchangeTwitchCode(code, origin);
  if (!result.ok) return redirectWith(origin, next, "tw", "error");

  // Apply the new token to a relay that is already running.
  const relay = relayStatus();
  if (relay.channel && (relay.status === "connected" || relay.status === "connecting")) {
    await connectTwitchRelay(relay.channel);
  }

  return redirectWith(origin, next, "tw", "connected");
}
