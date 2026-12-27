"use client";

// ===========================================================================
// sound-engine.ts — синтез звуков через Web Audio.
//
// Никаких mp3: каждый сигнал — короткая партитура из нот и шумовых слоёв, а
// «набор» (pack) меняет волну, огибающую, панораму и «зал». Поэтому звук
// совпадает со стилем сцены: 8-бит шипит квадратом, синт тянет пилой, лоу-фай
// шуршит пылью.
//
// Схема микширования (снизу вверх):
//
//   ноты/шум ─ панорама ─┬─► sfxBus ─┐
//                        └─► посыл ─► convolver ─► reverbReturn ─┤
//                                                                 ├─► duck ─► limiter ─► master ─► колонки
//                                                           (пауза)          (от клиппинга)   (громкость)
//
// • лимитер не даёт перегрузить эфир, когда залп донатов играет одновременно;
// • «duck» тихо уводит сигналы, пока гриб говорит (настраивается);
// • реверб — процедурный импульс, свой для каждого тембра;
// • троттлинг и потолок полифонии спасают от строчки чата, которая иначе
//   превращается в пулемёт.
//
// Браузер не даёт играть звук до действия пользователя — контекст создаём лениво
// и «будим» на первом клике/тапе (primeAudio).
// ===========================================================================

import { CUE_COOLDOWN_MS, resolvePack, type SoundCueId, type SoundGroup, type SoundPackChoice, type SoundPackId } from "./sound";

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
    notes: [
      { f: 520, at: 0, dur: 0.12, to: 760, gain: 0.14 },
      { f: 700, at: 0.14, dur: 0.16, to: 980, gain: 0.12 },
      { f: 880, at: 0.32, dur: 0.2, to: 640, gain: 0.1 },
    ],
    noise: [
      { at: 0, dur: 0.55, gain: 0.14, filter: "highpass", freq: 1200 },
      { at: 0.18, dur: 0.42, gain: 0.1, filter: "bandpass", freq: 2400, q: 0.8 },
    ],
  },
  sleep: {
    notes: [
      { f: 392, at: 0, dur: 0.3, to: 294, gain: 0.15 },
      { f: 294, at: 0.24, dur: 0.36, to: 220, gain: 0.12 },
      { f: 220, at: 0.55, dur: 0.5, to: 175, gain: 0.08 },
    ],
    noise: [{ at: 0, dur: 0.8, gain: 0.05, filter: "lowpass", freq: 420 }],
  },
  wake: {
    notes: [
      { f: 523, at: 0, dur: 0.1, gain: 0.15 },
      { f: 659, at: 0.1, dur: 0.1, gain: 0.15 },
      { f: 880, at: 0.2, dur: 0.18, gain: 0.14 },
      { f: 1046, at: 0.34, dur: 0.24, gain: 0.1 },
    ],
    noise: [{ at: 0.2, dur: 0.3, gain: 0.05, filter: "highpass", freq: 3200 }],
  },
  play: {
    notes: [
      { f: 660, at: 0, dur: 0.08, gain: 0.14 },
      { f: 550, at: 0.08, dur: 0.08, gain: 0.13 },
      { f: 740, at: 0.16, dur: 0.1, gain: 0.14 },
      { f: 620, at: 0.26, dur: 0.12, gain: 0.1 },
    ],
  },
  shake: {
    notes: [
      { f: 480, at: 0, dur: 0.06, to: 420, gain: 0.14 },
      { f: 520, at: 0.07, dur: 0.06, to: 460, gain: 0.13 },
      { f: 560, at: 0.14, dur: 0.08, to: 500, gain: 0.1 },
    ],
    noise: [{ at: 0, dur: 0.26, gain: 0.1, filter: "bandpass", freq: 1400, q: 1.4 }],
  },
  // --- деньги ---
  coin: {
    notes: [
      { f: 1568, at: 0, dur: 0.07, gain: 0.13 },
      { f: 2093, at: 0.06, dur: 0.14, gain: 0.11 },
    ],
    noise: [{ at: 0, dur: 0.1, gain: 0.05, filter: "highpass", freq: 3600 }],
  },
  donate: {
    notes: [
      { f: 784, at: 0, dur: 0.1, gain: 0.15 },
      { f: 1046, at: 0.09, dur: 0.12, gain: 0.14 },
      { f: 1318, at: 0.2, dur: 0.3, gain: 0.12 },
    ],
    noise: [{ at: 0.2, dur: 0.3, gain: 0.05, filter: "highpass", freq: 3000 }],
  },
  bigDonate: {
    notes: [
      { f: 523, at: 0, dur: 0.12, gain: 0.16 },
      { f: 659, at: 0.1, dur: 0.12, gain: 0.15 },
      { f: 784, at: 0.2, dur: 0.14, gain: 0.15 },
      { f: 1046, at: 0.32, dur: 0.4, gain: 0.14 },
      { f: 1568, at: 0.4, dur: 0.34, gain: 0.08 },
    ],
    noise: [{ at: 0.32, dur: 0.4, gain: 0.07, filter: "highpass", freq: 2600 }],
  },
  mythicDonate: {
    notes: [
      { f: 392, at: 0, dur: 0.16, gain: 0.16 },
      { f: 523, at: 0.14, dur: 0.16, gain: 0.16 },
      { f: 659, at: 0.28, dur: 0.16, gain: 0.15 },
      { f: 784, at: 0.42, dur: 0.2, gain: 0.15 },
      { f: 1046, at: 0.56, dur: 0.5, gain: 0.15 },
      { f: 1568, at: 0.62, dur: 0.6, gain: 0.1 },
    ],
    noise: [
      { at: 0.5, dur: 0.7, gain: 0.09, filter: "highpass", freq: 2200 },
      { at: 0, dur: 0.3, gain: 0.06, filter: "bandpass", freq: 1200, q: 0.8 },
    ],
  },
  // --- здоровье и рост ---
  toxin: {
    notes: [
      { f: 240, at: 0, dur: 0.14, to: 180, gain: 0.16 },
      { f: 190, at: 0.13, dur: 0.16, to: 150, gain: 0.14 },
      { f: 150, at: 0.28, dur: 0.24, to: 110, gain: 0.12 },
    ],
    noise: [{ at: 0, dur: 0.42, gain: 0.1, filter: "lowpass", freq: 380 }],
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
  /** Атака и спад огибающей: множители к «эталонным» 20/1 мс. */
  attack: number;
  release: number;
  /** Доля сигнала, уходящая в «зал» (0–1, умножается на настройку). */
  space: number;
  /** Длина зала в секундах для процедурного импульса. */
  room: number;
  /** Разброс панорамы слоёв, 0–1. */
  spread: number;
  /** Мягкая нелинейность: 0 — чисто, 1 — «перегруз». */
  drive: number;
  /** Дополнительный слой: множитель частоты (2 — октава, 1.5 — квинта). */
  overtone?: number;
  /** Доля этого слоя. */
  overtoneGain?: number;
};

