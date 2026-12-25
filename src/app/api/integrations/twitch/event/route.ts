import { applyInfluence, json, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

export async function GET() {
  return json({
    ok: true,
    endpoint: "twitch-eventsub-callback",
    method: "POST",
    handles: ["webhook_callback_verification", "channel.chat.message"],
    docs: "/integrations",
  });
}

// Twitch EventSub callback: answers the subscription challenge and turns
// chat messages into influence commands (!чай, !pet, ...).
export async function POST(req: Request) {
  const body = await readBody(req);

  // 1) EventSub webhook verification challenge.
  if (typeof body.challenge === "string" && (body.subscription || body.subscription_type)) {
    return new Response(body.challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  // 2) Notification payload.
  const event = asRecord(body.event) ?? body;
  const messageObj = asRecord(event.message);
  const text =
    (messageObj && typeof messageObj.text === "string" ? messageObj.text : null) ??
    (typeof event.message === "string" ? event.message : null) ??
    (typeof body.message === "string" ? body.message : null);
  const chatter =
    (typeof event.chatter_user_name === "string" ? event.chatter_user_name : null) ??
    (typeof event.user_name === "string" ? event.user_name : null) ??
    (typeof body.user === "string" ? body.user : null);

  if (text && text.trim()) {
    const result = await applyInfluence({
      source: "twitch_chat",
      actorName: str(chatter, "Зритель Twitch"),
      message: text,
    });
    return json({ ok: result.status < 300, ...result.body }, { status: result.status });
  }

  // Other EventSub types (online/follow/...) — acknowledge.
  return json({ ok: true, received: true });
}
