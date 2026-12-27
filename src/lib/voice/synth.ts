// ===========================================================================
// voice/synth.ts — свой голосовой движок: формантный синтезатор речи.
//
// Ни моделей, ни mp3, ни сети: источник — глоттальные импульсы и шум, фильтр —
// каскад формантных резонаторов (как в классических синтезаторах Кlatt/Pink
// Trombone). Из этого складывается «робот, который понимает по-русски», зато
// он есть всегда и одинаково звучит в браузере, в OBS и в десктопе.
//
// Что умеет: мягкие согласные, редукция гласных, паузы по пунктуации,
// интонация (точка ниже, вопрос вверх), вибрато, дыхание, хрипотца — из этого
// каталог голосов собирает характеры.
// ===========================================================================

import { textToPhonemes, type Phoneme } from "./ru";

export const VOICE_SAMPLE_RATE = 22050;

export type VoiceParams = {
  id: string;
  /** Базовая высота, Гц. */
  f0: number;
  /** Масштаб формантов: 1 — мужской тракт, 1.18 — женский/детский. */
  formant: number;
  /** Дыхание 0..1 — сколько шума подмешивать в голос. */
  breath: number;
  /** Хрипотца 0..1 — дрожание периода и шершавая огибающая. */
  rough: number;
  /** Своя скорость 0.7..1.3 (умножается на темп настроек). */
  speed: number;
  /** Вибрато: частота Гц и глубина (доля от f0). */
  vibrato: number;
  vibratoDepth: number;
  /** Носовой призвук 0..1. */
  nasal: number;
  /** Насколько живая интонация: 0 — робот, 1 — обычная речь. */
  intonation: number;
  /** Яркость: подъём высоких формант. */
  bright: number;
};

export type Tune = { f0: number; formant: number; breath: number; rough: number };

export type SynthOptions = {
  /** Темп речи 0.6..1.6. */
  rate?: number;
  /** Высота 0.4..1.8. */
  pitch?: number;
  /** Ручная подстройка поверх голоса каталога (0 = как в голосе). */
  tune?: Partial<Tune>;
  sampleRate?: number;
};

export type SynthResult = {
  pcm: Float32Array;
  sampleRate: number;
  durationMs: number;
  phonemes: Phoneme[];
};

// ---------------------------------------------------------------------------
// Форманты. Числа — «мужской» тракт: женский и детский голос получает их
// через formant > 1.
// ---------------------------------------------------------------------------

const VOWELS: Record<string, [number, number, number, number]> = {
  A: [720, 1240, 2550, 3400],
  O: [470, 840, 2560, 3400],
  U: [320, 760, 2320, 3300],
  I: [300, 2200, 2960, 3600],
  E: [520, 1880, 2540, 3400],
  Y: [330, 1480, 2320, 3300],
};

const SCHWA: [number, number, number, number] = [520, 1500, 2500, 3400];

/** Локусы согласных — куда тянутся форманты во время шума/смычки. */
const CONS: Record<string, [number, number, number, number]> = {
  P: [300, 900, 2200, 3300],
  B: [280, 900, 2200, 3300],
  T: [300, 1750, 2600, 3450],
  D: [300, 1700, 2550, 3400],
  K: [300, 1900, 2400, 3300],
  G: [300, 1850, 2350, 3300],
  F: [360, 1100, 2200, 3300],
  V: [340, 1150, 2200, 3300],
  S: [400, 1700, 2650, 3800],
  Z: [400, 1700, 2600, 3700],
  Q: [420, 1600, 2150, 3300],
  W: [400, 1500, 2100, 3200],
  X: [420, 1500, 2300, 3300],
  C: [400, 1700, 2600, 3700],
  H: [420, 1900, 2500, 3500],
  M: [280, 900, 2200, 3200],
  N: [280, 1600, 2500, 3300],
  L: [340, 1100, 2700, 3400],
  R: [400, 1300, 2400, 3300],
  J: [280, 2150, 2900, 3500],
};