const PACKS: Record<SoundPackId, PackTweak> = {
  real: {
    wave: "sine",
    pitch: 1,
    length: 1.15,
    noise: 1,
    detune: 4,
    level: 1,
    attack: 1.2,
    release: 1.1,
    space: 0.35,
    room: 0.9,
    spread: 0.35,
    drive: 0,
  },
  toon: {
    wave: "triangle",
    pitch: 1.12,
    length: 1.05,
    noise: 0.55,
    level: 1.05,
    attack: 0.7,
    release: 0.8,
    space: 0.18,
    room: 0.5,
    spread: 0.5,
    drive: 0.15,
  },
  pixel: {
    wave: "square",
    pitch: 1.25,
    length: 0.62,
    noise: 0.35,
    level: 0.72,
    attack: 0.35,
    release: 0.4,
    space: 0.08,
    room: 0.35,
    spread: 0.15,
    drive: 0.55,
    overtone: 2,
    overtoneGain: 0.22,
  },
  neon: {
    wave: "sawtooth",
    pitch: 0.88,
    length: 1.45,
    noise: 0.7,
    detune: 9,
    level: 0.8,
    attack: 1.4,
    release: 1.6,
    space: 0.6,
    room: 1.8,
    spread: 0.8,
    drive: 0.3,
  },
  watercolor: {
    wave: "sine",
    pitch: 0.94,
    length: 1.6,
    noise: 1.35,
    detune: 6,
    level: 0.95,
    attack: 2.2,
    release: 1.8,
    space: 0.75,
    room: 2.2,
    spread: 0.65,
    drive: 0,
  },
  // Тёплый лоу-фай: мягкий треугольник, пыль винила, короткий «шкаф».
  lofi: {
    wave: "triangle",
    pitch: 0.96,
    length: 1.3,
    noise: 1.1,
    detune: 7,
    level: 0.95,
    attack: 1.6,
    release: 1.3,
    space: 0.28,
    room: 0.7,
    spread: 0.45,
    drive: 0.35,
    overtone: 0.5,
    overtoneGain: 0.12,
  },
  // Стеклянные колокольчики: октава сверху и длинный зал.
  glass: {
    wave: "sine",
    pitch: 1.05,
    length: 1.2,
    noise: 0.5,
    level: 0.9,
    attack: 0.45,
    release: 1.5,
    space: 0.55,
    room: 1.5,
    spread: 0.7,
    drive: 0,
    overtone: 2,
    overtoneGain: 0.3,
  },
};

