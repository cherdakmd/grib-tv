// ===========================================================================
// sound.ts — звуковая схема Grib TV.
//
// Звуки не лежат файлами: их собирает Web Audio из осцилляторов и шума. Поэтому
// приложение остаётся лёгким и работает офлайн, а тембр можно менять под стиль
// банки — пиксельная сцена шипит квадратной волной, акварель дышит синусами.
//
// Здесь только данные и правила (без DOM): что за сигнал, к какому событию он
// относится, какие настройки валидны. Сам синтез — в sound-engine.ts.
// ===========================================================================

export const SOUND_PACKS = {
  real: { label: "Склянка", hint: "Стекло и вода: мягкие пузыри, тихие всплески" },
  toon: { label: "Мультяшный", hint: "Пружинистые «боинги» и звонкие колокольчики" },
  pixel: { label: "8-бит", hint: "Квадратные волны, короткие арпеджио, хип-хоп паузы" },
  neon: { label: "Синт", hint: "Пилообразные свипы и длинный гулкий хвост" },
  watercolor: { label: "Акварель", hint: "Мягкие синусы, шорох кисти, долгие затухания" },
} as const;

export type SoundPackId = keyof typeof SOUND_PACKS;
export type SoundPackChoice = "auto" | SoundPackId;

export const SOUND_GROUPS = {
  care: { label: "Уход", hint: "чай, сахар, погладить, помыть, сон" },
  chat: { label: "Чат", hint: "сообщения зрителей и команды" },
  donations: { label: "Донаты", hint: "деньги, баллы канала, крупные суммы" },
  growth: { label: "Рост", hint: "вылупление, новая стадия, мутация" },
  health: { label: "Здоровье", hint: "болезни, лечение, токсичность" },
} as const;

export type SoundGroup = keyof typeof SOUND_GROUPS;

export type SoundCueId =
  | "chat"
  | "tea"
  | "sugar"
  | "pet"
  | "wash"
  | "sleep"
  | "wake"
  | "dance"
  | "donate"
  | "bigDonate"
  | "toxin"
  | "mutate"
  | "heal"
  | "hatch"
  | "stage"
  | "illness";

export type SoundCueDef = {
  id: SoundCueId;
  label: string;
  group: SoundGroup;
  emoji: string;
};

export const SOUND_CUES: SoundCueDef[] = [
  { id: "chat", label: "Сообщение в чате", group: "chat", emoji: "💬" },
  { id: "tea", label: "Налили чай", group: "care", emoji: "🫖" },
  { id: "sugar", label: "Сахар", group: "care", emoji: "🧂" },
  { id: "pet", label: "Погладили", group: "care", emoji: "🤲" },
  { id: "wash", label: "Помыли банку", group: "care", emoji: "🚿" },
  { id: "sleep", label: "Усыпили", group: "care", emoji: "😴" },
  { id: "wake", label: "Разбудили", group: "care", emoji: "☀️" },
  { id: "dance", label: "Тряска и игры", group: "care", emoji: "🕺" },
  { id: "donate", label: "Донат", group: "donations", emoji: "💰" },
  { id: "bigDonate", label: "Крупный донат", group: "donations", emoji: "💎" },
  { id: "toxin", label: "Навредили", group: "health", emoji: "🧪" },
  { id: "mutate", label: "Мутация", group: "growth", emoji: "🧬" },
  { id: "heal", label: "Лечение", group: "health", emoji: "🩹" },
  { id: "hatch", label: "Вылупление", group: "growth", emoji: "🐣" },
  { id: "stage", label: "Новая стадия", group: "growth", emoji: "👑" },
  { id: "illness", label: "Заболел", group: "health", emoji: "🦠" },
];

