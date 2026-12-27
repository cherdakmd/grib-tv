// ===========================================================================
// voice/index.ts — точка входа движка речи.
//
// `synthesizeWav(text, voiceId, { rate, pitch, tune })` → WAV-байты. Движок
// (eSpeak-NG в WASM) и русские словари лежат внутри приложения, поэтому голос
// есть даже там, где в системе нет ни одного speechSynthesis-голоса.
// ===========================================================================

import {
  catalogVoice,
  customToMeta,
  findCustomVoice,
  parseVoice,
  resolveVoiceParams,
  type CustomVoice,
  type Tune,
} from "./catalog";
import { speak, warmup, pcmToWav, VOICE_SAMPLE_RATE, type EngineVoice, type SynthResult } from "./engine";

export {
  VOICE_CATALOG,
  VOICE_GROUPS,
  DEFAULT_VOICE_ID,
  VOICE_PREFIX,
  voiceString,
  parseVoice,
  isGriboVoice,
  catalogVoice,
  resolveVoiceParams,
  voicesByGroup,
  type VoiceMeta,
  type VoiceGroup,
  type Tune,
  type CustomVoice,
  MAX_CUSTOM_VOICES,
  normalizeCustomVoice,
  normalizeCustomVoices,
  customToMeta,
  findCustomVoice,
  voicePackExport,
  voicePackParse,
} from "./catalog";
export { speak, warmup, pcmToWav, VOICE_SAMPLE_RATE, type EngineVoice, type SynthResult } from "./engine";

/** Ограничение на длину фразы: в эфире грибу хватает одной-двух фраз. */
export const MAX_TEXT = 320;

export type WavResult = { wav: Buffer; durationMs: number; voiceLabel: string };

export type SynthOptions = {
  /** Темп 0.6..1.6 — множитель к скорости голоса. */
  rate?: number;
  /** Высота 0.4..1.8 — множитель к высоте голоса. */
  pitch?: number;
  /** Подстройка ползунками поверх каталога. */
  tune?: Partial<Tune>;
  /** Свои голоса пользователя: по ним резолвится `gribo:my-…`. */
  custom?: CustomVoice[];
  /** Готовые параметры движка — для прослушивания ещё не сохранённого голоса. */
  params?: Partial<EngineVoice>;
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
}

/** Строка голоса (`gribo:pirate`, `gribo:my-1`), id каталога или имя системного. */
function engineVoice(idOrVoice: string, opts: SynthOptions): { voice: EngineVoice; label: string } {
  const parsed = parseVoice(idOrVoice);
  const id = parsed.engine === "gribo" ? parsed.id : idOrVoice;
  const own = findCustomVoice(id, opts.custom);
  const meta = own ? customToMeta(own) : catalogVoice(id || undefined);
  const base = resolveVoiceParams(meta.id, opts.tune, opts.custom);

  const override = opts.params ?? {};
  const rateMult = clamp(opts.rate ?? 1, 0.5, 2);
  const pitchMult = clamp(opts.pitch ?? 1, 0.3, 2.2);
  const rate = typeof override.rate === "number" ? override.rate : base.rate * rateMult;
  const pitch = typeof override.pitch === "number" ? override.pitch : base.pitch * pitchMult;

  return {
    label: meta.label,
    voice: {
      ...base,
      ...override,
      rate: Math.round(clamp(rate, 80, 320)),
      pitch: Math.round(clamp(pitch, 0, 99)),
      range: Math.round(clamp(override.range ?? base.range, 0, 100)),
      variant: Math.round(clamp(override.variant ?? base.variant, 0, 7)),
    },
  };
}

/** Текст → WAV. Бросает исключение, если движок не удалось загрузить. */
export async function synthesizeWav(text: string, voiceId: string, opts: SynthOptions = {}): Promise<WavResult> {
  const clean = String(text ?? "").slice(0, MAX_TEXT).trim();
  const { voice, label } = engineVoice(voiceId, opts);
  const result = await speak(clean, voice);
  return { wav: result.wav, durationMs: result.durationMs, voiceLabel: label };
}

/** Грубая оценка длительности до синтеза — чтобы не отдавать в эфир роман. */
export function estimateDurationMs(text: string, rate = 1): number {
  const clean = String(text ?? "").slice(0, MAX_TEXT);
  const letters = clean.replace(/[^а-яё]/giu, "").length;
  return Math.round(letters * 62 / Math.max(0.5, rate) + 120);
}
