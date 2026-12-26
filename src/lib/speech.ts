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

export type SpeechSettings = {
  enabled: boolean;
  /** Темп: 0.6 — медленно, 1.6 — скороговорка. */
  rate: number;
  /** Высота голоса: ниже — солидный гриб, выше — писклявый. */
  pitch: number;
  /** Громкость 0..100. */
  volume: number;
  /** Имя голоса из speechSynthesis.getVoices(), пусто — авто. */
  voice: string;
  /** Говорить реплики из событий (донаты, чай, лечение). */
  events: boolean;
  /** Болтать самому раз в N секунд (пузырь + голос). */
  chatter: boolean;
};

export const DEFAULT_SPEECH: SpeechSettings = {
  enabled: false,
  rate: 1,
  pitch: 1.05,
  volume: 80,
  voice: "",
  events: true,
  chatter: false,
};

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
  };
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

/** Что гриб скажет про конкретное событие (null — молчим). */
export function speechForEvent(event: Pick<EventDTO, "effectCode" | "actorName" | "amount" | "source">): string | null {
  const code = String(event.effectCode ?? "");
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
export function chatterSpeech(mood: Mood, replica: string | null | undefined, seed = Math.random()): string {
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
