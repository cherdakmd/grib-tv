import { NextResponse } from "next/server";
import { MAX_TEXT, synthesizeWav, type CustomVoice, type EngineVoice } from "@/lib/voice";
import { normalizeSpeechSettings } from "@/lib/speech";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// /api/voice/tts — свой движок речи.
//
// POST { text, voice, rate, pitch, tune } → audio/wav
// GET  ?text=…&voice=gribo:pirate       → тот же WAV (удобно проверять и
//        вставлять ссылкой в OBS)
//
// Считает eSpeak-NG (WASM), установленный вместе с приложением: ни моделей на
// гигабайт, ни сети, ни системных голосов.
// ===========================================================================

type Params = {
  text: string;
  voice: string;
  rate: number;
  pitch: number;
  tune?: unknown;
  /** Готовые параметры движка — для прослушивания ещё не сохранённого голоса. */
  params?: Partial<EngineVoice>;
};

function readParams(source: Record<string, unknown>): Params {
  const speech = normalizeSpeechSettings({
    enabled: true,
    rate: source.rate,
    pitch: source.pitch,
    voice: typeof source.voice === "string" ? source.voice : "",
    tune: source.tune,
  });
  return {
    text: String(source.text ?? "").slice(0, MAX_TEXT),
    voice: speech.voice || "gribo:scoby",
    rate: speech.rate,
    pitch: speech.pitch,
    tune: speech.tune,
    params:
      source.params && typeof source.params === "object" ? (source.params as Partial<EngineVoice>) : undefined,
  };
}

/** Свои голоса лежат в настройках: по ним резолвится `gribo:my-…`. */
async function loadCustomVoices(): Promise<CustomVoice[]> {
  try {
    const settings = toSettingsDTO(await getSettingsRow());
    return settings.speech.customVoices ?? [];
  } catch {
    return [];
  }
}

async function synthesizeResponse(params: Params) {
  const text = params.text.trim();
  if (!text) {
    return NextResponse.json({ error: "Пустой текст: сказать нечего." }, { status: 400 });
  }
  const custom = await loadCustomVoices();
  const { wav, durationMs, voiceLabel } = await synthesizeWav(text, params.voice, {
    rate: params.rate,
    pitch: params.pitch,
    tune: params.tune as { pitch: number; rate: number; range: number },
    custom,
    params: params.params,
  });
  return new NextResponse(new Uint8Array(wav), {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(wav.length),
      "Cache-Control": "no-store",
      "X-Voice": encodeURIComponent(voiceLabel),
      "X-Duration-Ms": String(durationMs),
    },
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return await synthesizeResponse(readParams(body));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Не удалось синтезировать речь." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query: Record<string, unknown> = {
    text: url.searchParams.get("text") ?? "",
    voice: url.searchParams.get("voice") ?? "",
    rate: url.searchParams.get("rate") ?? undefined,
    pitch: url.searchParams.get("pitch") ?? undefined,
  };
  if (!String(query.text).trim()) {
    return NextResponse.json(
      {
        hint: "Свой движок речи. Пример: /api/voice/tts?text=Привет&voice=gribo:scoby",
        voice: "gribo:" + (url.searchParams.get("voice") ?? "scoby"),
      },
      { status: 400 },
    );
  }
  return await synthesizeResponse(readParams(query));
}
