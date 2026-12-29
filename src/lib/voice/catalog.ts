// ===========================================================================
// voice/catalog.ts — каталог голосов Piper и строки голоса.
//
// Голос — это пара файлов `<id>.onnx` + `<id>.onnx.json`, установленных в папку
// данных приложения (см. piper.ts). Здесь клиентская часть: как голос
// называется, какие голоса можно скачать, где лежат их файлы и как записать
// выбор в настройки (`piper:<id>` или имя системного голоса).
//
// Каталог — проект Piper (rhasspy/piper-voices). Имена файлов и раскладка
// папок повторяют апстрим: `<язык>/<локаль>/<голос>/<качество>/<имя>.onnx`.
// Модели живут на Hugging Face; если он недоступен (бывает в РФ), приложение
// пробует зеркало, а прямые ссылки показывает в интерфейсе — можно скачать
// вручную и поставить из файла.
// ===========================================================================

export type PiperVoiceInfo = {
  /** Имя файла без расширения — оно же id голоса. */
  id: string;
  label: string;
  lang: string;
  quality: string;
  sampleRate: number;
  numSpeakers: number;
  /** Размер .onnx в мегабайтах. */
  sizeMb: number;
  espeakVoice: string;
  source?: string;
};

export type PiperQuality = "x_low" | "low" | "medium" | "high";

export type PiperPreset = {
  /** `ru_RU-irina-medium` — так же называется файл модели. */
  id: string;
  label: string;
  note: string;
  /** Группа для интерфейса: «Русские», «Английские», … */
  group: string;
  lang: string;
  locale: string;
  quality: PiperQuality;
  /** Приблизительный размер модели в мегабайтах. */
  sizeMb: number;
  /** Путь внутри piper-voices без расширения. */
  file: string;
};

/** Приблизительные размеры моделей по качеству (у апстрима так и есть). */
const SIZES: Record<PiperQuality, number> = { x_low: 20, low: 30, medium: 63, high: 110 };

type Row = [id: string, label: string, note: string, group: string, quality?: PiperQuality];

/**
 * Голоса каталога. id — из piper-voices (`<локаль>-<голос>-<качество>`);
 * из него собирается и путь, и имя файла, поэтому ссылки не разъезжаются.
 */
const ROWS: Row[] = [
  // --- русские: официальные голоса rhasspy/piper-voices + один голос сообщества ---
  ["ru_RU-irina-medium", "Ирина", "женский, спокойный — «ведущая»", "Русские"],
  ["ru_RU-natasha-medium", "Наташа", "женский, тёплый — новая официальная модель (SOVA TTS; качается с Hugging Face)", "Русские"],
  ["ru_RU-dmitri-medium", "Дмитрий", "мужской, низкий и ровный", "Русские"],
  ["ru_RU-denis-medium", "Денис", "мужской, живой и разговорный", "Русские"],
  ["ru_RU-ruslan-medium", "Руслан", "мужской, дикторский — для объявлений", "Русские"],
  ["ru_RU-april682-medium", "Апрель", "женский, экспериментальный голос сообщества (только GitHub-набор)", "Русские", "medium"],
  // --- украинские и казахские: близкая фонетика, смешные для мемов ---
  ["uk_UA-ukrainian_tts-medium", "Украинский (Ukrainian TTS)", "несколько дикторов в одной модели", "Соседние языки"],
  ["uk_UA-lada-x_low", "Лада", "украинский, очень лёгкая модель", "Соседние языки"],
  ["kk_KZ-issai-high", "Исай", "казахский, максимальное качество", "Соседние языки"],
  ["kk_KZ-iseke-x_low", "Исеке", "казахский, лёгкая модель", "Соседние языки"],
  ["kk_KZ-raya-x_low", "Рая", "казахский, женский", "Соседние языки"],
  // --- английские: мемы и «твич-голос» ---
  ["en_US-amy-medium", "Эми", "американский женский, приятный", "Английские"],
  ["en_US-lessac-medium", "Лессак", "американский дикторский, чистый", "Английские"],
  ["en_US-ryan-high", "Райан", "американский мужской, максимальное качество", "Английские"],
  ["en_GB-alan-medium", "Алан", "британский мужской", "Английские"],
  ["en_GB-cori-high", "Кори", "британский женский, максимальное качество", "Английские"],
  // --- европейские ---
  ["de_DE-thorsten-medium", "Торстен", "немецкий мужской", "Европейские"],
  ["fr_FR-siwis-medium", "Сивис", "французский женский", "Европейские"],
  ["es_ES-davefx-medium", "Дав", "испанский мужской", "Европейские"],
  ["it_IT-paola-medium", "Паола", "итальянский женский", "Европейские"],
  ["pl_PL-darkman-medium", "Даркман", "польский мужской", "Европейские"],
  ["pt_BR-faber-medium", "Фабер", "бразильский португальский", "Европейские"],
  ["nl_NL-ronnie-medium", "Ронни", "нидерландский мужской", "Европейские"],
  ["tr_TR-dfki-medium", "DFKI", "турецкий, корпус DFKI", "Европейские"],
  ["cs_CZ-jirka-medium", "Ирка", "чешский мужской", "Европейские"],
  // --- азиатские ---
  ["zh_CN-huayan-medium", "Хуаянь", "китайский женский", "Азиатские"],
];