// ---------------------------------------------------------------------------
// Шина: контекст, мастер, лимитер, реверб, «пауза» под голос и анализатор
// ---------------------------------------------------------------------------

type Bus = {
  ctx: AudioContext;
  master: GainNode;
  limiter: DynamicsCompressorNode;
  duck: GainNode;
  sfx: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode;
  reverbReturn: GainNode;
  analyser: AnalyserNode;
  /** Сгенерированные импульсы залов по длине (сек). */
  rooms: Map<number, AudioBuffer>;
  noise: AudioBuffer;
};

let bus: Bus | null = null;
/** Насколько приглушать сигналы под голос: 0 — не приглушать. */
let duckAmount = 0;
let duckUntil = 0;
let duckTimer: ReturnType<typeof setTimeout> | null = null;
/** Панорама: выключается настройкой «моно» для стрима. */
let stereoOn = true;

function ctxOrNull(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    return getBus(Ctor)?.ctx ?? null;
  } catch {
    return null;
  }
}

/** Процедурный зал: шум с экспоненциальным затуханием — дёшево и без файлов. */
function makeRoom(ctx: AudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      const tail = 1 - i / length;
      // Плотный ранний отклик и длинный рассеянный хвост.
      data[i] = (Math.random() * 2 - 1) * Math.pow(tail, 2.4) * (i < rate * 0.02 ? 0.6 : 1);
    }
  }
  return buffer;
}

function getBus(Ctor: typeof AudioContext): Bus | null {
  if (bus) return bus;
  let ctx: AudioContext;
  try {
    ctx = new Ctor({ latencyHint: "interactive" });
  } catch {
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }

  const master = ctx.createGain();
  master.gain.value = 0.55;

  // Лимитер: залп донатов не должен уходить в клиппинг.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 12;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.22;

  const duck = ctx.createGain();
  duck.gain.value = 1;

  const sfx = ctx.createGain();
  sfx.gain.value = 1;

  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 1;
  let convolver: ConvolverNode;
  try {
    convolver = ctx.createConvolver();
  } catch {
    // Браузер без свёртки: «зал» заменим на пустой гейн, звук останется.
    convolver = { buffer: null, connect: (next: AudioNode) => next, disconnect: () => undefined } as unknown as ConvolverNode;
  }
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.6;

  sfx.connect(duck);
  reverbSend.connect(convolver).connect(reverbReturn).connect(duck);
  duck.connect(limiter).connect(master).connect(ctx.destination);

  // Индикатор уровня: по нему в студии видно, что звук реально идёт.
  let analyser: AnalyserNode | null = null;
  try {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(analyser);
  } catch {
    analyser = null;
  }

  const noiseLength = Math.floor(ctx.sampleRate * 0.6);
  const noise = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;

  bus = {
    ctx,
    master,
    limiter,
    duck,
    sfx,
    reverbSend,
    convolver,
    reverbReturn,
    analyser: analyser as AnalyserNode,
    rooms: new Map(),
    noise,
  };
  return bus;
}

/** Разбудить звук после действия пользователя (политика автозапуска браузеров). */
export function primeAudio(): void {
  const ctx = ctxOrNull();
  if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
}

/** Разбудить звук и дождаться, что контекст действительно пошёл. */
export async function unlockAudio(): Promise<boolean> {
  const ctx = ctxOrNull();
  if (!ctx) return false;
  if (ctx.state !== "running") await ctx.resume().catch(() => undefined);
  return ctx.state === "running";
}

