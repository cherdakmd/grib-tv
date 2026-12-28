// ===========================================================================
// voice/piper.ts — нейросетевые голоса Piper (ONNX) на сервере.
//
// Голос Piper — это два файла: `<имя>.onnx` (сама модель VITS) и
// `<имя>.onnx.json` (конфиг: карта фонем, частота дискретизации, число
// дикторов). Фонемы берёт eSpeak-NG (он же стоял в основе обучения этих
// моделей), поэтому произношение совпадает с оригиналом: русский словарь и
// правила чтения уже внутри приложения.
//
// Инференс — onnxruntime-node, 22 кГц, на обычном CPU: фраза на 3 секунды
// считается за ~0.4 с (RTF ≈ 0.12). Модели лежат в папке данных приложения,
// их можно установить из файла или скачать из каталога (см. catalog.ts).
// ===========================================================================

import fs from "node:fs/promises";
import path from "node:path";
import { phonemize, pcmToWav } from "./engine";

/** Папка с моделями: рядом с базой приложения, не внутри git. */
export function voicesDir(): string {
  const base = process.env.GRIB_VOICES_DIR || path.join(process.env.GRIB_DATA_DIR || path.join(process.cwd(), ".grib-data"), "voices");
  return path.resolve(base);
}

export type PiperVoiceInfo = {
  /** Имя файла без расширения — оно же id голоса. */
  id: string;
  label: string;
  /** Язык модели (`ru_RU`, `en_GB`, …). */
  lang: string;
  quality: string;
  sampleRate: number;
  numSpeakers: number;
  /** Размер .onnx в мегабайтах. */
  sizeMb: number;
  /** Голос eSpeak, которым считается произношение. */
  espeakVoice: string;
  /** Откуда взят: id каталога или «файл». */
  source?: string;
};

type PiperConfig = {
  audio?: { sample_rate?: number; quality?: string };
  num_speakers?: number;
  phoneme_id_map?: Record<string, number[]>;
  espeak?: { voice?: string };
  language?: { code?: string; name_native?: string; name_english?: string };
  dataset?: string;
  piper_version?: string;
};

type Manifest = Record<string, { label?: string; source?: string; installedAt?: string }>;

/** Ошибка «голос не установлен» — API отдаёт её как 409 с подсказкой. */
export class NoVoiceError extends Error {
  constructor(message = "Не установлен ни один нейросетевой голос.") {
    super(message);
    this.name = "NoVoiceError";
  }
}

const MANIFEST = "manifest.json";

async function readManifest(): Promise<Manifest> {
  try {
    const raw = await fs.readFile(path.join(voicesDir(), MANIFEST), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Manifest) : {};
  } catch {
    return {};
  }
}

async function writeManifest(manifest: Manifest): Promise<void> {
  const dir = voicesDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2), "utf8");
}

function sanitizeId(raw: string): string {
  return raw
    .replace(/\.onnx(\.json)?$/i, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** «ru_RU-g6000-medium» → «Голос g6000 (среднее)» — если имя не задано вручную. */
function prettify(id: string, config: PiperConfig): string {
  const lang = config.language?.name_native || config.language?.name_english || config.language?.code || "";
  const voice = id.split("-").slice(1, -1).join("-") || id;
  const quality = config.audio?.quality === "high" ? "высокое" : config.audio?.quality === "low" ? "лёгкое" : "среднее";
  return `${voice} · ${lang || "голос"} · ${quality}`;
}

async function readConfig(file: string): Promise<PiperConfig> {
  const raw = await fs.readFile(file, "utf8");
  return JSON.parse(raw) as PiperConfig;
}

/** Список установленных голосов: файлы — источник истины, манифест — подписи. */
export async function listPiperVoices(): Promise<PiperVoiceInfo[]> {
  const dir = voicesDir();
  let files: string[] = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.toLowerCase().endsWith(".onnx"));
  } catch {
    return [];
  }
  const manifest = await readManifest();
  const out: PiperVoiceInfo[] = [];
  for (const file of files) {
    const id = sanitizeId(file);
    const modelPath = path.join(dir, file);
    const configPath = `${modelPath}.json`;
    try {
      const [config, stat] = await Promise.all([readConfig(configPath), fs.stat(modelPath)]);
      out.push({
        id,
        label: manifest[id]?.label || prettify(id, config),
        lang: config.language?.code || (id.match(/^([a-z]{2}_[A-Z]{2})/)?.[1] ?? ""),
        quality: config.audio?.quality || "medium",
        sampleRate: config.audio?.sample_rate || 22050,
        numSpeakers: config.num_speakers || 1,
        sizeMb: Math.round((stat.size / 1024 / 1024) * 10) / 10,
        espeakVoice: config.espeak?.voice || (config.language?.code || "ru").split("_")[0],
        source: manifest[id]?.source,
      });
    } catch {
      /* половина голоса (нет .json) — не показываем, установка перезапишет */
    }
  }
  // Сначала русские голоса, потом остальные по алфавиту: list[0] — это
  // «голос по умолчанию», и он не должен оказаться украинским или английским
  // только потому, что так легли файлы.
  const rank = (v: PiperVoiceInfo) => (String(v.lang || "").toLowerCase().startsWith("ru") ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "ru"));
}

