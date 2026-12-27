import { NextResponse } from "next/server";
import {
  PIPER_GROUPS,
  PIPER_PRESETS,
  PIPER_VOICE_MIRRORS,
  listPiperVoices,
  presetAllUrls,
  presetSources,
} from "@/lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===========================================================================
// /api/voice/catalog — что можно выбрать и что можно поставить.
//
// installed — уже установленные нейросетевые голоса (файлы в папке данных),
// presets   — каталог голосов: группа, размер, прямые ссылки на все зеркала и
//             все источники (HF, hf-mirror, GitHub-набор) для ручного скачивания,
// groups    — порядок групп для интерфейса,
// system    — голоса ОС приходят из браузера, сервер их не видит.
// ===========================================================================

export async function GET() {
  const installed = await listPiperVoices();
  const custom = (process.env.GRIB_VOICE_PRESET_BASE ?? "").trim();
  const mirrors = custom ? [custom, ...PIPER_VOICE_MIRRORS] : PIPER_VOICE_MIRRORS;
  return NextResponse.json({
    engine: "piper",
    defaultVoice: installed[0] ? `piper:${installed[0].id}` : "",
    count: installed.length,
    installed,
    groups: PIPER_GROUPS,
    mirrors,
    presets: PIPER_PRESETS.map((preset) => ({
      ...preset,
      urls: presetAllUrls(preset, mirrors)[0],
      mirrors: presetAllUrls(preset, mirrors),
      sources: presetSources(preset, mirrors).map((source) => ({
        id: source.id,
        label: source.label,
        kind: source.kind,
        url: source.kind === "zip" ? source.pack ?? "" : source.onnx ?? "",
        onnx: source.onnx ?? "",
        json: source.json ?? "",
      })),
      installed: installed.some((v) => v.id === preset.id),
    })),
  });
}
