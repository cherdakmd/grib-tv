import { NextResponse } from "next/server";
import {
  eventLine,
  generateAiLine,
  normalizeAiSettings,
  aiReadiness,
  rememberEventLine,
  takeAiSlot,
  type AiContext,
} from "@/lib/ai";
import { normalizeSpeechSettings } from "@/lib/speech";
import { getSettingsRow, json, readBody } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// /api/ai/line — одна реплика гриба от языковой модели.
//
// POST { kind, code, name, amount, mood, stage, illnesses, recent, fallback }
//   → 200 { text, source: "ai" | "fallback", error?, ms }
//   → 409 ИИ выключен (с подсказкой, где включить)
//   → 400 провайдер настроен не полностью (нет ключа, модели, адреса)
//   → 429 слишком часто с одного адреса
//
// Роут открыт без входа: его зовёт оверлей в OBS, у которого нет аккаунта.
// Поэтому он же и самый опасный — с ключом от чужого API. Отсюда ограничитель
// по адресу (perMinute из настроек, см. takeAiSlot) и жёсткий потолок в час.
// Даже если всё сломалось, клиент получает заготовку из `fallback` и говорит её:
// тишины в эфире не бывает.
// ===========================================================================

function ipOf(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return (forwarded.split(",")[0] || request.headers.get("x-real-ip") || "local").trim();
}

/** Что пришло от клиента: только известные поля и только строками. */
function readContext(source: Record<string, unknown>): AiContext {
  const text = (value: unknown, limit: number): string =>
    typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
  const list = (value: unknown, limit: number): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, limit).map((item) => item.slice(0, 80)) : [];
  return {
    kind: source.kind === "chatter" ? "chatter" : "event",
    code: text(source.code, 40),
    label: text(source.label, 80),
    name: text(source.name, 60),
    amount: Number.isFinite(Number(source.amount)) ? Math.max(0, Math.round(Number(source.amount))) : 0,
    money: text(source.money, 60),
    mood: text(source.mood, 40),
    stage: text(source.stage, 40),
    illnesses: list(source.illnesses, 6),
    recent: list(source.recent, 6),
  };
}

export async function POST(request: Request) {
  const body = await readBody(request);
  const row = await getSettingsRow();
  const speech = normalizeSpeechSettings(row.speech);
  const ai = normalizeAiSettings(speech.ai);

  if (!ai.enabled) {
    return NextResponse.json(
      { error: "ИИ-реплики выключены.", hint: "Включите их в «Настройки → Голос и реплики → ИИ»." },
      { status: 409 },
    );
  }

  const ready = aiReadiness(ai);
  if (!ready.ok) {
    return NextResponse.json({ error: ready.reason, hint: ready.hint }, { status: 400 });
  }

  const eventId = typeof body.eventId === "string" ? body.eventId.slice(0, 80) : "";
  // Одно событие — одна фраза. Пульт и оверлей открыты одновременно, и без
  // этого кэша каждый спросил бы модель: два запроса из квоты и два разных
  // текста про один донат.
  if (eventId) {
    const known = eventLine(eventId);
    if (known) return json({ text: known, source: "ai", cached: true, ms: 0 });
  }

  const slot = takeAiSlot(ipOf(request), ai.perMinute);
  if (!slot.ok) {
    return NextResponse.json(
      { error: "Слишком часто: модель не успевает отвечать.", retryAfter: slot.retryAfter },
      { status: 429, headers: { "Retry-After": String(slot.retryAfter) } },
    );
  }

  const fallback = typeof body.fallback === "string" ? body.fallback.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const result = await generateAiLine(readContext(body), ai, fallback);
  if (eventId && result.source === "ai") rememberEventLine(eventId, result.text);
  return json({
    text: result.text,
    source: result.source,
    error: result.error,
    ms: result.ms,
  });
}