export async function voiceInfo(id: string): Promise<PiperVoiceInfo | null> {
  const list = await listPiperVoices();
  return list.find((v) => v.id === id) ?? null;
}

/** Установить голос из двух буферов: модель + конфиг. */
export async function installVoice(
  idRaw: string,
  onnx: Buffer,
  configJson: Buffer,
  meta: { label?: string; source?: string } = {},
): Promise<PiperVoiceInfo> {
  const id = sanitizeId(idRaw);
  if (!id) throw new Error("Не удалось понять имя голоса из файла.");
  let config: PiperConfig;
  try {
    config = JSON.parse(configJson.toString("utf8")) as PiperConfig;
  } catch {
    throw new Error("Файл конфига голоса — не JSON. Нужны `<имя>.onnx` и `<имя>.onnx.json`.");
  }
  if (!config.phoneme_id_map || typeof config.phoneme_id_map !== "object") {
    throw new Error("В конфиге нет карты фонем (phoneme_id_map) — это не голос Piper.");
  }
  if (onnx.length < 1024 * 1024) {
    throw new Error("Файл модели слишком мал для голоса Piper (меньше 1 МБ).");
  }
  const dir = voicesDir();
  await fs.mkdir(dir, { recursive: true });
  const modelPath = path.join(dir, `${id}.onnx`);
  const configPath = `${modelPath}.json`;
  await fs.writeFile(`${modelPath}.part`, onnx);
  await fs.rename(`${modelPath}.part`, modelPath);
  await fs.writeFile(configPath, configJson);
  const manifest = await readManifest();
  manifest[id] = {
    label: meta.label || manifest[id]?.label || prettify(id, config),
    source: meta.source || manifest[id]?.source || "file",
    installedAt: new Date().toISOString(),
  };
  await writeManifest(manifest);
  sessions.delete(id);
  const info = await voiceInfo(id);
  if (!info) throw new Error("Голос записан, но не читается — проверьте файлы модели.");
  return info;
}

export async function removeVoice(id: string): Promise<boolean> {
  const clean = sanitizeId(id);
  const dir = voicesDir();
  let removed = false;
  for (const file of [`${clean}.onnx`, `${clean}.onnx.json`]) {
    try {
      await fs.unlink(path.join(dir, file));
      removed = true;
    } catch {
      /* файла нет — не беда */
    }
  }
  const manifest = await readManifest();
  if (manifest[clean]) {
    delete manifest[clean];
    await writeManifest(manifest);
  }
  sessions.delete(clean);
  return removed;
}

// ---------------------------------------------------------------------------
// Инференс
// ---------------------------------------------------------------------------

type Loaded = {
  session: import("onnxruntime-node").InferenceSession;
  config: PiperConfig;
  idMap: Map<string, number[]>;
  sampleRate: number;
  espeakVoice: string;
  inputNames: Set<string>;
};

const sessions = new Map<string, Promise<Loaded>>();
/** Один инференс за раз: модели тяжёлые, а фразы короткие. */
let queue: Promise<unknown> = Promise.resolve();

function withLock<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function loadVoice(id: string): Promise<Loaded> {
  const clean = sanitizeId(id);
  const cached = sessions.get(clean);
  if (cached) return cached;
  const promise = (async () => {
    const dir = voicesDir();
    const modelPath = path.join(dir, `${clean}.onnx`);
    const configPath = `${modelPath}.json`;
    const config = await readConfig(configPath).catch(() => {
      throw new NoVoiceError(`Голос «${clean}» не установлен — поставьте его в «Настройки → Голос и реплики».`);
    });
    if (!config.phoneme_id_map) throw new NoVoiceError(`У голоса «${clean}» нет карты фонем.`);
    const ort = await import("onnxruntime-node");
    const session = await ort.InferenceSession.create(modelPath, { intraOpNumThreads: 2, graphOptimizationLevel: "all" });
    return {
      session,
      config,
      idMap: new Map(Object.entries(config.phoneme_id_map)),
      sampleRate: config.audio?.sample_rate || 22050,
      espeakVoice: config.espeak?.voice || "ru",
      inputNames: new Set(session.inputNames),
    } satisfies Loaded;
  })().catch((error) => {
    sessions.delete(clean);
    throw error;
  });
  sessions.set(clean, promise);
  return promise;
}

/**
 * Проверка, что модель действительно работает: открываем сессию и считаем
 * короткую фразу. Нужна после скачивания из интернета — так битый архив или
 * подменённый файл не попадает в список голосов.
 */
export async function verifyVoice(id: string): Promise<void> {
  await loadVoice(id);
  await piperSpeak("Да", id);
}

/** Прогрев: первый инференс тянет модель с диска (~1 с). */
export async function warmupPiper(id: string): Promise<void> {
  try {
    await loadVoice(id);
  } catch {
    /* нет голоса — пусть узнает тот, кто позовёт синтез */
  }
}

