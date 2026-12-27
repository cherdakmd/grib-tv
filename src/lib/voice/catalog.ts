// ===========================================================================
// voice/catalog.ts — каталог голосов Piper и строки голоса.
//
// Голос — это пара файлов `<id>.onnx` + `<id>.onnx.json`, установленных в папку
// данных приложения (см. piper.ts). Здесь только клиентская часть: как голос
// называется, какие голоса можно скачать одним нажатием и как записать выбор
// в настройки (`piper:<id>` или имя системного голоса).
//
// Модели — из проекта Piper (rhasspy/piper-voices): каждая со своей лицензией
// (в основном CC BY 4.0 и MIT), движок — MIT/GPL-3.0, подробности в
// THIRD_PARTY_NOTICES.md.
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

export type PiperPreset = {
  id: string;
  label: string;
  note: string;
  /** Язык и качество — как в каталоге Piper. */
  lang: string;
  quality: "low" | "medium" | "high";
  sizeMb: number;
  file: string;
};

/**
 * Голоса, которые приложение умеет скачать само. Все — русские, medium:
 * звучат живо и считаются на обычном CPU. Имена файлов совпадают с
 * rhasspy/piper-voices, поэтому ссылки собираются без магии.
 */
export const PIPER_PRESETS: PiperPreset[] = [
  { id: "irina", label: "Ирина", note: "Женский, спокойный — «ведущая»", lang: "ru_RU", quality: "medium", sizeMb: 63, file: "ru/ru_RU/irina/medium/ru_RU-irina-medium" },
  { id: "dmitri", label: "Дмитрий", note: "Мужской, низкий и ровный", lang: "ru_RU", quality: "medium", sizeMb: 63, file: "ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium" },
  { id: "denis", label: "Денис", note: "Мужской, живой и разговорный", lang: "ru_RU", quality: "medium", sizeMb: 63, file: "ru/ru_RU/denis/medium/ru_RU-denis-medium" },
  { id: "ruslan", label: "Руслан", note: "Мужской, дикторский — для объявлений", lang: "ru_RU", quality: "medium", sizeMb: 63, file: "ru/ru_RU/ruslan/medium/ru_RU-ruslan-medium" },
];

/** Базовый адрес каталога голосов. Переопределяется для тестов/зеркал. */
export const PIPER_VOICE_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main";

export function presetUrls(preset: PiperPreset, base = PIPER_VOICE_BASE): { onnx: string; json: string } {
  return {
    onnx: `${base}/${preset.file}.onnx`,
    json: `${base}/${preset.file}.onnx.json`,
  };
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