const CUE_BY_CODE: Record<string, SoundCueId> = {
  // чат и разговоры
  chat: "chat",
  talk: "chat",
  sing: "chat",
  help: "chat",
  cooldowns: "chat",
  rename: "chat",
  // уход за банкой
  feed_tea: "tea",
  big_feed: "tea",
  super_feed: "tea",
  feast_combo: "tea",
  tea: "tea",
  add_sugar: "sugar",
  sugar: "sugar",
  pet: "pet",
  soothe: "pet",
  wash: "wash",
  sleep: "sleep",
  wake: "wake",
  play: "dance",
  shake: "dance",
  dance: "dance",
  // деньги
  donation_boost: "donate",
  donate: "donate",
  donation: "donate",
  // рост и здоровье
  mythic_mutate: "mutate",
  mutate: "mutate",
  heal: "heal",
  restore: "heal",
  recovered: "heal",
  toxin: "toxin",
  hatch: "hatch",
  stage_up: "stage",
  illness: "illness",
};

/** Крупный донат: порог по сумме (₽/валюта доната) для «драгоценного» сигнала. */
export const BIG_DONATION_AMOUNT = 500;

/**
 * Какое событие журнала каким сигналом озвучивать.
 * Возвращает null, если событие тихое (например, служебные записи тика).
 */
export function cueForEvent(event: {
  effectCode?: string | null;
  source?: string | null;
  amount?: number | null;
}): SoundCueId | null {
  const code = (event.effectCode ?? "").trim();
  if (code && CUE_BY_CODE[code]) {
    if (CUE_BY_CODE[code] === "donate" && (event.amount ?? 0) >= BIG_DONATION_AMOUNT) return "bigDonate";
    return CUE_BY_CODE[code];
  }
  if (event.source === "donation_alerts" || event.source === "twitch_pubsub" || event.source === "channel_points") {
    return (event.amount ?? 0) >= BIG_DONATION_AMOUNT ? "bigDonate" : "donate";
  }
  return null;
}

export type SoundGroupMap = Record<SoundGroup, boolean>;

export type SoundSettings = {
  enabled: boolean;
  /** Громкость 0–100. */
  volume: number;
  /** auto — тембр под текущий стиль банки. */
  pack: SoundPackChoice;
  groups: SoundGroupMap;
};

export const DEFAULT_SOUND: SoundSettings = {
  enabled: true,
  volume: 55,
  pack: "auto",
  groups: { care: true, chat: true, donations: true, growth: true, health: true },
};

export const SOUND_STORAGE_KEY = "grib_sound_v1";
export const SOUND_EVENT = "grib-sound-change";

/** Нормализация настроек из базы/запроса: мусор не должен выключать звук сам собой. */
export function normalizeSoundSettings(input: unknown): SoundSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const groupsRaw = (raw.groups && typeof raw.groups === "object" ? raw.groups : {}) as Record<string, unknown>;

  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_SOUND.enabled;
  const volumeNum = Number(raw.volume);
  const volume = Number.isFinite(volumeNum) ? Math.min(100, Math.max(0, Math.round(volumeNum))) : DEFAULT_SOUND.volume;

  const packRaw = typeof raw.pack === "string" ? raw.pack : DEFAULT_SOUND.pack;
  const pack: SoundPackChoice =
    packRaw === "auto" || packRaw in SOUND_PACKS ? (packRaw as SoundPackChoice) : DEFAULT_SOUND.pack;

  const groups = { ...DEFAULT_SOUND.groups };
  for (const key of Object.keys(SOUND_GROUPS) as SoundGroup[]) {
    if (typeof groupsRaw[key] === "boolean") groups[key] = groupsRaw[key] as boolean;
  }

  return { enabled, volume, pack, groups };
}

/** Тембр для конкретной сцены: auto → стиль графики гриба. */
export function resolvePack(choice: SoundPackChoice, art?: string | null): SoundPackId {
  if (choice !== "auto") return choice;
  const style = (art ?? "").toLowerCase();
  if (style in SOUND_PACKS) return style as SoundPackId;
  return "real";
}

/** Играть ли сигнал при текущих настройках (и включена ли группа события). */
export function shouldPlayCue(settings: SoundSettings, cue: SoundCueId): boolean {
  if (!settings.enabled || settings.volume <= 0) return false;
  const def = SOUND_CUES.find((c) => c.id === cue);
  if (!def) return false;
  return settings.groups[def.group] !== false;
}
