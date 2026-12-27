import { NextResponse } from "next/server";
import { PIPER_PRESETS, listPiperVoices, presetUrls } from "@/lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// /api/voice/catalog — что можно выбрать и что можно поставить.
//
// installed — уже установленные нейросетевые голоса (файлы в папке данных),
// presets   — голоса каталога, которые приложение скачает само,
// system    — голоса ОС приходят из браузера, сервер их не видит.
// ===========================================================================

export async function GET() {
  const installed = await listPiperVoices();
  const base = process.env.GRIB_VOICE_PRESET_BASE || undefined;
  return NextResponse.json({
    engine: "piper",
    defaultVoice: installed[0] ? `piper:${installed[0].id}` : "",
    count: installed.length,
    installed,
    presets: PIPER_PRESETS.map((preset) => ({
      ...preset,
      urls: presetUrls(preset, base),
      installed: installed.some((v) => v.id === preset.id),
    })),
  });
}
