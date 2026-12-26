"use client";

// ===========================================================================
// sound-engine.ts — синтез звуков через Web Audio.
//
// Никаких mp3: каждый сигнал — короткая партитура из нот и шумовых слоёв, а
// «набор» (pack) меняет волну, высоту и длину. Поэтому звук совпадает со стилем
// сцены: 8-бит шипит квадратом, синт тянет пилой, акварель дышит синусами.
//
// Браузер не даёт играть звук до действия пользователя — контекст создаём лениво
// и «будим» на первом клике/тапе (primeAudio).
// ===========================================================================

import { resolvePack, type SoundCueId, type SoundPackChoice, type SoundPackId } from "./sound";

type Note = {
  /** Стартовая частота, Гц. */
  f: number;
  /** Старт относительно начала сигнала, с. */
  at: number;
  /** Длительность, с. */
  dur: number;
  /** Куда глиссандировать, Гц (если нужно). */
  to?: number;
  gain?: number;
};

type NoiseHit = {
  at: number;
  dur: number;
  gain: number;
  filter: "lowpass" | "highpass" | "bandpass";
  freq: number;
  q?: number;
};

type Recipe = { notes: Note[]; noise?: NoiseHit[] };

// --- партитуры ------------------------------------------------------------
const RECIPES: Record<SoundCueId, Recipe> = {
  // --- чат и голос ---
  chat: { notes: [{ f: 880, at: 0, dur: 0.07, gain: 0.22 }, { f: 1180, at: 0.06, dur: 0.07, gain: 0.16 }] },
  talk: {
    notes: [
      { f: 620, at: 0, dur: 0.09, gain: 0.16 },
      { f: 740, at: 0.1, dur: 0.1, gain: 0.14 },
    ],
  },
  sing: {
    notes: [
      { f: 523, at: 0, dur: 0.16, gain: 0.16 },
      { f: 659, at: 0.16, dur: 0.16, gain: 0.15 },
      { f: 784, at: 0.32, dur: 0.3, to: 880, gain: 0.14 },
    ],
  },
  // --- уход за банкой ---
  tea: {
    notes: [
      { f: 420, at: 0, dur: 0.1, to: 300, gain: 0.2 },
      { f: 300, at: 0.1, dur: 0.12, to: 240, gain: 0.16 },
      { f: 240, at: 0.22, dur: 0.14, to: 200, gain: 0.12 },
    ],
    noise: [{ at: 0, dur: 0.34, gain: 0.1, filter: "bandpass", freq: 900, q: 1.2 }],
  },
  bigFeed: {
    notes: [
      { f: 360, at: 0, dur: 0.14, to: 250, gain: 0.2 },
      { f: 280, at: 0.12, dur: 0.16, to: 200, gain: 0.18 },
      { f: 220, at: 0.26, dur: 0.2, to: 165, gain: 0.16 },
      { f: 165, at: 0.46, dur: 0.24, to: 130, gain: 0.12 },
    ],
    noise: [
      { at: 0, dur: 0.55, gain: 0.12, filter: "bandpass", freq: 700, q: 1 },
      { at: 0.2, dur: 0.3, gain: 0.07, filter: "lowpass", freq: 420 },
    ],
  },
  superFeed: {
    notes: [
      { f: 300, at: 0, dur: 0.16, to: 220, gain: 0.2 },
      { f: 250, at: 0.14, dur: 0.18, to: 180, gain: 0.18 },
      { f: 200, at: 0.3, dur: 0.2, to: 150, gain: 0.16 },
      { f: 150, at: 0.5, dur: 0.34, to: 110, gain: 0.14 },
      { f: 392, at: 0.62, dur: 0.3, gain: 0.08 },
    ],
    noise: [
      { at: 0, dur: 0.7, gain: 0.14, filter: "bandpass", freq: 620, q: 0.9 },
      { at: 0.5, dur: 0.4, gain: 0.09, filter: "lowpass", freq: 380 },
    ],
  },
  feast: {
    notes: [
      { f: 523, at: 0, dur: 0.1, gain: 0.16 },
      { f: 659, at: 0.09, dur: 0.1, gain: 0.15 },
      { f: 784, at: 0.18, dur: 0.1, gain: 0.15 },
      { f: 1046, at: 0.27, dur: 0.24, gain: 0.14 },
      { f: 1318, at: 0.33, dur: 0.2, gain: 0.08 },
    ],
    noise: [{ at: 0.27, dur: 0.3, gain: 0.07, filter: "highpass", freq: 2800 }],
  },
  sugar: {
    notes: [
      { f: 1320, at: 0, dur: 0.05, gain: 0.14 },
      { f: 1560, at: 0.05, dur: 0.05, gain: 0.12 },
      { f: 1760, at: 0.1, dur: 0.06, gain: 0.1 },
    ],
    noise: [{ at: 0, dur: 0.18, gain: 0.06, filter: "highpass", freq: 2600 }],
  },
  pet: {
    notes: [
      { f: 300, at: 0, dur: 0.18, to: 360, gain: 0.16 },
      { f: 360, at: 0.18, dur: 0.22, to: 300, gain: 0.12 },
    ],
    noise: [{ at: 0, dur: 0.4, gain: 0.05, filter: "lowpass", freq: 700 }],
  },
  soothe: {
    notes: [
      { f: 392, at: 0, dur: 0.26, gain: 0.15 },
      { f: 523, at: 0.2, dur: 0.34, gain: 0.13 },
      { f: 659, at: 0.42, dur: 0.4, gain: 0.1 },
    ],
  },
  wash: {
    notes: [{ f: 520, at: 0.04, dur: 0.08, to: 420, gain: 0.1 }],
    noise: [
      { at: 0, dur: 0.42, gain: 0.14, filter: "highpass", freq: 1500 },
      { at: 0.12, dur: 0.2, gain: 0.08, filter: "bandpass", freq: 2100, q: 0.8 },
    ],
  },
  sleep: {
    notes: [
      { f: 520, at: 0, dur: 0.22, to: 400, gain: 0.14 },
      { f: 390, at: 0.2, dur: 0.28, to: 300, gain: 0.1 },
    ],
  },
  wake: {
    notes: [
      { f: 520, at: 0, dur: 0.1, gain: 0.14 },
      { f: 700, at: 0.09, dur: 0.1, gain: 0.13 },
      { f: 880, at: 0.18, dur: 0.14, gain: 0.11 },
    ],
  },
  play: {
    notes: [
      { f: 494, at: 0, dur: 0.09, gain: 0.15 },
      { f: 659, at: 0.08, dur: 0.09, gain: 0.14 },
      { f: 494, at: 0.16, dur: 0.09, gain: 0.13 },
      { f: 740, at: 0.24, dur: 0.14, gain: 0.12 },
    ],
  },
  shake: {
    notes: [{ f: 180, at: 0, dur: 0.08, gain: 0.12 }, { f: 180, at: 0.14, dur: 0.08, gain: 0.1 }],
    noise: [
      { at: 0, dur: 0.09, gain: 0.16, filter: "bandpass", freq: 1200, q: 1.4 },
      { at: 0.11, dur: 0.09, gain: 0.14, filter: "bandpass", freq: 1500, q: 1.4 },
      { at: 0.22, dur: 0.1, gain: 0.12, filter: "bandpass", freq: 1800, q: 1.4 },
    ],
  },
  // --- деньги: чем больше сумма, тем богаче ---
  coin: {
    notes: [
      { f: 1046, at: 0, dur: 0.07, gain: 0.16 },
      { f: 1568, at: 0.05, dur: 0.09, gain: 0.1 },
    ],
  },
  donate: {
    notes: [
      { f: 988, at: 0, dur: 0.1, gain: 0.18 },
      { f: 1319, at: 0.08, dur: 0.14, gain: 0.16 },
      { f: 1568, at: 0.16, dur: 0.22, gain: 0.12 },
    ],
  },
  bigDonate: {
    notes: [
      { f: 784, at: 0, dur: 0.12, gain: 0.2 },
      { f: 988, at: 0.1, dur: 0.12, gain: 0.18 },
      { f: 1175, at: 0.2, dur: 0.12, gain: 0.17 },
      { f: 1568, at: 0.3, dur: 0.42, gain: 0.16 },
      { f: 2093, at: 0.34, dur: 0.36, gain: 0.08 },
    ],
    noise: [{ at: 0.3, dur: 0.4, gain: 0.06, filter: "highpass", freq: 3200 }],
  },
  mythicDonate: {
    notes: [
      { f: 659, at: 0, dur: 0.14, gain: 0.2 },
      { f: 880, at: 0.12, dur: 0.14, gain: 0.18 },
      { f: 1046, at: 0.24, dur: 0.16, gain: 0.17 },
      { f: 1318, at: 0.38, dur: 0.18, gain: 0.16 },
      { f: 1760, at: 0.52, dur: 0.5, gain: 0.15 },
      { f: 2637, at: 0.56, dur: 0.4, gain: 0.07 },
    ],
    noise: [
      { at: 0.5, dur: 0.6, gain: 0.08, filter: "highpass", freq: 3600 },
      { at: 0, dur: 0.3, gain: 0.05, filter: "bandpass", freq: 1400, q: 0.7 },
    ],
  },
  // --- рост и здоровье ---
  toxin: {
    notes: [
      { f: 200, at: 0, dur: 0.22, to: 150, gain: 0.18 },
      { f: 155, at: 0.2, dur: 0.24, to: 110, gain: 0.14 },
    ],
    noise: [{ at: 0, dur: 0.4, gain: 0.07, filter: "lowpass", freq: 500 }],
  },
  mutate: {
    notes: [
      { f: 440, at: 0, dur: 0.2, to: 880, gain: 0.14 },
      { f: 660, at: 0.16, dur: 0.24, to: 1320, gain: 0.12 },
      { f: 990, at: 0.3, dur: 0.4, to: 1480, gain: 0.1 },
    ],
  },
  heal: {
    notes: [
      { f: 660, at: 0, dur: 0.16, gain: 0.14 },
      { f: 880, at: 0.14, dur: 0.2, gain: 0.12 },
      { f: 1100, at: 0.3, dur: 0.26, gain: 0.1 },
    ],
  },
  hatch: {
    notes: [
      { f: 520, at: 0, dur: 0.08, gain: 0.16 },
      { f: 660, at: 0.08, dur: 0.1, gain: 0.15 },
      { f: 880, at: 0.18, dur: 0.16, gain: 0.16 },
      { f: 1320, at: 0.3, dur: 0.3, gain: 0.12 },
    ],
    noise: [{ at: 0, dur: 0.16, gain: 0.12, filter: "highpass", freq: 1800 }],
  },
  stage: {
    notes: [
      { f: 523, at: 0, dur: 0.14, gain: 0.17 },
      { f: 659, at: 0.12, dur: 0.14, gain: 0.16 },
      { f: 784, at: 0.24, dur: 0.14, gain: 0.15 },
      { f: 1046, at: 0.36, dur: 0.5, gain: 0.16 },
    ],
  },
  illness: {
    notes: [
      { f: 240, at: 0, dur: 0.18, to: 180, gain: 0.16 },
      { f: 175, at: 0.16, dur: 0.2, to: 140, gain: 0.13 },
    ],
    noise: [{ at: 0, dur: 0.36, gain: 0.1, filter: "bandpass", freq: 420, q: 0.7 }],
  },
};

