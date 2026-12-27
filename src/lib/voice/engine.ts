// ===========================================================================
// voice/engine.ts — движок речи на eSpeak-NG (WASM), установленный вместе с
// приложением.
//
// Почему так: раньше здесь стоял самодельный формантный синтезатор — он честно
// работал офлайн, но звучал кашей. eSpeak-NG — настоящий движок с русским
// словарём и правилами чтения: разборчиво, слышно, с вариациями голоса
// (мужской/женский, +m1…+m7, +f1…+f5, ru / ru-cl / ru-LV). Он лежит в
// node_modules и считается на сервере: ни моделей на гигабайт, ни интернета.
//
// Модуль синхронный по данным (WAV собирается сразу), но загрузка WASM и
// словарей — асинхронная, поэтому наружу отдаём Promise. Emscripten-воркер
// держит состояние голоса, поэтому синтезы сериализуются очередью.
// ===========================================================================

import path from "node:path";
import { createRequire } from "node:module";

export const VOICE_SAMPLE_RATE = 22050;

export type EngineVoice = {
  /** Язык/диалект: ru, ru-cl (классический), ru-LV (латвийский). */
  lang: "ru" | "ru-cl" | "ru-LV";
  /** 1 — мужской, 2 — женский. */
  gender: 1 | 2;
  /** Вариант eSpeak: 0 — базовый, 1…7 — мужские, 1…5 — женские. */
  variant: number;
  /** Скорость в словах в минуту (80…300). */
  rate: number;
  /** Высота 0…99 (50 — середина). */
  pitch: number;
  /** Диапазон интонации 0…100: 0 — ровный робот. */
  range: number;
  /** Громкость 0…200. */
  volume: number;
};

export type SynthResult = { wav: Buffer; durationMs: number; sampleRate: number };

// --- типы emscripten-обёртки eSpeak-NG -------------------------------------
type ESpeakWorker = {
  set_voice: (name: string, lang: string, gender: number, age: number, variant: number) => void;
  set_rate: (rate: number) => void;
  set_pitch: (pitch: number) => void;
  set_range: (range: number) => void;
  set_volume: (volume: number) => void;
  get_samplerate: () => number;
  synthesize: (text: string, cb: (audio: Int16Array, events: unknown[]) => boolean) => void;
};

type ESpeakModule = {
  eSpeakNGWorker: new () => ESpeakWorker;
};

let modulePromise: Promise<ESpeakModule> | null = null;
let workerPromise: Promise<ESpeakWorker> | null = null;
/** Очередь: воркер один, состояние голоса глобальное. */
let queue: Promise<unknown> = Promise.resolve();

function packageDir(): string {
  const require = createRequire(path.join(process.cwd(), "noop.js"));
  const candidates = [
    "@echogarden/espeak-ng-emscripten",
    "@echogarden/espeak-ng-emscripten/espeak-ng.js",
  ];
  for (const id of candidates) {
    try {
      return path.dirname(require.resolve(id));
    } catch {
      /* пробуем следующий вариант */
    }
  }
  return path.join(process.cwd(), "node_modules", "@echogarden", "espeak-ng-emscripten");
}

async function loadEngine(): Promise<ESpeakWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const dir = packageDir();
      const mod = await import(/* webpackIgnore: true */ path.join(dir, "espeak-ng.js"));
      const factory = (mod.default ?? mod) as unknown as (opts: {
        locateFile: (name: string) => string;
      }) => Promise<ESpeakModule>;
      modulePromise = factory({ locateFile: (name: string) => path.join(dir, name) });
      const resolved = await modulePromise;
      return new resolved.eSpeakNGWorker();
    })().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

function withLock<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * «Плохо слышно» — частая беда синтеза: eSpeak отдаёт тихий пик (~15 % шкалы).
 * Поднимаем пик до 90 % полной шкалы, но не более чем в 2.5 раза, и срезаем DC —
 * иначе в OBS голос тонул под музыкой.
 */
function boost(pcm: Int16Array): void {
  if (pcm.length === 0) return;
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 1) {
    sum += pcm[i];
    const abs = Math.abs(pcm[i]);
    if (abs > peak) peak = abs;
  }
  const dc = Math.round(sum / pcm.length);
  if (peak === 0) return;
  const gain = Math.min(2.5, (0.9 * 32767) / Math.max(1, peak));
  for (let i = 0; i < pcm.length; i += 1) {
    const v = Math.round((pcm[i] - dc) * gain);
    pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
}

/** PCM-байты eSpeak → WAV 16 бит моно. */
export function pcmToWav(pcm: Int16Array, sampleRate: number): Buffer {
  const bytes = pcm.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < pcm.length; i += 1) buf.writeInt16LE(pcm[i], 44 + i * 2);
  return buf;
}

/** Синтез текста голосом движка. Сериализован: воркер один на процесс. */
export function speak(text: string, voice: EngineVoice): Promise<SynthResult> {
  return withLock(async () => {
    const worker = await loadEngine();
    worker.set_voice("ru", voice.lang === "ru" ? "ru" : voice.lang === "ru-cl" ? "ru-cl" : "ru", voice.gender, 0, voice.variant);
    worker.set_rate(voice.rate);
    worker.set_pitch(voice.pitch);
    worker.set_range(voice.range);
    worker.set_volume(voice.volume);

    const chunks: Int16Array[] = [];
    worker.synthesize(text, (audio) => {
      // Копируем: HEAP переиспользуется между колбэками.
      chunks.push(Int16Array.from(audio));
      return false;
    });
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const pcm = new Int16Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    const sampleRate = worker.get_samplerate() || VOICE_SAMPLE_RATE;
    boost(pcm);
    return { wav: pcmToWav(pcm, sampleRate), durationMs: Math.round((total / sampleRate) * 1000), sampleRate };
  });
}

/** Прогрев: первый синтез тянет 24 МБ словарей, лучше сделать это заранее. */
export function warmup(): Promise<void> {
  return speak("прогрев", {
    lang: "ru",
    gender: 1,
    variant: 0,
    rate: 240,
    pitch: 50,
    range: 30,
    volume: 100,
  }).then(() => undefined);
}
