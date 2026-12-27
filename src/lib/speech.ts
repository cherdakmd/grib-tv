// ===========================================================================
// speech.ts — синтез речи: гриб говорит вслух.
//
// Никаких внешних сервисов и mp3: используется Web Speech API браузера
// (speechSynthesis), поэтому голос работает офлайн и в OBS-браузере. Настройки
// (тембр, темп, громкость, выбранный голос) живут в базе вместе с остальными —
// значит, OBS-оверлей говорит тем же голосом, что и пульт.
//
// Модуль чистый: тексты и нормализация настроек. Само озвучивание — в
// use-speech.ts, потому что это браузерный API.
// ===========================================================================

import { clamp, type EventDTO, type Mood } from "./game";
import { cosmeticById, DEFAULT_REPLICA_PHRASE } from "./cosmetics";
import { normalizeCustomVoices, type CustomVoice } from "./voice/catalog";

/** Сохранённый «свой голос»: имя + параметры, чтобы переключаться в один клик. */
export type VoiceProfile = {
  id: string;
  label: string;
  /** `gribo:pirate` — свой движок, иначе имя системного голоса. */
  voice: string;
  rate: number;
  pitch: number;
  /** Подстройка тембра своего движка (у старых профилей её нет). */
  tune?: SpeechSettings["tune"];
};

export type SpeechSettings = {
  enabled: boolean;
  /** Темп: 0.6 — медленно, 1.6 — скороговорка. */
  rate: number;
  /** Высота голоса: ниже — солидный гриб, выше — писклявый. */
  pitch: number;
  /** Громкость 0..100. */
  volume: number;
  /**
   * Строка голоса: `gribo:<id>` — свой движок (см. lib/voice), иначе имя
   * голоса из speechSynthesis.getVoices(); пусто — автоматически.
   */
  voice: string;
  /** Говорить реплики из событий (донаты, чай, лечение). */
  events: boolean;
  /** Болтать самому раз в N секунд (пузырь + голос). */
  chatter: boolean;
  /** Свой текст реплики на событие (код эффекта → фраза). Пусто — встроенная. */
  phrases: Record<string, string>;
  /** Свои болталки для настроения (пусто — встроенные). */
  chatterLines: string[];
  /** Сохранённые голоса пользователя. */
  profiles: VoiceProfile[];
  /** Свои голоса и дикторы (установленные вручную или взятые из системы). */
  customVoices: CustomVoice[];
  /**
   * Ручная подстройка своего движка (0 — как в голосе каталога):
   * высота 0..99, скорость 80..300 слов/мин, диапазон интонации 1..100.
   */
  tune: { pitch: number; rate: number; range: number };
};

export const DEFAULT_SPEECH: SpeechSettings = {
  enabled: false,
  rate: 1,
  pitch: 1.05,
  volume: 80,
  // По умолчанию — свой движок: он есть всегда, даже без русского голоса в ОС.
  voice: "gribo:scoby",
  events: true,
  chatter: false,
  phrases: {},
  chatterLines: [],
  profiles: [],
  customVoices: [],
  tune: { pitch: 0, rate: 0, range: 0 },
};

/** Сколько своих фраз и болталок можно хранить (защита от мегабайтов в базе). */
export const MAX_PHRASES = 40;
export const MAX_CHATTER_LINES = 30;
export const MAX_PROFILES = 8;

export function normalizeSpeechSettings(input: unknown): SpeechSettings {
  const raw = (input ?? {}) as Partial<Record<keyof SpeechSettings, unknown>>;
  const num = (v: unknown, fallback: number, min: number, max: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(Math.round(n * 100) / 100, min, max) : fallback;
  };
  return {
    enabled: raw.enabled === undefined ? DEFAULT_SPEECH.enabled : Boolean(raw.enabled),
    rate: num(raw.rate, DEFAULT_SPEECH.rate, 0.6, 1.6),
    pitch: num(raw.pitch, DEFAULT_SPEECH.pitch, 0.4, 1.8),
    volume: num(raw.volume, DEFAULT_SPEECH.volume, 0, 100),
    voice: typeof raw.voice === "string" ? raw.voice.slice(0, 120) : "",
    events: raw.events === undefined ? DEFAULT_SPEECH.events : Boolean(raw.events),
    chatter: raw.chatter === undefined ? DEFAULT_SPEECH.chatter : Boolean(raw.chatter),
    phrases: normalizePhrases(raw.phrases),
    chatterLines: normalizeLines(raw.chatterLines),
    profiles: normalizeProfiles(raw.profiles),
    tune: normalizeTune(raw.tune),
    customVoices: normalizeCustomVoices(raw.customVoices),
  };
}

