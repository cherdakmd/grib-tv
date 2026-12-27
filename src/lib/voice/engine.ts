// ===========================================================================
// voice/engine.ts — eSpeak-NG (WASM) как фонетизатор для голосов Piper.
//
// Раньше здесь жил «Грибофон» — синтез речи самим eSpeak. Звучал он, мягко
// говоря, как робот из 90-х, поэтому голоса теперь нейросетевые (Piper, см.
// piper.ts). Но eSpeak остался в деле: модели Piper обучены на его фонемах,
// поэтому именно он превращает текст в IPA («p__rʲ_i_vʲ_ˈe_t»), а уже по этим
// фонемам считается настоящий голос. Ничего не скачивается: 24 МБ словарей
// лежат внутри приложения.
// ===========================================================================

import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const VOICE_SAMPLE_RATE = 22050;

// --- типы emscripten-обёртки eSpeak-NG -------------------------------------
type VoidPtr = { ptr: number };

type ESpeakWorker = {
  set_voice: (name: string, lang: string, gender: number, age: number, variant: number) => void;
  /** Текст → строка фонем IPA, разделённых «_». */
  text_to_phonemes: (text: string, useIpa: boolean) => VoidPtr;
};

type ESpeakModule = {
  eSpeakNGWorker: new () => ESpeakWorker;
  HEAPU8: Uint8Array;
};

let workerPromise: Promise<{ worker: ESpeakWorker; module: ESpeakModule }> | null = null;
/** Очередь: воркер один, состояние голоса в нём глобальное. */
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

/**
 * Адрес модуля eSpeak для динамического импорта.
 *
 * Важно: путь в Windows (`D:\GribTV\…\espeak-ng.js`) нельзя скармливать
 * `import()` напрямую — ESM-загрузчик принимает его за URL и падает с
 * «Received protocol 'd:'». Поэтому всегда переводим путь в `file://`-адрес.
 */
export function engineModuleUrl(file: string): string {
  return pathToFileURL(file).href;
}

async function loadEngine(): Promise<{ worker: ESpeakWorker; module: ESpeakModule }> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const dir = packageDir();
      let mod: { default?: unknown };
      try {
        mod = (await import(/* webpackIgnore: true */ engineModuleUrl(path.join(dir, "espeak-ng.js")))) as { default?: unknown };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Не удалось загрузить eSpeak (фонемы): ${reason}`, { cause: error });
      }
      const factory = (mod.default ?? mod) as unknown as (opts: {
        locateFile: (name: string) => string;
      }) => Promise<ESpeakModule>;
      if (typeof factory !== "function") {
        throw new Error("Модуль eSpeak загрузился, но не отдал фабрику — проверьте установку приложения.");
      }
      const resolved = await factory({ locateFile: (name: string) => path.join(dir, name) });
      return { worker: new resolved.eSpeakNGWorker(), module: resolved };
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

/** Строка из памяти WASM: возвращаемый указатель — обычный C-char*. */
function readCString(module: ESpeakModule, ptr: number): string {
  const bytes: number[] = [];
  for (let i = ptr; i < ptr + 16384; i += 1) {
    const byte = module.HEAPU8[i];
    if (byte === 0) break;
    bytes.push(byte);
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/**
 * Текст → фонемы IPA в формате eSpeak (`p__rʲ_i_vʲ_ˈe_t`, фонемы через «_»).
 * `espeakVoice` берётся из конфига голоса Piper (`espeak.voice`, например `ru`).
 */
export function phonemize(text: string, espeakVoice = "ru"): Promise<string> {
  const clean = String(text ?? "").trim();
  if (!clean) return Promise.resolve("");
  return withLock(async () => {
    const { worker, module } = await loadEngine();
    const voice = espeakVoice || "ru";
    worker.set_voice(voice, voice, 1, 0, 0);
    const pointer = worker.text_to_phonemes(clean, true);
    return readCString(module, pointer.ptr);
  });
}

/** PCM-байты → WAV 16 бит моно. */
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

/** Прогрев: первый вызов тянет 24 МБ словарей eSpeak, лучше сделать это заранее. */
export function warmup(): Promise<void> {
  return phonemize("прогрев", "ru").then(() => undefined);
}