type PackTweak = {
  wave: OscillatorType;
  /** Множитель высоты. */
  pitch: number;
  /** Множитель длительности. */
  length: number;
  /** Громкость шумовых слоёв. */
  noise: number;
  /** Небольшой рассинхрон-хор для «живого» звучания. */
  detune?: number;
  /** Громкость основного слоя. */
  level: number;
};

const PACKS: Record<SoundPackId, PackTweak> = {
  real: { wave: "sine", pitch: 1, length: 1.15, noise: 1, detune: 4, level: 1 },
  toon: { wave: "triangle", pitch: 1.12, length: 1.05, noise: 0.55, detune: 0, level: 1.05 },
  pixel: { wave: "square", pitch: 1.25, length: 0.62, noise: 0.35, detune: 0, level: 0.72 },
  neon: { wave: "sawtooth", pitch: 0.88, length: 1.45, noise: 0.7, detune: 9, level: 0.8 },
  watercolor: { wave: "sine", pitch: 0.94, length: 1.6, noise: 1.35, detune: 6, level: 0.95 },
};

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ctxOrNull(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Разбудить звук после действия пользователя (политика автозапуска браузеров). */
export function primeAudio(): void {
  const ctx = ctxOrNull();
  if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
}

export function audioState(): "unsupported" | "suspended" | "running" {
  if (typeof window === "undefined") return "suspended";
  const ctx = ctxOrNull();
  if (!ctx) return "unsupported";
  return ctx.state === "running" ? "running" : "suspended";
}

function noiseSource(ctx: AudioContext): AudioBufferSourceNode {
  if (!noiseBuffer) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  return src;
}

function playTone(ctx: AudioContext, dest: GainNode, note: Note, tweak: PackTweak): void {
  const start = ctx.currentTime + note.at;
  const dur = Math.max(0.03, note.dur * tweak.length);
  const osc = ctx.createOscillator();
  osc.type = tweak.wave;
  const f0 = note.f * tweak.pitch;
  osc.frequency.setValueAtTime(f0, start);
  if (note.to) osc.frequency.exponentialRampToValueAtTime(Math.max(40, note.to * tweak.pitch), start + dur);

  const gain = ctx.createGain();
  const peak = Math.max(0.0001, (note.gain ?? 0.15) * tweak.level);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.02, dur * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  osc.connect(gain).connect(dest);
  osc.start(start);
  osc.stop(start + dur + 0.05);

  if (tweak.detune) {
    const second = ctx.createOscillator();
    second.type = tweak.wave;
    second.frequency.setValueAtTime(f0, start);
    if (note.to) second.frequency.exponentialRampToValueAtTime(Math.max(40, note.to * tweak.pitch), start + dur);
    second.detune.setValueAtTime(tweak.detune, start);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, start);
    g2.gain.exponentialRampToValueAtTime(peak * 0.45, start + Math.min(0.03, dur * 0.4));
    g2.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    second.connect(g2).connect(dest);
    second.start(start);
    second.stop(start + dur + 0.05);
  }
}