export function audioState(): "unsupported" | "suspended" | "running" {
  if (typeof window === "undefined") return "suspended";
  const ctx = ctxOrNull();
  if (!ctx) return "unsupported";
  return ctx.state === "running" ? "running" : "suspended";
}

/**
 * Настройки микширования. Даккинг и стерео — глобальные для вкладки, поэтому
 * держим их в шине, а не в каждом вызове.
 */
export function applyMix(mix: { duckLevel?: number; stereo?: boolean }): void {
  if (typeof mix.duckLevel === "number") duckAmount = Math.max(0, Math.min(1, mix.duckLevel / 100));
  if (typeof mix.stereo === "boolean") stereoOn = mix.stereo;
  if (duckTimer && duckAmount === 0) {
    clearTimeout(duckTimer);
    duckTimer = null;
    rampDuck(1);
  }
}

function rampDuck(target: number, seconds = 0.09): void {
  const current = bus;
  if (!current) return;
  try {
    const param = current.duck.gain;
    if (typeof param.setTargetAtTime === "function") param.setTargetAtTime(target, current.ctx.currentTime, seconds / 3);
    else param.value = target;
  } catch {
    /* контекст закрыт */
  }
}

/**
 * Приглушить сигналы, пока гриб говорит: голос всегда должен быть разборчив.
 * `ms` — ожидаемая длина фразы; можно продлевать повторными вызовами.
 */
export function duckSfx(ms = 1500): void {
  // ms <= 0 — «фраза закончилась»: возвращаем сигналы на место.
  if (ms <= 0) {
    duckUntil = 0;
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
    rampDuck(1, 0.25);
    return;
  }
  if (duckAmount <= 0) return;
  duckUntil = Math.max(duckUntil, Date.now() + Math.max(200, ms));
  rampDuck(1 - duckAmount * 0.85);
  if (duckTimer) clearTimeout(duckTimer);
  const wait = Math.max(300, duckUntil - Date.now()) + 220;
  duckTimer = setTimeout(() => {
    duckTimer = null;
    if (Date.now() < duckUntil) {
      duckSfx(200);
      return;
    }
    rampDuck(1, 0.35);
  }, wait);
}

