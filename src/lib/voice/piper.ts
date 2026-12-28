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
  /** Настройки инференса из самого голоса: шум и темп, на которых его учили. */
  inference?: { noise_scale?: number; length_scale?: number; noise_w?: number };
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
  /** Темп и шум по умолчанию — из конфига голоса, как это делает Piper. */
  defaultLengthScale: number;
  defaultNoiseScale: number;
  defaultNoiseW: number;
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
      defaultLengthScale: config.inference?.length_scale || 1,
      defaultNoiseScale: config.inference?.noise_scale ?? 0.667,
      defaultNoiseW: config.inference?.noise_w ?? 0.8,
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

// ---------------------------------------------------------------------------
// Текст → фонемы: знаки препинания и паузы.
//
// eSpeak отдаёт фонемы клаузами и разделяет их символом «|»: «…vʲ_ˈe_t | k_ˈɑ_k…».
// В карте фонем Piper такого символа нет, а знаки «,» «?» он при этом не
// возвращает вовсе. Если пропустить «|» молча (а мы так и делали), из речи
// исчезают все паузы, вопрос перестаёт быть вопросом, и две фразы слипаются в
// одну — «Привет, как дела? Сегодня хорошая погода» звучит как одно длинное
// слово. Поэтому текст сначала режется на предложения и клаузы, знаки
// вынимаются отдельно и уходят в модель теми же символами, на которых её
// обучали (',' ':' ';' '?' '!' '.'), а между предложениями вставляется тишина.
// ---------------------------------------------------------------------------

export type SpeechClause = {
  /** Текст клаузы без знака. */
  text: string;
  /** Знак после клаузы: `,` `:` `;` или пусто. */
  sep: string;
};

export type SpeechSentence = {
  clauses: SpeechClause[];
  /** Знак конца предложения: `.` `?` `!` или пусто. */
  terminator: string;
};

const SENTENCE_MARKS = ".!?…";
const CLAUSE_MARKS = ",;:";

/** Знак конца предложения из серии «?!», «!!!», «...». */
function terminatorOf(run: string): string {
  if (run.includes("?")) return "?";
  if (run.includes("!")) return "!";
  // Многоточие eSpeak не озвучивает знаком: паузу сделает тишина.
  if (run.includes("…")) return "";
  return ".";
}

/**
 * Текст → предложения и клаузы. Знаки препинания вынимаются из текста, чтобы
 * отдать их модели отдельными символами.
 */
export function splitForSpeech(text: string): SpeechSentence[] {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences: SpeechSentence[] = [];
  let clauses: SpeechClause[] = [];
  let buffer = "";
  const flushClause = (sep: string) => {
    const body = buffer.trim();
    buffer = "";
    if (body) {
      clauses.push({ text: body, sep });
    } else if (clauses.length && !clauses[clauses.length - 1].sep) {
      /* знак без текста («привет ,») приклеиваем к предыдущей клаузе */
      clauses[clauses.length - 1].sep = sep;
    }
  };
  const flushSentence = (terminator: string) => {
    flushClause("");
    if (clauses.length) sentences.push({ clauses, terminator });
    clauses = [];
  };
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (SENTENCE_MARKS.includes(ch)) {
      let run = ch;
      while (i + 1 < clean.length && SENTENCE_MARKS.includes(clean[i + 1])) {
        run += clean[i + 1];
        i += 1;
      }
      const before = clean[i - run.length] ?? "";
      const after = clean[i + 1] ?? "";
      // «2.5» и «1.5 кг» — это не конец предложения.
      if (run === "." && /\d/.test(before) && /\d/.test(after)) {
        buffer += run;
        continue;
      }
      // «т.е.», «т.д.», «grib.tv»: точка внутри слова — не конец фразы.
      if (run === "." && /^\p{L}$/u.test(after)) {
        buffer += ".";
        continue;
      }
      // «…и т.е. не гриб»: односложное сокращение с точкой фразу не кончает.
      const tail = /([\p{L}]+)$/u.exec(buffer)?.[1] ?? "";
      if (run === "." && tail.length > 0 && (tail.length === 1 || (tail.length <= 3 && !/[аеёиоуыэюяaeiouy]/i.test(tail)))) {
        buffer += ".";
        continue;
      }
      flushSentence(terminatorOf(run));
      continue;
    }
    if (CLAUSE_MARKS.includes(ch)) {
      flushClause(ch);
      continue;
    }
    // Тире в роли знака: «это — гриб», «это - гриб». eSpeak озвучивает его
    // как «;» — повторяем, чтобы пауза была той длины, к которой обучена модель.
    if ((ch === "-" || ch === "–" || ch === "—") && /\s/.test(clean[i - 1] ?? " ") && /\s/.test(clean[i + 1] ?? " ")) {
      flushClause(";");
      continue;
    }
    buffer += ch;
  }
  flushSentence("");
  return sentences;
}

