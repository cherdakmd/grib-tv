import { NextResponse } from "next/server";
import { DEFAULT_VOICE_ID, VOICE_CATALOG, VOICE_GROUPS, customToMeta, voiceString } from "@/lib/voice";
import type { CustomVoice } from "@/lib/voice";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Свои голоса и дикторы лежат в настройках — отдаём их вместе с каталогом,
// чтобы выбирать одним кликом и в пульте, и в оверлее для OBS.
async function loadCustomVoices(): Promise<CustomVoice[]> {
  try {
    const settings = toSettingsDTO(await getSettingsRow());
    return settings.speech.customVoices ?? [];
  } catch {
    return [];
  }
}

// Каталог своего движка: всё уже внутри приложения, скачивать нечего.
export async function GET() {
  const custom = await loadCustomVoices();
  return NextResponse.json({
    engine: "espeak-ng",
    defaultVoice: voiceString(DEFAULT_VOICE_ID),
    groups: VOICE_GROUPS,
    count: VOICE_CATALOG.length + custom.length,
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
    custom: custom.map((v) => {
      const meta = customToMeta(v);
      return {
        id: v.id,
        value: voiceString(v.id),
        label: meta.label,
        group: meta.group,
        tagline: meta.tagline,
        sample: v.sample ?? "",
        pitch: v.pitch,
        rate: v.rate,
        range: v.range,
        lang: v.lang,
        gender: v.gender,
        kind: v.kind,
      };
    }),
  });
}
