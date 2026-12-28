// ===========================================================================
// voice/index.ts — точка входа голоса.
//
// `synthesizeWav(text, voice, { rate })` → WAV-байты настоящего нейросетевого
// голоса Piper. Фонемы считает eSpeak-NG (WASM, внутри приложения), звук —
// модель ONNX, установленная в папку данных (см. piper.ts). Ни сервисов, ни
// API-ключей, ни интернета во время речи.
// ===========================================================================

import { parseVoice } from "./catalog";
import { defaultVoiceId, piperSpeak, voiceInfo, NoVoiceError } from "./piper";

export {
  PIPER_PRESETS,
  PIPER_GROUPS,
  PIPER_VOICE_BASE,
  PIPER_VOICE_MIRRORS,
  PIPER_VOICE_PACK_BASE,
  PIPER_PACK_IDS,
  mirrorLabel,
  presetSources,
  presetAllUrls,
  VOICE_PREFIX,
  piperVoiceString,
  parseVoice,
  isEngineVoice,
  presetUrls,
  voiceLabelOf,
  type PiperPreset,
  type PiperVoiceInfo,
  type VoiceSource,
  type ParsedVoice,
} from "./catalog";
export {
  listPiperVoices,
  installVoice,
  removeVoice,
  voiceInfo,
  voicesDir,
  verifyVoice,
  piperSpeak,
  warmupPiper,
  defaultVoiceId,
  NoVoiceError,
  type PiperSynthResult,
} from "./piper";
export { phonemize, pcmToWav, VOICE_SAMPLE_RATE, warmup } from "./engine";

/** Ограничение на длину фразы: в эфире грибу хватает одной-двух фраз. */
export const MAX_TEXT = 320;

export type WavResult = {
  wav: Buffer;
  durationMs: number;
  voiceLabel: string;
  sampleRate: number;
  /** Локаль модели (ru_RU, uk_UA…) — чтобы клиент видел, каким языком говорит. */
  voiceLang: string;
};

export type SynthOptions = {
  /** Темп 0.6..1.6 — множитель к скорости голоса. */
  rate?: number;
  /** Готовый id голоса (если вызывающий уже разобрал строку). */
  voiceId?: string;
};

/**
 * Текст → WAV. Если голос не выбран или его нет — берём первый установленный.
 * Если не установлено ни одного, бросаем NoVoiceError: API отдаст 409 с
 * подсказкой «установите голос».
 */
export async function synthesizeWav(text: string, voice: string, opts: SynthOptions = {}): Promise<WavResult> {
  const parsed = parseVoice(voice);
  let id = opts.voiceId ?? (parsed.engine === "piper" ? parsed.id : "");
  if (!id) id = (await defaultVoiceId()) ?? "";
  if (!id) throw new NoVoiceError();
  const speed = Math.max(0.5, Math.min(2, opts.rate ?? 1));
  const result = await piperSpeak(text, id, { speed });
  const info = await voiceInfo(id);
  return {
    wav: result.wav,
    durationMs: result.durationMs,
    voiceLabel: info?.label ?? result.voiceLabel,
    sampleRate: result.sampleRate,
    voiceLang: info?.lang ?? "",
  };
}

/** Грубая оценка длительности до синтеза — чтобы не отдавать в эфир роман. */
export function estimateDurationMs(text: string, rate = 1): number {
  const clean = String(text ?? "").slice(0, MAX_TEXT);
  const letters = clean.replace(/[^а-яё]/giu, "").length;
  return Math.round((letters * 62) / Math.max(0.5, rate) + 120);
}