function presetOf([id, label, note, group, quality]: Row): PiperPreset {
  const [locale, speaker, detected] = id.split("-");
  const q = (quality ?? (detected as PiperQuality) ?? "medium") as PiperQuality;
  const lang = locale.split("_")[0];
  return {
    id,
    label,
    note,
    group,
    lang,
    locale,
    quality: q,
    sizeMb: SIZES[q] ?? 63,
    file: `${lang}/${locale}/${speaker}/${q}/${id}`,
  };
}

export const PIPER_PRESETS: PiperPreset[] = ROWS.map(presetOf);

/** Порядок групп в интерфейсе. */
export const PIPER_GROUPS = ["Русские", "Соседние языки", "Английские", "Европейские", "Азиатские"];

/**
 * Где лежат модели россыпью (`.onnx` + `.onnx.json`).
 *
 * Hugging Face — апстрим; в РФ он часто недоступен, поэтому рядом зеркало.
 * Все адреса при установке проверяются на скорость и доступность, так что
 * порядок здесь — только «по умолчанию».
 */
export const PIPER_VOICE_MIRRORS = [
  "https://huggingface.co/rhasspy/piper-voices/resolve/main",
  "https://hf-mirror.com/rhasspy/piper-voices/resolve/main",
];

/**
 * Готовые наборы голосов архивами на GitHub: там лежат `.zip` с моделью,
 * конфигом и лицензией. GitHub из РФ обычно открывается, когда Hugging Face
 * уже нет, поэтому это второй шанс для русского голоса.
 */
export const PIPER_VOICE_PACK_BASE =
  "https://github.com/Rotem12/piper-voices/releases/download/russian-voices-2026-12-14-r1";

/** Зеркала-прокси для GitHub: если сам GitHub не открывается. */
export const PIPER_PACK_PROXIES = ["", "https://ghproxy.net/", "https://gh-proxy.com/"];

/** Какие голоса есть готовыми архивами (остальные — только с HF). */
export const PIPER_PACK_IDS = new Set([
  "ru_RU-irina-medium",
  "ru_RU-dmitri-medium",
  "ru_RU-denis-medium",
  "ru_RU-ruslan-medium",
  // Голос сообщества из того же релиза GitHub-набора (rraaww/ru_piper, april682).
  "ru_RU-april682-medium",
]);

/**
 * Голоса, которые есть ТОЛЬКО в GitHub-наборе (в rhasspy/piper-voices их нет).
 * Для них не предлагаем ссылки на Hugging Face — только архив с GitHub.
 */
export const PIPER_PACK_ONLY_IDS = new Set(["ru_RU-april682-medium"]);

export type VoiceSource = {
  /** Стабильный ключ: `custom`, `pack:github`, `mirror:huggingface.co` … */
  id: string;
  /** Как показать в интерфейсе. */
  label: string;
  /** `onnx` — два файла, `zip` — архив с моделью и конфигом. */
  kind: "onnx" | "zip";
  /** Откуда качаем (для логов и подписи). */
  base: string;
  onnx?: string;
  json?: string;
  pack?: string;
};

function packUrls(preset: PiperPreset): Array<{ base: string; url: string }> {
  const custom = (process.env.GRIB_VOICE_PACK_BASE ?? "").trim();
  const base = custom || PIPER_VOICE_PACK_BASE;
  const file = `${preset.id}.zip`;
  const proxies = custom ? [""] : PIPER_PACK_PROXIES;
  return proxies.map((proxy) => ({
    base: proxy ? `${proxy}${base}` : base,
    url: proxy ? `${proxy}${base}/${file}` : `${base}/${file}`,
  }));
}

/**
 * Все источники для голоса, в порядке «сначала самое вероятное».
 * Установщик проверяет их параллельно и берёт тот, что отвечает первым.
 */
export function presetSources(preset: PiperPreset, mirrors: string[] = PIPER_VOICE_MIRRORS): VoiceSource[] {
  const sources: VoiceSource[] = [];
  const custom = (process.env.GRIB_VOICE_PRESET_BASE ?? "").trim();

  if (custom) {
    const urls = presetUrls(preset, custom);
    sources.push({ id: "custom", label: "свой адрес", kind: "onnx", base: custom, ...urls });
  }

  if (PIPER_PACK_IDS.has(preset.id)) {
    for (const pack of packUrls(preset)) {
      sources.push({ id: `pack:${pack.base}`, label: "GitHub-набор", kind: "zip", base: pack.base, pack: pack.url });
    }
  }

  // Голоса не из апстрима (только GitHub-набор) на HF не ищем — там их нет.
  if (!PIPER_PACK_ONLY_IDS.has(preset.id)) {
    for (const base of mirrors) {
      const urls = presetUrls(preset, base);
      sources.push({ id: `mirror:${base}`, label: mirrorLabel(base), kind: "onnx", base, ...urls });
    }
  }
  return sources;
}

