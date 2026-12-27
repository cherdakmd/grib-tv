import { NextResponse } from "next/server";
import { DEFAULT_VOICE_ID, VOICE_CATALOG, VOICE_GROUPS, voiceString } from "@/lib/voice";

export const runtime = "nodejs";

// Каталог своего движка: всё уже внутри приложения, скачивать нечего.
export async function GET() {
  return NextResponse.json({
    engine: "gribo-formant",
    defaultVoice: voiceString(DEFAULT_VOICE_ID),
    groups: VOICE_GROUPS,
    count: VOICE_CATALOG.length,
    voices: VOICE_CATALOG.map((v) => ({
      id: v.id,
      value: voiceString(v.id),
      label: v.label,
      group: v.group,
      tagline: v.tagline,
      tags: v.tags,
      sample: v.sample,
      pitch: v.params.pitch,
      rate: v.params.rate,
      range: v.params.range,
      lang: v.params.lang,
      gender: v.params.gender,
    })),
  });
}