/**
 * Текст → id фонем по карте голоса.
 *
 * PiPER ждёт последовательность `BOS, фонема, PAD, фонема, PAD, …, EOS` —
 * ровно так обучены модели. Фонемы считает eSpeak, разделитель «_» он же
 * ставит между ними.
 */
async function phonemeIds(text: string, loaded: Loaded): Promise<{ ids: number[]; ipa: string; missing: string[] }> {
  const ipa = await phonemize(text, loaded.espeakVoice);
  const id = (p: string) => loaded.idMap.get(p)?.[0];
  const bos = id("^");
  const eos = id("$");
  const pad = id("_") ?? 0;
  const ids: number[] = [];
  if (bos !== undefined) ids.push(bos);
  const missing: string[] = [];
  for (const token of ipa.split("_")) {
    if (!token) continue;
    let any = false;
    for (const ch of token) {
      const value = id(ch);
      if (value === undefined) {
        if (ch.trim()) missing.push(ch);
        continue;
      }
      ids.push(value);
      any = true;
    }
    if (any) ids.push(pad);
  }
  if (eos !== undefined) ids.push(eos);
  return { ids, ipa, missing };
}

export type PiperSynthResult = {
  wav: Buffer;
  durationMs: number;
  sampleRate: number;
  voiceLabel: string;
  /** Во сколько раз быстрее реального времени посчитано (для логов). */
  realTimeFactor: number;
  ipa: string;
  phonemes: number;
};

/**
 * Синтез. `speed` — множитель темпа (1 = как в модели, 1.3 = быстрее).
 * Piper управляет темпом через length_scale: больше — медленнее.
 */
export async function piperSpeak(
  text: string,
  id: string,
  options: { speed?: number; noiseScale?: number; noiseW?: number } = {},
): Promise<PiperSynthResult> {
  const clean = String(text ?? "").trim();
  if (!clean) throw new Error("Пустой текст.");
  return withLock(async () => {
    const loaded = await loadVoice(id);
    const { ids, ipa, missing } = await phonemeIds(clean, loaded);
    if (missing.length > 0 && ids.length < 3) {
      throw new Error(`Голос не знает фонем: ${[...new Set(missing)].join(" ")}`);
    }
    const ort = await import("onnxruntime-node");
    const speed = Math.max(0.5, Math.min(2, options.speed ?? 1));
    const lengthScale = 1 / speed;
    const scales = new ort.Tensor("float32", Float32Array.from([options.noiseScale ?? 0.667, lengthScale, options.noiseW ?? 0.8]), [3]);
    const input = new ort.Tensor("int64", BigInt64Array.from(ids.map((v) => BigInt(v))), [1, ids.length]);
    const lengths = new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]);
    const feeds: Record<string, import("onnxruntime-node").Tensor> = { input, input_lengths: lengths, scales };
    if (loaded.inputNames.has("sid")) {
      feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(0)]), [1]);
    }
    const started = Date.now();
    const output = await loaded.session.run(feeds);
    const inferMs = Date.now() - started;
    const first = output[loaded.session.outputNames[0]] ?? output.output;
    if (!first) throw new Error("Модель не вернула звук.");
    const audio = first.data as Float32Array;
    let peak = 0;
    for (let i = 0; i < audio.length; i += 1) {
      const abs = Math.abs(audio[i]);
      if (abs > peak) peak = abs;
    }
    const gain = 32767 / Math.max(0.01, peak);
    const pcm = new Int16Array(audio.length);
    for (let i = 0; i < audio.length; i += 1) {
      const v = Math.round(audio[i] * gain);
      pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
    const durationMs = Math.round((audio.length / loaded.sampleRate) * 1000);
    return {
      wav: pcmToWav(pcm, loaded.sampleRate),
      durationMs,
      sampleRate: loaded.sampleRate,
      voiceLabel: clean,
      realTimeFactor: durationMs > 0 ? Math.round((inferMs / durationMs) * 100) / 100 : 0,
      ipa,
      phonemes: ids.length,
    };
  });
}

/** Голос по умолчанию: первый установленный (по алфавиту подписи). */
/**
 * Голос по умолчанию: русский, если он установлен. Иначе — первый попавшийся,
 * но не молча: если единственный голос нерусский, лучше сказать об этом в UI
 * и в диагностике, чем подсунуть украинскую модель под русские фразы.
 */
export async function defaultVoiceId(): Promise<string | null> {
  const list = await listPiperVoices();
  const russian = list.find((v) => String(v.lang || "").toLowerCase().startsWith("ru"));
  return (russian ?? list[0])?.id ?? null;
}

/** Голос, который реально будет говорить: выбранный или русский по умолчанию. */
export async function effectiveVoice(idRaw?: string | null): Promise<PiperVoiceInfo | null> {
  const clean = idRaw ? sanitizeId(idRaw) : "";
  if (clean) {
    const found = await voiceInfo(clean);
    if (found) return found;
  }
  const fallback = await defaultVoiceId();
  return fallback ? voiceInfo(fallback) : null;
}

export function resetPiperCache(): void {
  sessions.clear();
}