/** Короткое имя зеркала для интерфейса. */
export function mirrorLabel(base: string): string {
  try {
    const host = new URL(base).host.replace(/^www\./, "");
    if (host.includes("huggingface.co")) return "Hugging Face";
    if (host.includes("hf-mirror")) return "hf-mirror";
    if (host.includes("github")) return "GitHub";
    if (host.includes("ghproxy") || host.includes("gh-proxy")) return "прокси GitHub";
    if (host.startsWith("127.0.0.1") || host.startsWith("localhost")) return "локальное зеркало";
    return host;
  } catch {
    return base;
  }
}

/** Базовый адрес по умолчанию (первый из зеркал). */
export const PIPER_VOICE_BASE = PIPER_VOICE_MIRRORS[0];

export function presetUrls(preset: PiperPreset, base = PIPER_VOICE_BASE): { onnx: string; json: string } {
  return {
    onnx: `${base}/${preset.file}.onnx`,
    json: `${base}/${preset.file}.onnx.json`,
  };
}

/** Ссылки на все возможные зеркала — для кнопки «ссылка» в интерфейсе. */
export function presetAllUrls(preset: PiperPreset, bases: string[] = PIPER_VOICE_MIRRORS): Array<{ base: string; onnx: string; json: string }> {
  // Голос только из GitHub-набора: кнопка-ссылка копирует адрес архива .zip.
  if (PIPER_PACK_ONLY_IDS.has(preset.id)) {
    return packUrls(preset).map((pack) => ({ base: pack.base, onnx: pack.url, json: "" }));
  }
  return bases.map((base) => ({ base, ...presetUrls(preset, base) }));
}

export const VOICE_PREFIX = "piper:";

/** Явный выбор системного голоса Web Speech (в настройках это строка "system"). */
export const SYSTEM_VOICE = "system";

export function piperVoiceString(id: string): string {
  return `${VOICE_PREFIX}${id}`;
}

export type ParsedVoice = {
  /** `piper` — нейросетевой голос приложения, `system` — голос ОС. */
  engine: "piper" | "system";
  id: string;
};

/** Разбор строки голоса: `piper:irina` — наш, всё остальное — системное имя. */
/**
 * Что означает строка голоса в настройках.
 *
 *   ""            — нейросеть Piper с голосом по умолчанию (русский, если он есть);
 *   "piper:<id>"  — конкретная модель Piper;
 *   "system"      — системный Web Speech (браузер/Windows), выбран осознанно;
 *   любое имя     — конкретный системный голос (старые настройки);
 *   "gribo:<id>"  — наследие eSpeak: считаем «голос не выбран», но движок Piper.
 *
 * Раньше пустая строка означала системный голос: приложение с установленными
 * русскими моделями могло заговорить голосом ОС — например украинским, если
 * другого в системе нет. Теперь «пусто» = «нейросеть по умолчанию».
 */
export function parseVoice(voice: string | undefined | null): ParsedVoice {
  const value = String(voice ?? "").trim();
  if (value === "system" || value === SYSTEM_VOICE) return { engine: "system", id: "" };
  if (value.startsWith(VOICE_PREFIX)) return { engine: "piper", id: value.slice(VOICE_PREFIX.length) };
  if (value.startsWith("gribo:")) return { engine: "piper", id: "" };
  if (!value) return { engine: "piper", id: "" };
  return { engine: "system", id: value };
}

/** Серверный голос (WAV считается приложением), а не голос браузера. */
export function isEngineVoice(voice: string | undefined | null): boolean {
  return parseVoice(voice).engine === "piper";
}

/** Подпись голоса для интерфейса: своё имя, иначе id. */
export function voiceLabelOf(voice: string | undefined | null, list: PiperVoiceInfo[] = []): string {
  const parsed = parseVoice(voice);
  if (parsed.engine === "system") return parsed.id || "системный (Web Speech)";
  if (!parsed.id) {
    // «По умолчанию» — это не «не выбран»: называем голос, который заговорит.
    const russian = list.find((v) => String(v.lang || "").toLowerCase().startsWith("ru"));
    const fallback = russian ?? list[0];
    return fallback ? `${fallback.label} · по умолчанию` : "по умолчанию (голос не установлен)";
  }
  return list.find((v) => v.id === parsed.id)?.label ?? parsed.id;
}

/** Русский ли голос. Русские фразы нерусская модель прочитает с акцентом. */
export function isRussianVoice(info: { lang?: string; id?: string } | null | undefined): boolean {
  if (!info) return false;
  return String(info.lang || info.id || "").toLowerCase().startsWith("ru");
}
