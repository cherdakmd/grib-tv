// ===========================================================================
// voice/index.ts — точка входа движка речи.
//
// `synthesizeWav(text, voiceId, { rate, pitch, tune })` → WAV-байты. Движок
// (eSpeak-NG в WASM) и русские словари лежат внутри приложения, поэтому голос
// есть даже там, где в системе нет ни одного speechSynthesis-голоса.
// ===========================================================================

import { catalogVoice, parseVoice, resolveVoiceParams, type Tune } from "./catalog";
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
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
}

/** Строка голоса (`gribo:pirate`), id каталога или имя системного → голос движка. */
function engineVoice(idOrVoice: string, opts: SynthOptions): { voice: EngineVoice; label: string } {
  const parsed = parseVoice(idOrVoice);
  const id = parsed.engine === "gribo" ? parsed.id : idOrVoice;
  const meta = catalogVoice(id || undefined);
  const base = resolveVoiceParams(meta.id, opts.tune);
  const rateMult = clamp(opts.rate ?? 1, 0.5, 2);
  const pitchMult = clamp(opts.pitch ?? 1, 0.3, 2.2);
  return {
    label: meta.label,
    voice: {
      ...base,
      rate: Math.round(clamp(base.rate * rateMult, 80, 320)),
      pitch: Math.round(clamp(base.pitch * pitchMult, 0, 99)),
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
