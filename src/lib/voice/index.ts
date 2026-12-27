// ===========================================================================
// voice/index.ts — точка входа своего движка речи.
//
// `synthesizeWav(text, voiceId, { rate, pitch, tune })` → WAV-байты. Всё
// считается на месте: движок живёт в приложении, поэтому голос есть даже там,
// где в системе нет ни одного русского speechSynthesis-голоса.
// ===========================================================================

import { resolveVoiceParams, catalogVoice, parseVoice } from "./catalog";
import { synthesize, toWav, VOICE_SAMPLE_RATE, type SynthOptions, type Tune } from "./synth";
import { MAX_TEXT, normalizeText, phonemizeWord, textToPhonemes } from "./ru";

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
} from "./catalog";
export { synthesize, toWav, VOICE_SAMPLE_RATE, type VoiceParams, type Tune, type SynthOptions, type SynthResult } from "./synth";
export { MAX_TEXT, normalizeText, phonemizeWord, textToPhonemes, type Phoneme } from "./ru";

export type WavResult = { wav: Buffer; durationMs: number; voiceLabel: string };

/** Синтез в WAV по строке голоса (`gribo:pirate`) или id каталога. */
export function synthesizeWav(text: string, voiceId: string, opts: SynthOptions = {}): WavResult {
  const clean = String(text ?? "").slice(0, MAX_TEXT).trim();
  const parsed = parseVoice(voiceId);
  const id = parsed.engine === "gribo" ? parsed.id : voiceId.startsWith("gribo:") ? voiceId.slice(6) : voiceId;
  const meta = catalogVoice(id || undefined);
  const voice = resolveVoiceParams(meta.id, opts.tune as Partial<Tune> | undefined);
  const result = synthesize(clean, voice, opts);
  return { wav: toWav(result.pcm, result.sampleRate), durationMs: result.durationMs, voiceLabel: meta.label };
}

/** Грубая оценка длительности до синтеза — чтобы не отдавать в эфир роман. */
export function estimateDurationMs(text: string, rate = 1): number {
  const clean = String(text ?? "").slice(0, MAX_TEXT);
  const letters = clean.replace(/[^а-яё]/giu, "").length;
  return Math.round((letters * 78) / Math.max(0.5, rate) + 120);
}