type PhonemePlan = { ids: number[]; ipa: string; missing: string[] };

/**
 * Одно предложение → id фонем по карте голоса.
 *
 * Piper ждёт последовательность `BOS, PAD, фонема, PAD, …, EOS` — ровно так
 * обучены модели. Фонемы считает eSpeak (разделитель «_» он же ставит между
 * ними), знаки препинания подставляет `splitForSpeech`.
 */
async function sentencePlan(sentence: SpeechSentence, loaded: Loaded): Promise<PhonemePlan> {
  const idOf = (p: string) => loaded.idMap.get(p)?.[0];
  const bos = idOf("^");
  const eos = idOf("$");
  const pad = idOf("_") ?? 0;
  const space = idOf(" ");
  const ids: number[] = [];
  if (bos !== undefined) ids.push(bos, pad);
  const missing: string[] = [];
  const ipaParts: string[] = [];
  const pushPunct = (mark: string, withSpace: boolean) => {
    if (!mark) return;
    const value = idOf(mark);
    if (value === undefined) return;
    ids.push(value, pad);
    if (withSpace && space !== undefined) ids.push(space, pad);
  };
  for (const clause of sentence.clauses) {
    const ipa = await phonemize(clause.text, loaded.espeakVoice);
    if (ipa) ipaParts.push(ipa);
    for (const token of ipa.split("_")) {
      if (!token) continue;
      for (const ch of token) {
        if (ch === "|") continue; // пауза — это знак и тишина, а не символ «|»
        const value = idOf(ch);
        if (value === undefined) {
          if (ch.trim()) missing.push(ch);
          continue;
        }
        ids.push(value, pad);
      }
    }
    pushPunct(clause.sep, true);
  }
  pushPunct(sentence.terminator, false);
  if (eos !== undefined) ids.push(eos);
  return { ids, ipa: ipaParts.join(" "), missing };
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
 * План речи — для проверок и диагностики: какие предложения, знаки и id фонем
 * реально уйдут в модель. По нему видно, что «?» не потерялся, а «|» не попал.
 */
export async function speechPlan(
  text: string,
  id?: string,
): Promise<{ terminator: string; clauses: number; ids: number[]; ipa: string; missing: string[] }[]> {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const voiceId = id || (await defaultVoiceId());
  if (!voiceId) throw new NoVoiceError();
  const loaded = await loadVoice(voiceId);
  const out: { terminator: string; clauses: number; ids: number[]; ipa: string; missing: string[] }[] = [];
  for (const sentence of splitForSpeech(clean)) {
    const plan = await sentencePlan(sentence, loaded);
    out.push({ terminator: sentence.terminator, clauses: sentence.clauses.length, ids: plan.ids, ipa: plan.ipa, missing: plan.missing });
  }
  return out;
}

/** Пауза между предложениями, секунды. Как у piper: тишина в 0.2 с. */
export const SENTENCE_SILENCE_SEC = 0.2;

/** Плавные 5 мс в начале и конце: без них слышны щелчки на стыке с тишиной. */
function fadeEdges(pcm: Int16Array, sampleRate: number): void {
  const ramp = Math.min(Math.floor(pcm.length / 2), Math.round(sampleRate * 0.005));
  for (let i = 0; i < ramp; i += 1) {
    const k = i / ramp;
    pcm[i] = Math.round(pcm[i] * k);
    pcm[pcm.length - 1 - i] = Math.round(pcm[pcm.length - 1 - i] * k);
  }
}

/**
 * Синтез. `speed` — множитель темпа (1 = как в модели, 1.3 = быстрее).
 * Piper управляет темпом через length_scale: больше — медленнее.
 *
 * Каждое предложение считается отдельно (так делает и сам Piper): модель
 * получает свой EOS, а между предложениями остаётся пауза. Иначе «Привет, как
 * дела? Сегодня хорошая погода» произносится на одном дыхании, без паузы после
 * вопроса.
 */
export async function piperSpeak(
  text: string,
  id: string,
  options: { speed?: number; noiseScale?: number; noiseW?: number } = {},
): Promise<PiperSynthResult> {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("Пустой текст.");
  return withLock(async () => {
    const loaded = await loadVoice(id);
    const sentences = splitForSpeech(clean);
    if (!sentences.length) throw new Error("Пустой текст.");
    const plans: PhonemePlan[] = [];
    const missing: string[] = [];
    for (const sentence of sentences) {
      const plan = await sentencePlan(sentence, loaded);
      missing.push(...plan.missing);
      // BOS + PAD + EOS — это тишина, а не речь: такую клаузу пропускаем.
      if (plan.ids.length > 3) plans.push(plan);
    }
    if (!plans.length) {
      throw new Error(`Голос не знает фонем: ${[...new Set(missing)].join(" ") || "нет гласных и согласных"}`);
    }
    const ort = await import("onnxruntime-node");
    const speed = Math.max(0.5, Math.min(2, options.speed ?? 1));
    // Темп и шум берём из конфига голоса: у разных моделей они разные, и
    // подставлять свои 0.667/0.8 — значит говорить не так, как учили.
    const lengthScale = loaded.defaultLengthScale / speed;
    const scales = new ort.Tensor(
      "float32",
      Float32Array.from([options.noiseScale ?? loaded.defaultNoiseScale, lengthScale, options.noiseW ?? loaded.defaultNoiseW]),
      [3],
    );
    const started = Date.now();
    const chunks: Float32Array[] = [];
    for (const plan of plans) {
      const input = new ort.Tensor("int64", BigInt64Array.from(plan.ids.map((v) => BigInt(v))), [1, plan.ids.length]);
      const lengths = new ort.Tensor("int64", BigInt64Array.from([BigInt(plan.ids.length)]), [1]);
      const feeds: Record<string, import("onnxruntime-node").Tensor> = { input, input_lengths: lengths, scales };
      if (loaded.inputNames.has("sid")) {
        feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(0)]), [1]);
      }
      const output = await loaded.session.run(feeds);
      const first = output[loaded.session.outputNames[0]] ?? output.output;
      if (!first) throw new Error("Модель не вернула звук.");
      chunks.push(first.data as Float32Array);
    }
    const inferMs = Date.now() - started;

    const gap = Math.round(loaded.sampleRate * SENTENCE_SILENCE_SEC);
    const total = chunks.reduce((sum, chunk, index) => sum + chunk.length + (index > 0 ? gap : 0), 0);
    const audio = new Float32Array(total);
    let peak = 0;
    let offset = 0;
    chunks.forEach((chunk, index) => {
      if (index > 0) offset += gap;
      audio.set(chunk, offset);
      offset += chunk.length;
      for (let i = 0; i < chunk.length; i += 1) {
        const abs = Math.abs(chunk[i]);
        if (abs > peak) peak = abs;
      }
    });

    // Одна громкость на всю реплику: если нормировать каждое предложение
    // отдельно, тихая фраза становится такой же громкой, как громкая, и звук
    // «скачет». Потолок 20× не даёт вытянуть наверх шум почти-тишины.
    const gain = Math.min(20, 1 / Math.max(0.02, peak));
    const pcm = new Int16Array(audio.length);
    for (let i = 0; i < audio.length; i += 1) {
      const v = Math.round(audio[i] * gain * 32767);
      pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
    fadeEdges(pcm, loaded.sampleRate);

    const durationMs = Math.round((audio.length / loaded.sampleRate) * 1000);
    return {
      wav: pcmToWav(pcm, loaded.sampleRate),
      durationMs,
      sampleRate: loaded.sampleRate,
      voiceLabel: clean,
      realTimeFactor: durationMs > 0 ? Math.round((inferMs / durationMs) * 100) / 100 : 0,
      ipa: plans.map((plan) => plan.ipa).join(" | "),
      phonemes: plans.reduce((sum, plan) => sum + plan.ids.length, 0),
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