/** Шум фрикативных: центр, полоса, амплитуда. */
const FRIC: Record<string, { nf: number; nb: number; amp: number }> = {
  S: { nf: 6200, nb: 2600, amp: 0.5 },
  Z: { nf: 5800, nb: 2400, amp: 0.3 },
  Q: { nf: 2900, nb: 1400, amp: 0.55 },
  W: { nf: 2700, nb: 1300, amp: 0.3 },
  F: { nf: 4200, nb: 4500, amp: 0.24 },
  V: { nf: 4000, nb: 4000, amp: 0.14 },
  X: { nf: 1800, nb: 1300, amp: 0.4 },
  C: { nf: 5200, nb: 2400, amp: 0.45 },
  H: { nf: 3400, nb: 1900, amp: 0.45 },
};

const PLOSIVES = new Set(["P", "B", "T", "D", "K", "G"]);
const AFFRICATES = new Set(["C", "H"]);
const NASALS = new Set(["M", "N"]);
const LIQUIDS = new Set(["L", "R", "J"]);
const VOICED_CONS = new Set(["B", "D", "G", "V", "Z", "W", "M", "N", "L", "R", "J"]);

type Target = { f: [number, number, number, number]; av: number; ah: number; nf: number; nb: number };

function mix(a: [number, number, number, number], b: [number, number, number, number], t: number): [number, number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

function scaleFormants(f: [number, number, number, number], voice: VoiceParams, phoneme: Phoneme): [number, number, number, number] {
  let out: [number, number, number, number] = f;
  if (phoneme.soft) {
    // Палатализация: F2 и F3 вверх — «мягкое» звучание.
    out = [out[0] * 1.02, out[1] * 1.16, out[2] * 1.1, out[3] * 1.04];
  }
  if (phoneme.vowel && phoneme.reduce && phoneme.reduce > 0) {
    out = mix(out, SCHWA, phoneme.reduce === 1 ? 0.22 : 0.45);
  }
  const k = voice.formant;
  return [out[0] * k, out[1] * Math.min(k, 1.25), out[2] * Math.min(k, 1.3), out[3] * Math.min(k, 1.35)];
}

function targetFor(phoneme: Phoneme, voice: VoiceParams): Target {
  const p = phoneme;
  if (p.pause) return { f: [500, 1500, 2500, 3400], av: 0, ah: 0, nf: 3000, nb: 2000 };
  const isVowel = Boolean(p.vowel);
  if (isVowel) {
    const f = VOWELS[p.sym] ?? SCHWA;
    const amp = p.stress ? 1 : p.reduce === 1 ? 0.82 : 0.68;
    return { f: scaleFormants(f, voice, p), av: amp, ah: voice.breath * 0.05, nf: 2500, nb: 2200 };
  }
  const base = CONS[p.sym] ?? [400, 1500, 2500, 3400];
  const f = scaleFormants(base, voice, p);
  const fric = FRIC[p.sym];
  if (fric) {
    const voiced = VOICED_CONS.has(p.sym);
    return {
      f,
      av: voiced ? 0.2 : 0,
      ah: fric.amp * (0.8 + voice.rough * 0.5),
      nf: fric.nf,
      nb: fric.nb,
    };
  }
  if (NASALS.has(p.sym)) return { f, av: 0.5, ah: 0, nf: 2500, nb: 2000 };
  if (p.sym === "R") return { f, av: 0.62, ah: 0, nf: 2500, nb: 2000 };
  if (LIQUIDS.has(p.sym)) return { f, av: p.sym === "J" ? 0.55 : 0.58, ah: 0, nf: 2500, nb: 2000 };
  // Смычные: голос почти выключен, шум даёт взрыв.
  const voiced = VOICED_CONS.has(p.sym);
  return { f, av: voiced ? 0.12 : 0, ah: 0.6, nf: p.sym === "K" || p.sym === "G" ? 2200 : p.sym === "P" || p.sym === "B" ? 1200 : 4200, nb: 2200 };
}

// ---------------------------------------------------------------------------
// Примитивы DSP
// ---------------------------------------------------------------------------

type Resonator = { b1: number; b2: number; a0: number; y1: number; y2: number };

function makeResonator(freq: number, bw: number, sr: number): Resonator {
  const r = Math.exp((-Math.PI * bw) / sr);
  const theta = (2 * Math.PI * freq) / sr;
  const b1 = 2 * r * Math.cos(theta);
  const b2 = -r * r;
  const a0 = 1 - b1 - b2;
  return { b1, b2, a0, y1: 0, y2: 0 };
}

function tuneResonator(res: Resonator, freq: number, bw: number, sr: number): void {
  const r = Math.exp((-Math.PI * bw) / sr);
  const theta = (2 * Math.PI * Math.min(freq, sr / 2 - 200)) / sr;
  const b1 = 2 * r * Math.cos(theta);
  const b2 = -r * r;
  res.b1 = b1;
  res.b2 = b2;
  res.a0 = 1 - b1 - b2;
}

function resonate(res: Resonator, x: number): number {
  const y = res.a0 * x + res.b1 * res.y1 + res.b2 * res.y2;
  res.y2 = res.y1;
  res.y1 = y;
  return y;
}

/** Детерминированный генератор: один и тот же текст звучит одинаково. */
function makeRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Синтез
// ---------------------------------------------------------------------------

export function synthesize(text: string, voice: VoiceParams, opts: SynthOptions = {}): SynthResult {
  const sr = opts.sampleRate ?? VOICE_SAMPLE_RATE;
  const rate = clampNum(opts.rate ?? 1, 0.5, 2);
  const pitch = clampNum(opts.pitch ?? 1, 0.4, 1.8);
  const tune = opts.tune ?? {};

  const phonemes = textToPhonemes(text);
  const speed = (voice.speed || 1) * rate;
  const f0Base = (tune.f0 && tune.f0 > 0 ? tune.f0 : voice.f0) * pitch;

  // Длительности в сэмплах.
  const spans: Array<{ p: Phoneme; start: number; len: number }> = [];
  let cursor = 0;
  for (const p of phonemes) {
    const ms = Math.max(0, p.dur / speed);
    const len = Math.round((ms / 1000) * sr);
    spans.push({ p, start: cursor, len });
    cursor += len;
  }
  const total = cursor;
  const pcm = new Float32Array(total);
  if (total === 0) return { pcm, sampleRate: sr, durationMs: 0, phonemes };

  const question = /[?]\s*$/u.test(text) || /[?]/u.test(text.slice(-3));
  const exclaim = /[!]\s*$/u.test(text);

  // Формантный каскад: F1..F4 + носовая ветка.
  const r1 = makeResonator(500, 70, sr);
  const r2 = makeResonator(1500, 100, sr);
  const r3 = makeResonator(2500, 140, sr);
  const r4 = makeResonator(3400, 220, sr);
  const nasal = makeResonator(250, 120, sr);
  const noiseRes = makeResonator(3000, 2000, sr);
  const tilt = { y: 0 };

  const rand = makeRandom(hashText(text) ^ Math.round(f0Base));
  let current: [number, number, number, number] = [500, 1500, 2500, 3400];
  let phase = 0;
  let jitter = 0;
  let vibPhase = 0;
  let prevFlow = 0;
  let f0Smooth = f0Base;

  for (let s = 0; s < spans.length; s += 1) {
    const { p, start, len } = spans[s];
    const target = targetFor(p, voice);
    const isPause = Boolean(p.pause);
    const from = current;
    const to = target.f;
    // Переход формантов: у гласных плавно, у шума и взрыва — быстро.
    const trans = isPause ? 10 : p.vowel ? 55 : 25;
    const transSamples = Math.max(1, (trans / 1000) * sr);

    // Огибающая сегмента.
    const attackMs = p.vowel ? 14 : 8;
    const releaseMs = p.vowel ? 28 : 16;
    const attack = isPause ? 0 : Math.min(Math.round(len * 0.35), Math.round((attackMs / 1000) * sr));
    const release = isPause ? 0 : Math.min(Math.round(len * 0.4), Math.round((releaseMs / 1000) * sr));

    // Смычные: смычка + взрыв.
    const isPlosive = PLOSIVES.has(p.sym);
    const isAffricate = AFFRICATES.has(p.sym);
    const closure = isPlosive ? Math.round(len * 0.62) : isAffricate ? Math.round(len * 0.35) : 0;
    const burstLen = isPlosive ? Math.max(2, Math.round((10 / 1000) * sr)) : 0;

    for (let i = 0; i < len; i += 1) {
      const n = start + i;
      const tLocal = i / len;
      // Форманты: линейный переход из предыдущего состояния в целевое.
      const k = Math.min(1, i / transSamples);
      const f: [number, number, number, number] = [
        from[0] + (to[0] - from[0]) * k,
        from[1] + (to[1] - from[1]) * k,
        from[2] + (to[2] - from[2]) * k,
        from[3] + (to[3] - from[3]) * k,
      ];
      current = f;

      if (isPause) {
        pcm[n] = 0;
        // Резонаторы «остывают» — иначе пауза звенит хвостом.
        resonate(r1, 0);
        resonate(r2, 0);
        resonate(r3, 0);
        resonate(r4, 0);
        continue;
      }

      // Огибающая громкости.
      let env = 1;
      if (i < attack) env = 0.5 - 0.5 * Math.cos((Math.PI * i) / Math.max(1, attack));
      else if (i > len - release) env = 0.5 - 0.5 * Math.cos((Math.PI * (len - i)) / Math.max(1, release));

      let av = target.av;
      let ah = target.ah;

      if (isPlosive) {
        if (i < closure) {
          // Смычка: тишина, у звонких — «голосовая полоска».
          av = VOICED_CONS.has(p.sym) ? 0.1 : 0;
          ah = 0;
        } else if (i < closure + burstLen) {
          const b = 1 - (i - closure) / burstLen;
          ah = 0.85 * b * b;
          av = VOICED_CONS.has(p.sym) ? 0.12 : 0;
        } else {
          // Небольшая аспирация после взрыва.
          const a = 1 - (i - closure - burstLen) / Math.max(1, len - closure - burstLen);
          ah = 0.18 * a;
          av = av * a;
        }
      } else if (isAffricate) {
        if (i < closure) {
          av = 0;
          ah = 0;
        } else {
          const a = i - closure;
          const rise = Math.min(1, a / Math.max(1, (12 / 1000) * sr));
          ah = target.ah * rise;
        }
      }

      // Высота: склонение фразы, акценты, вибрато, дрожание.
      const timeSec = n / sr;
      const totalSec = Math.max(0.2, total / sr);
      const progress = Math.min(1, timeSec / totalSec);
      let f0 = f0Base;
      const decl = 1.12 - 0.2 * progress;
      const contour = exclaim ? 1.1 : 1;
      let pitchShape = 1 + (decl - 1 + (contour - 1)) * voice.intonation;
      if (question && progress > 0.72) pitchShape *= 1 + ((progress - 0.72) / 0.28) * 0.32 * voice.intonation;
      if (!question && progress > 0.85) pitchShape *= 1 - ((progress - 0.85) / 0.15) * 0.14 * voice.intonation;
      if (p.stress) pitchShape *= 1 + 0.07 * voice.intonation;
      f0 *= pitchShape;

      vibPhase += (2 * Math.PI * voice.vibrato) / sr;
      f0 *= 1 + Math.sin(vibPhase) * voice.vibratoDepth;
      jitter = jitter * 0.86 + (rand() - 0.5) * voice.rough * 0.035;
      f0 *= 1 + jitter;
      f0Smooth = f0Smooth * 0.7 + f0 * 0.3;
      f0 = Math.max(50, Math.min(sr / 4, f0Smooth));

      // Голосовой источник: узкий импульс раз в период. Плоский спектр нужен,
      // чтобы форманты F2/F3 были слышны, а не тонули под -12 дБ/окт.
      let flow = 0;
      const period = Math.max(2, sr / f0);
      phase += 1;
      // Поток спадает экспонентой за ~8% периода: спектр гладкий, без нулей.
      const tau = period * 0.09;
      // Плавная атака (3 сэмпла) убирает щелчок в начале каждого периода.
      flow = Math.exp(-phase / tau) * Math.min(1, phase / 3);
      if (phase >= period) phase -= period;
      const source = flow * 6;
      prevFlow = flow;

      // Шум.
      const white = rand() * 2 - 1;

      // Тракт: каскад формант.
      tuneResonator(r1, f[0], 72 + voice.rough * 30, sr);
      tuneResonator(r2, f[1], 110, sr);
      tuneResonator(r3, f[2], 150 + voice.bright * 40, sr);
      tuneResonator(r4, f[3], 240, sr);

      let voiced = source * av * env;
      voiced = resonate(r1, voiced);
      voiced = resonate(r2, voiced);
      voiced = resonate(r3, voiced);
      voiced = resonate(r4, voiced);

      // Носовая ветка: низкий полюс добавляет «гнусавость».
      const nasalAmount = (NASALS.has(p.sym) ? 0.5 : 0) + voice.nasal * 0.18;
      if (nasalAmount > 0.001) {
        const nz = resonate(nasal, source * av * env);
        voiced = voiced * (1 - nasalAmount * 0.4) + nz * nasalAmount * 0.8;
      }

      let noiseOut = 0;
      if (ah > 0.0001) {
        tuneResonator(noiseRes, target.nf, target.nb, sr);
        noiseOut = resonate(noiseRes, white) * ah * env;
        // Шипящие ярче: подмешиваем сам шум.
        if (target.nf > 4000) noiseOut += white * ah * env * 0.25;
      }

      // Дыхание в голосе: тихий шум на формантах.
      const breathNoise = voice.breath * 0.04 * av * env * (rand() * 2 - 1);

      // Тонкая настройка тембра: мягкий низ + управляемая яркость верха.
      const mixed = voiced + noiseOut + breathNoise;
      tilt.y = tilt.y * 0.8 + mixed * 0.2;
      const high = mixed - tilt.y;
      pcm[n] = tilt.y + high * (0.55 + voice.bright * 1.4);
    }
  }

  // Фейды и нормализация: тишина по краям, пик 0.9.
  const fade = Math.round((6 / 1000) * sr);
  for (let i = 0; i < Math.min(fade, total); i += 1) {
    const g = i / fade;
    pcm[i] *= g;
    pcm[total - 1 - i] *= g;
  }
  let peak = 0;
  for (let i = 0; i < total; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0.0001) {
    const gain = 0.9 / peak;
    for (let i = 0; i < total; i += 1) pcm[i] = Math.max(-1, Math.min(1, pcm[i] * gain));
  }

  return { pcm, sampleRate: sr, durationMs: Math.round((total / sr) * 1000), phonemes };
}

/** PCM → WAV (16 бит, моно). Buffer — значит, можно отдать из route handler. */
export function toWav(pcm: Float32Array, sampleRate: number): Buffer {
  const bytes = pcm.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // моно
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < pcm.length; i += 1) {
    const v = Math.max(-1, Math.min(1, pcm[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

function clampNum(v: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min <= 1 && max >= 1 ? 1 : min;
  return Math.max(min, Math.min(max, n));
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
