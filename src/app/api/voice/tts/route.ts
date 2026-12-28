import { NextResponse } from "next/server";
import { MAX_TEXT, NoVoiceError, synthesizeWav } from "@/lib/voice";
import { takeTtsSlot } from "@/lib/voice/guard";
import { normalizeSpeechSettings } from "@/lib/speech";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// /api/voice/tts — нейросетевой голос Piper.
//
// POST { text, voice, rate } → audio/wav
// GET  ?text=…&voice=piper:irina → тот же WAV (удобно проверять и вставлять
//      ссылкой в OBS)
//
// Голос — модель ONNX из папки данных приложения, фонемы — eSpeak-NG (WASM).
// Ни моделей на гигабайт в интернете, ни ключей: считает сам сервер.
// ===========================================================================

type Params = {
  text: string;
  voice: string;
  rate: number;
};

function readParams(source: Record<string, unknown>): Params {
  const speech = normalizeSpeechSettings({
    enabled: true,
    rate: source.rate,
    voice: typeof source.voice === "string" ? source.voice : "",
  });
  return {
    text: String(source.text ?? "").slice(0, MAX_TEXT),
    voice: speech.voice,
    rate: speech.rate,
  };
}

async function synthesizeResponse(params: Params) {
  const text = params.text.trim();
  if (!text) {
    return NextResponse.json({ error: "Пустой текст." }, { status: 400 });
  }
  try {
    const result = await synthesizeWav(text, params.voice, { rate: params.rate });
    return new NextResponse(new Uint8Array(result.wav), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(result.wav.length),
        "Cache-Control": "no-store",
        "X-Duration-Ms": String(result.durationMs),
        "X-Voice": encodeURIComponent(result.voiceLabel),
        "X-Voice-Lang": result.voiceLang || "unknown",
      },
    });
  } catch (error) {
    if (error instanceof NoVoiceError) {
      return NextResponse.json(
        { error: error.message, hint: "Откройте «Настройки → Голос и реплики» и установите голос." },
        { status: 409 },
      );
    }
    const message = error instanceof Error ? error.message : "Не удалось синтезировать речь.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// Синтез не требует входа (его зовёт оверлей в OBS), поэтому держим рамки:
// пара одновременных фраз и лимит на адрес. Иначе десяток зрителей с ссылкой
// на /api/voice/tts положат эфир.
function busyResponse(guard: { error: string; retryAfter: number }) {
  return NextResponse.json(
    { error: guard.error, retryAfter: guard.retryAfter },
    { status: 429, headers: { "Retry-After": String(guard.retryAfter) } },
  );
}

export async function POST(request: Request) {
  const slot = takeTtsSlot(request);
  if (!slot.ok) return busyResponse(slot);

  try {
    let body: Record<string, unknown> = {};
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Нужен JSON." }, { status: 400 });
    }
    return await synthesizeResponse(readParams(body));
  } finally {
    slot.release();
  }
}

export async function GET(request: Request) {
  const slot = takeTtsSlot(request);
  if (!slot.ok) return busyResponse(slot);

  try {
    const url = new URL(request.url);
    return await synthesizeResponse(
      readParams({
        text: url.searchParams.get("text") ?? "",
        voice: url.searchParams.get("voice") ?? undefined,
        rate: url.searchParams.get("rate") ?? undefined,
      }),
    );
  } finally {
    slot.release();
  }
}
