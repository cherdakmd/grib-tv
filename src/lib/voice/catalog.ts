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
  // --- русские (единственные four, которые обучены на русском) ---
  ["ru_RU-irina-medium", "Ирина", "женский, спокойный — «ведущая»", "Русские"],
  ["ru_RU-dmitri-medium", "Дмитрий", "мужской, низкий и ровный", "Русские"],
  ["ru_RU-denis-medium", "Денис", "мужской, живой и разговорный", "Русские"],
  ["ru_RU-ruslan-medium", "Руслан", "мужской, дикторский — для объявлений", "Русские"],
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
 * Где лежат модели. Первый адрес — апстрим на Hugging Face, второй — его
 * зеркало (в РФ HF часто недоступен), третий можно задать своим.
 */
export const PIPER_VOICE_MIRRORS = [
  "https://huggingface.co/rhasspy/piper-voices/resolve/main",
  "https://hf-mirror.com/rhasspy/piper-voices/resolve/main",
];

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
  return bases.map((base) => ({ base, ...presetUrls(preset, base) }));
}

export const VOICE_PREFIX = "piper:";

export function piperVoiceString(id: string): string {
  return `${VOICE_PREFIX}${id}`;
}

export type ParsedVoice = {
  /** `piper` — нейросетевой голос приложения, `system` — голос ОС. */
  engine: "piper" | "system";
  id: string;
};

/** Разбор строки голоса: `piper:irina` — наш, всё остальное — системное имя. */
export function parseVoice(voice: string | undefined | null): ParsedVoice {
  const value = String(voice ?? "").trim();
  if (value.startsWith(VOICE_PREFIX)) return { engine: "piper", id: value.slice(VOICE_PREFIX.length) };
  // Старые настройки (1.20.0 и раньше) хранили `gribo:<id>` — синтез eSpeak
  // больше не нужен, поэтому такой выбор считаем «голос не выбран».
  if (value.startsWith("gribo:")) return { engine: "piper", id: "" };
  return { engine: "system", id: value };
}

/** Серверный голос (WAV считается приложением), а не голос браузера. */
export function isEngineVoice(voice: string | undefined | null): boolean {
  return parseVoice(voice).engine === "piper";
}

/** Подпись голоса для интерфейса: своё имя, иначе id. */
export function voiceLabelOf(voice: string | undefined | null, list: PiperVoiceInfo[] = []): string {
  const parsed = parseVoice(voice);
  if (parsed.engine === "system") return parsed.id || "как в системе";
  if (!parsed.id) return "голос не выбран";
  return list.find((v) => v.id === parsed.id)?.label ?? parsed.id;
}