/** Текущий уровень выхода 0–1 (RMS) — для индикатора в интерфейсе. */
export function audioLevel(): number {
  const current = bus;
  if (!current || !current.analyser) return 0;
  try {
    const data = new Uint8Array(current.analyser.fftSize);
    current.analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) {
      const value = (data[i] - 128) / 128;
      sum += value * value;
    }
    return Math.min(1, Math.sqrt(sum / data.length) * 3.2);
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Троттлинг: чат не должен превращаться в пулемёт
// ---------------------------------------------------------------------------

/** Сколько сигналов может звучать одновременно. */
const MAX_VOICES = 10;
let activeVoices = 0;
const lastPlayed = new Map<SoundCueId, number>();

function allow(cue: SoundCueId): boolean {
  if (activeVoices >= MAX_VOICES) return false;
  const cooldown = CUE_COOLDOWN_MS[cue] ?? 70;
  const now = Date.now();
  const previous = lastPlayed.get(cue) ?? 0;
  if (now - previous < cooldown) return false;
  lastPlayed.set(cue, now);
  return true;
}

function takeVoice(): void {
  activeVoices += 1;
}

function freeVoice(): void {
  activeVoices = Math.max(0, activeVoices - 1);
}

/** Сбросить историю троттлинга (например, кнопкой «проверить все сигналы»). */
export function resetThrottle(): void {
  lastPlayed.clear();
}

// ---------------------------------------------------------------------------
// Синтез
// ---------------------------------------------------------------------------

function humanize(seed: number): { pitch: number; delay: number; pan: number } {
  // Детерминированный «человеческий» разброс: без него одинаковые сигналы
  // звучат как один и тот же сэмпл, проигранный дважды.
  const a = Math.sin(seed * 12.9898) * 43758.5453;
  const b = Math.sin(seed * 78.233) * 12345.6789;
  const c = Math.sin(seed * 3.77) * 98765.4321;
  const r1 = a - Math.floor(a);
  const r2 = b - Math.floor(b);
  const r3 = c - Math.floor(c);
  return { pitch: 1 + (r1 - 0.5) * 0.028, delay: (r2 - 0.5) * 0.02, pan: (r3 - 0.5) * 0.6 };
}

function destinationFor(busRef: Bus, ctx: AudioContext, pan: number, spaceSend: number): AudioNode {
  if (!stereoOn) return busRef.sfx;
  try {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(busRef.sfx);
    if (spaceSend > 0) {
      const send = ctx.createGain();
      send.gain.value = spaceSend;
      panner.connect(send).connect(busRef.reverbSend);
    }
    return panner;
  } catch {
    return busRef.sfx;
  }
}

function playTone(busRef: Bus, dest: AudioNode, note: Note, tweak: PackTweak, human: ReturnType<typeof humanize>): void {
  const ctx = busRef.ctx;
  const start = ctx.currentTime + Math.max(0, note.at + human.delay);
  const dur = Math.max(0.03, note.dur * tweak.length);
  const release = Math.max(0.05, dur * tweak.release);

  const osc = ctx.createOscillator();
  osc.type = tweak.wave;
  const f0 = note.f * tweak.pitch * human.pitch;
  osc.frequency.setValueAtTime(f0, start);
  if (note.to) osc.frequency.exponentialRampToValueAtTime(Math.max(40, note.to * tweak.pitch * human.pitch), start + dur);

  const gain = ctx.createGain();
  const peak = Math.max(0.0001, (note.gain ?? 0.15) * tweak.level);
  const attack = Math.min(0.06, Math.max(0.004, 0.012 * tweak.attack * (dur > 0.2 ? 2 : 1)));
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack + 0.02, release));

  osc.connect(gain).connect(dest);
  osc.start(start);
  osc.stop(start + Math.max(attack, release) + 0.06);

  // Хор: расстроенная копия делает звук «живым» вместо синтетического тыка.
  if (tweak.detune) {
    const second = ctx.createOscillator();
    second.type = tweak.wave;
    second.frequency.setValueAtTime(f0, start);
    if (note.to) second.frequency.exponentialRampToValueAtTime(Math.max(40, note.to * tweak.pitch * human.pitch), start + dur);
    second.detune.setValueAtTime(tweak.detune, start);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, start);
    g2.gain.exponentialRampToValueAtTime(peak * 0.45, start + attack * 1.4);
    g2.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack * 1.4 + 0.02, release));
    second.connect(g2).connect(dest);
    second.start(start);
    second.stop(start + Math.max(attack * 1.4, release) + 0.06);
  }

  // Обертон: октава у 8-бит, квинта у лоу-фая, колокольчик у «стекла».
  if (tweak.overtone) {
    const overtone = ctx.createOscillator();
    overtone.type = "sine";
    const fo = f0 * tweak.overtone;
    overtone.frequency.setValueAtTime(fo, start);
    if (note.to) overtone.frequency.exponentialRampToValueAtTime(Math.max(40, note.to * tweak.pitch * tweak.overtone), start + dur);
    const g3 = ctx.createGain();
    const peak3 = Math.max(0.0001, peak * (tweak.overtoneGain ?? 0.2));
    g3.gain.setValueAtTime(0.0001, start);
    g3.gain.exponentialRampToValueAtTime(peak3, start + attack * 0.8);
    g3.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack * 0.8 + 0.02, release * 1.1));
    overtone.connect(g3).connect(dest);
    overtone.start(start);
    overtone.stop(start + Math.max(attack * 0.8, release * 1.1) + 0.06);
  }
}

function playNoise(busRef: Bus, dest: AudioNode, hit: NoiseHit, tweak: PackTweak, human: ReturnType<typeof humanize>): void {
  const ctx = busRef.ctx;
  const start = ctx.currentTime + Math.max(0, hit.at + human.delay);
  const dur = Math.max(0.03, hit.dur * tweak.length);

  const src = ctx.createBufferSource();
  src.buffer = busRef.noise;
  const filter = ctx.createBiquadFilter();
  filter.type = hit.filter;
  filter.frequency.setValueAtTime(hit.freq * (0.94 + (human.pitch - 1) * 4), start);
  if (hit.q) filter.Q.setValueAtTime(hit.q, start);
  const gain = ctx.createGain();
  const peak = Math.max(0.0001, hit.gain * tweak.noise);
  const attack = Math.min(0.05, Math.max(0.004, 0.012 * tweak.attack));
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack + 0.02, dur));
  src.connect(filter).connect(gain).connect(dest);
  src.start(start);
  src.stop(start + dur + 0.06);
}