function normalizeTune(input: unknown): SpeechSettings["tune"] {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const pick = (v: unknown, min: number, max: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  };
  return {
    pitch: pick(raw.pitch, 1, 99),
    rate: pick(raw.rate, 80, 300),
    range: pick(raw.range, 1, 100),
  };
}

function normalizePhrases(input: unknown): Record<string, string> {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [code, value] of Object.entries(raw)) {
    if (count >= MAX_PHRASES) break;
    if (typeof value !== "string") continue;
    const text = value.trim().slice(0, 180);
    if (!text || !/^[a-z_]+$/.test(code)) continue;
    out[code] = text;
    count += 1;
  }
  return out;
}

function normalizeLines(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const value of input) {
    if (typeof value !== "string") continue;
    const line = value.trim().slice(0, 180);
    if (!line) continue;
    out.push(line);
    if (out.length >= MAX_CHATTER_LINES) break;
  }
  return out;
}

function normalizeProfiles(input: unknown): VoiceProfile[] {
  if (!Array.isArray(input)) return [];
  const out: VoiceProfile[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const label = typeof item.label === "string" ? item.label.trim().slice(0, 40) : "";
    if (!label) continue;
    out.push({
      id: typeof item.id === "string" && item.id ? item.id.slice(0, 40) : `voice-${out.length + 1}`,
      label,
      voice: typeof item.voice === "string" ? item.voice.slice(0, 120) : "",
      rate: clamp(Number(item.rate) || 1, 0.6, 1.6),
      pitch: clamp(Number(item.pitch) || 1, 0.4, 1.8),
      ...(item.tune ? { tune: normalizeTune(item.tune) } : {}),
    });
    if (out.length >= MAX_PROFILES) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Тексты. Короткие фразы: синтез речи в браузере плохо читает длинные периоды,
// а в эфире гриб не должен монологи разводить.
// ---------------------------------------------------------------------------

function amountWords(amount: number | null | undefined): string {
  const n = Math.round(Number(amount ?? 0));
  if (!n) return "";
  return `${n} ${n % 10 === 1 && n % 100 !== 11 ? "рубль" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "рубля" : "рублей"}`;
}

const EVENT_LINES: Record<string, string[]> = {
  feed_tea: ["Буль-буль! Спасибо за чай.", "Свежий чаёк! Как же хорошо."],
  add_sugar: ["Сахар! Сейчас заброжу повеселее.", "Сладко-сладко, спасибо!"],
  pet: ["Ммм, погладь ещё.", "Обожаю, когда меня гладят."],
  talk: ["Я всё слышу, я же гриб.", "Спасибо, что поговорил со мной."],
  sing: ["Подпеваю пузырьками!", "Какая мелодия, я аж забулькал."],
  wash: ["Чисто! Блестит, как новая банка.", "Ух, свежесть!"],
  soothe: ["Я успокоился. Спасибо.", "Тишина и покой."],
  play: ["Ура, играем!", "Буль-прыг!"],
  sleep: ["Ухожу в дрёму. Тише.", "Спокойной ночи, банка."],
  heal: ["Лечение подействовало, я снова бодр.", "Спасибо, доктор!"],
  drain: ["Слили лишнее — наконец-то не переливается.", "Дышится легче."],
  overfill: ["Ой! Через край же!", "Я же не резиновый!"],
  donation_boost: ["Спасибо за донат!", "Донат? Для меня? Спасибо!"],
  big_feed: ["Ого, большая подача! Спасибо!", "Пир на всю банку!"],
  super_feed: ["Царская подача! Благодарю!"],
  feast_combo: ["Пир-комбо! Я счастливый гриб!"],
  restore: ["Реанимация! Я снова живой.", "Полная чистка, спасибо!"],
  mythic_mutate: ["Мутация! Я становлюсь легендой.", "Новая форма, новое я!"],
  toxin: ["Фу! Кто это сделал?", "Кисло… не смешно."],
  mold_clear: ["Плесень смыта, спасибо."],
};

const MOOD_LINES: Record<Mood, string[]> = {
  happy: ["Мне хорошо. Буль.", "Какой прекрасный эфир."],
  calm: ["Брожу потихоньку.", "Тихий вечер, тёплый чай."],
  sad: ["Мне немного грустно.", "Погладьте меня, пожалуйста."],
  toxic: ["Я устал от вас, честно.", "Не трогайте меня."],
};

/** Реплика из надетой «реплики» коллекции (или «Буль» по умолчанию). */
export function signaturePhrase(replica: string | null | undefined): string {
  return cosmeticById(replica)?.phrase ?? DEFAULT_REPLICA_PHRASE;
}

/** События, для которых можно прописать свою фразу (то, что гриб говорит чаще всего). */
export const SPEECH_EVENTS: Array<{ code: string; label: string }> = [
  { code: "feed_tea", label: "Подлили чая" },
  { code: "add_sugar", label: "Добавили сахар" },
  { code: "pet", label: "Погладили" },
  { code: "talk", label: "Поговорили" },
  { code: "sing", label: "Спели песню" },
  { code: "wash", label: "Помыли банку" },
  { code: "play", label: "Поиграли" },
  { code: "sleep", label: "Уложили спать" },
  { code: "heal", label: "Полечили" },
  { code: "drain", label: "Слили лишнее" },
  { code: "overfill", label: "Перелив («через край»)" },
  { code: "donation_boost", label: "Донат" },
  { code: "big_feed", label: "Большая подача" },
  { code: "super_feed", label: "Царская подача" },
  { code: "feast_combo", label: "Пир-комбо" },
  { code: "restore", label: "Реанимация" },
  { code: "mythic_mutate", label: "Мифическая мутация" },
  { code: "toxin", label: "Пранк-токсин" },
];

/** Что гриб скажет про конкретное событие (null — молчим). */
export function speechForEvent(
  event: Pick<EventDTO, "effectCode" | "actorName" | "amount" | "source">,
  phrases?: Record<string, string> | null,
): string | null {
  const code = String(event.effectCode ?? "");
  // Своя фраза важнее встроенной: стример сам решает, что говорит гриб.
  const custom = phrases?.[code];
  if (custom && custom.trim()) {
    const money = amountWords(event.amount);
    const who = String(event.actorName ?? "").trim();
    return custom
      .replace(/\{name\}/gi, who)
      .replace(/\{amount\}/gi, String(Math.round(Number(event.amount ?? 0))))
      .replace(/\{money\}/gi, money || "донат");
  }
  const lines = EVENT_LINES[code];
  const money = amountWords(event.amount);
  if (lines && lines.length > 0 && code !== "donation_boost" && code !== "big_feed" && code !== "super_feed") {
    return lines[0];
  }
  if (event.source === "donation_alerts" && Number(event.amount ?? 0) > 0) {
    const who = String(event.actorName ?? "").trim();
    const thanks = lines?.[0] ?? "Спасибо за донат!";
    return `${who ? `${who}, ` : ""}${thanks}${money ? ` ${money} — это много чая.` : ""}`;
  }
  return lines?.[0] ?? null;
}

/** Свободная болтовня по настроению — с учётом надетой реплики. */
export function chatterSpeech(
  mood: Mood,
  replica: string | null | undefined,
  seed = Math.random(),
  customLines?: string[] | null,
): string {
  // Свои болталки, если стример их написал: они важнее встроенных.
  if (customLines && customLines.length > 0) {
    const idx = Math.min(customLines.length - 1, Math.floor(seed * customLines.length));
    return customLines[idx];
  }
  const pool = MOOD_LINES[mood] ?? MOOD_LINES.calm;
  // Раз в три реплики гриб говорит свою «фирменную» фразу из коллекции.
  if (seed < 0.34) return signaturePhrase(replica);
  const idx = Math.min(pool.length - 1, Math.floor(seed * pool.length));
  return pool[idx];
}

/** Подпись голоса для списка выбора: «Ru-RU · Milena». */
export function voiceLabel(name: string, lang: string): string {
  return `${lang || "—"} · ${name || "без имени"}`;
}