function playNoise(ctx: AudioContext, dest: GainNode, hit: NoiseHit, tweak: PackTweak): void {
  const start = ctx.currentTime + hit.at;
  const dur = Math.max(0.03, hit.dur * tweak.length);
  const src = noiseSource(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = hit.filter;
  filter.frequency.setValueAtTime(hit.freq, start);
  if (hit.q) filter.Q.setValueAtTime(hit.q, start);
  const gain = ctx.createGain();
  const peak = Math.max(0.0001, hit.gain * tweak.noise);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(filter).connect(gain).connect(dest);
  src.start(start);
  src.stop(start + dur + 0.05);
}

/**
 * Проиграть сигнал. Возвращает false, если браузер ещё не разрешил звук —
 * вызывающий код может показать подсказку «нажмите, чтобы включить звук».
 */
export function playCue(
  cue: SoundCueId,
  options: { pack?: SoundPackChoice; art?: string | null; volume?: number } = {},
): boolean {
  const ctx = ctxOrNull();
  if (!ctx) return false;
  // Контекст мог уснуть после сворачивания вкладки: будим и играем уже после
  // resume, иначе ноты планируются в «замороженном» времени и пропадают.
  if (ctx.state === "suspended") {
    ctx
      .resume()
      .then(() => {
        schedule(ctx, cue, options);
      })
      .catch(() => undefined);
    return false;
  }
  return schedule(ctx, cue, options);
}

function schedule(
  ctx: AudioContext,
  cue: SoundCueId,
  options: { pack?: SoundPackChoice; art?: string | null; volume?: number },
): boolean {
  const pack = resolvePack(options.pack ?? "auto", options.art);
  const tweak = PACKS[pack] ?? PACKS.real;
  const volume = Math.min(100, Math.max(0, options.volume ?? 55)) / 100;
  if (volume <= 0) return true;

  const recipe = RECIPES[cue];
  if (!recipe) return false;

  const master = ctx.createGain();
  master.gain.value = volume * 0.6;
  master.connect(ctx.destination);

  for (const note of recipe.notes) playTone(ctx, master, note, tweak);
  for (const hit of recipe.noise ?? []) playNoise(ctx, master, hit, tweak);

  const totalLength = Math.max(
    ...recipe.notes.map((n) => n.at + n.dur * tweak.length),
    ...(recipe.noise ?? []).map((n) => n.at + n.dur * tweak.length),
  );
  window.setTimeout(() => {
    try {
      master.disconnect();
    } catch {
      /* уже отключён */
    }
  }, (totalLength + 0.4) * 1000);

  return ctx.state === "running";
}

/** Разовые «демо»-последовательности для студии звука. */
export function playSequence(cues: SoundCueId[], options: { pack?: SoundPackChoice; art?: string | null; volume?: number; gapMs?: number } = {}): void {
  const gap = options.gapMs ?? 380;
  cues.forEach((cue, i) => {
    window.setTimeout(() => playCue(cue, options), i * gap);
  });
}