function totalLength(recipe: Recipe, tweak: PackTweak): number {
  const notes = recipe.notes.map((n) => n.at + n.dur * tweak.length);
  const noise = (recipe.noise ?? []).map((n) => n.at + n.dur * tweak.length);
  return Math.max(0.2, ...notes, ...noise);
}

export type PlayOptions = {
  pack?: SoundPackChoice;
  art?: string | null;
  /** Громкость 0–100. */
  volume?: number;
  /** Доля реверба 0–100 (по умолчанию — характер тембра). */
  reverb?: number;
  /** Игнорировать троттлинг (кнопки «послушать» в студии). */
  force?: boolean;
  /** Группа события — для отладки и метрик. */
  group?: SoundGroup | null;
};

/**
 * Проиграть сигнал. Возвращает false, если браузер ещё не разрешил звук или
 * сигнал отфильтрован троттлингом — вызывающий код может показать подсказку.
 */
export function playCue(cue: SoundCueId, options: PlayOptions = {}): boolean {
  const ctx = ctxOrNull();
  if (!ctx) return false;
  if (!options.force && !allow(cue)) return false;

  // Контекст мог уснуть после сворачивания вкладки: будим и играем уже после
  // resume, иначе ноты планируются в «замороженном» времени и пропадают.
  if (ctx.state === "suspended") {
    ctx
      .resume()
      .then(() => {
        schedule(cue, options);
      })
      .catch(() => undefined);
    return false;
  }
  return schedule(cue, options);
}

function schedule(cue: SoundCueId, options: PlayOptions): boolean {
  const current = bus;
  if (!current) return false;
  const ctx = current.ctx;
  const recipe = RECIPES[cue];
  if (!recipe) return false;

  const pack = resolvePack(options.pack ?? "auto", options.art);
  const tweak = PACKS[pack] ?? PACKS.real;
  const volume = Math.min(100, Math.max(0, options.volume ?? 55)) / 100;
  if (volume <= 0) return true;

  const reverbSetting = options.reverb === undefined ? 35 : Math.min(100, Math.max(0, options.reverb));
  const space = (tweak.space * reverbSetting) / 100;

  // «Зал» нужной длины готовим один раз на контекст и переставляем буфер.
  if (space > 0.02) {
    try {
      let room = current.rooms.get(tweak.room);
      if (!room) {
        room = makeRoom(ctx, tweak.room);
        current.rooms.set(tweak.room, room);
      }
      if (current.convolver && current.convolver.buffer !== room) current.convolver.buffer = room;
    } catch {
      /* конвольвер не критичен — сигнал всё равно слышен */
    }
  }

  const pan = stereoOn ? tweak.spread * humanize(Date.now() % 997).pan : 0;
  const dest = destinationFor(current, ctx, pan, space);

  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(volume * 0.85, ctx.currentTime);
  voiceGain.connect(dest);

  const human = humanize((Date.now() % 10_000) / 10_000 + cue.length);
  for (const note of recipe.notes) playTone(current, voiceGain, note, tweak, human);
  for (const hit of recipe.noise ?? []) playNoise(current, voiceGain, hit, tweak, human);

  const tail = totalLength(recipe, tweak);
  takeVoice();
  window.setTimeout(() => {
    freeVoice();
    try {
      voiceGain.disconnect();
    } catch {
      /* уже отключён */
    }
  }, (tail + 0.5) * 1000);

  return ctx.state === "running";
}

/** Разовые «демо»-последовательности для студии звука. */
export function playSequence(
  cues: SoundCueId[],
  options: PlayOptions & { gapMs?: number } = {},
): void {
  const gap = options.gapMs ?? 380;
  resetThrottle();
  cues.forEach((cue, i) => {
    window.setTimeout(() => playCue(cue, { ...options, force: true }), i * gap);
  });
}

/** Полный сброс шины: нужен, когда тесты подменяют AudioContext. */
export function resetAudio(): void {
  bus = null;
  activeVoices = 0;
  lastPlayed.clear();
  duckAmount = 0;
  duckUntil = 0;
  stereoOn = true;
  if (duckTimer) clearTimeout(duckTimer);
  duckTimer = null;
}
