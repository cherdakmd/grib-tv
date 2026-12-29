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
  real: {
    label: "Склянка",
    hint: "Стекло и вода: мягкие пузыри, тихие всплески",
    note: "хор +4 цента, короткий «стеклянный» зал",
  },
  toon: { label: "Мультяшный", hint: "Пружинистые «боинги» и звонкие колокольчики", note: "треугольник, быстрая атака" },
  pixel: { label: "8-бит", hint: "Квадратные волны, короткие арпеджио, хип-хоп паузы", note: "квадрат + октава, сухой звук" },
  neon: { label: "Синт", hint: "Пилообразные свипы и длинный гулкий хвост", note: "пила, широкое стерео, большой зал" },
  watercolor: {
    label: "Акварель",
    hint: "Мягкие синусы, шорох кисти, долгие затухания",
    note: "синусы, медленная атака, много воздуха",
  },
  lofi: {
    label: "Лоу-фай",
    hint: "Тёплый треугольник, пыль винила, близкий «шкаф»",
    note: "мягкая нелинейность, суб-октава, без звона",
  },
  glass: {
    label: "Стекло",
    hint: "Колокольчики с октавой сверху и длинным шлейфом",
    note: "октава +30%, длинный зал, широкое стерео",
  },
} as const;

export type SoundPackId = keyof typeof SOUND_PACKS;
export type SoundPackChoice = "auto" | SoundPackId;

export const SOUND_GROUPS = {
  care: { label: "Уход", hint: "чай, сахар, погладить, помыть, сон" },
  chat: { label: "Беседа", hint: "разговор с грибом, песня, реплики" },
  donations: { label: "Донаты", hint: "деньги, баллы канала, крупные суммы" },
  growth: { label: "Рост", hint: "вылупление, новая стадия, мутация" },
  health: { label: "Здоровье", hint: "болезни, лечение, токсичность" },
} as const;

export type SoundGroup = keyof typeof SOUND_GROUPS;

export type SoundCueId =
  // чат и голос
  | "chat"
  | "talk"
  | "sing"
  // уход за банкой
  | "tea"
  | "bigFeed"
  | "superFeed"
  | "feast"
  | "sugar"
  | "pet"
  | "soothe"
  | "wash"
  | "sleep"
  | "wake"
  | "play"
  | "shake"
  // деньги
  | "coin"
  | "donate"
  | "bigDonate"
  | "mythicDonate"
  // рост и здоровье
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
  { id: "chat", label: "Реплика гриба", group: "chat", emoji: "💬" },
  { id: "talk", label: "Поговорили с грибом", group: "chat", emoji: "🗣️" },
  { id: "sing", label: "Спели песню", group: "chat", emoji: "🎵" },
  { id: "tea", label: "Подлили чая", group: "care", emoji: "🫖" },
  { id: "bigFeed", label: "Большая подача", group: "care", emoji: "🍶" },
  { id: "superFeed", label: "Царская подача", group: "care", emoji: "🏺" },
  { id: "feast", label: "Пир-комбо", group: "care", emoji: "🎉" },
  { id: "sugar", label: "Добавили сахар", group: "care", emoji: "🧂" },
  { id: "pet", label: "Погладили", group: "care", emoji: "🤲" },
  { id: "soothe", label: "Помирились", group: "care", emoji: "🤝" },
  { id: "wash", label: "Промыли банку", group: "care", emoji: "🚿" },
  { id: "sleep", label: "Уложили спать", group: "care", emoji: "😴" },
  { id: "wake", label: "Разбудили", group: "care", emoji: "☀️" },
  { id: "play", label: "Поиграли", group: "care", emoji: "🎲" },
  { id: "shake", label: "Потрясли банку", group: "care", emoji: "🫨" },
  { id: "coin", label: "Небольшой донат", group: "donations", emoji: "🪙" },
  { id: "donate", label: "Донат", group: "donations", emoji: "💰" },
  { id: "bigDonate", label: "Крупный донат (500+)", group: "donations", emoji: "💎" },
  { id: "mythicDonate", label: "Царский донат (1000+)", group: "donations", emoji: "👑" },
  { id: "toxin", label: "Подкислили", group: "health", emoji: "🧪" },
  { id: "heal", label: "Лечение", group: "health", emoji: "🩹" },
  { id: "illness", label: "Заболел", group: "health", emoji: "🦠" },
  { id: "mutate", label: "Мутация", group: "growth", emoji: "🧬" },
  { id: "hatch", label: "Вылупление", group: "growth", emoji: "🐣" },
  { id: "stage", label: "Новая стадия", group: "growth", emoji: "⭐" },
];

/**
 * Пауза между одинаковыми сигналами, мс. Частые события (чат, разговор)
 * глушим сильнее: строчка зрителей иначе превращается в пулемёт.
 * Донаты не душим — каждый донат заслуживает своего звука.
 */
export const CUE_COOLDOWN_MS: Partial<Record<SoundCueId, number>> = {
  chat: 900,
  talk: 1200,
  sing: 2000,
  pet: 400,
  tea: 250,
  sugar: 250,
  coin: 0,
  donate: 0,
  bigDonate: 0,
  mythicDonate: 0,
};

const CUE_BY_CODE: Record<string, SoundCueId> = {
  // чат и голос
  chat: "chat",
  talk: "talk",
  sing: "sing",
  help: "chat",
  cooldowns: "chat",
  rename: "talk",
  // уход за банкой — у каждой команды своя интонация
  feed_tea: "tea",
  tea: "tea",
  big_feed: "bigFeed",
  super_feed: "superFeed",
  feast_combo: "feast",
  add_sugar: "sugar",
  sugar: "sugar",
  pet: "pet",
  soothe: "soothe",
  wash: "wash",
  drain: "wash",
  overfill: "bigDonate",
  sleep: "sleep",
  wake: "wake",
  play: "play",
  shake: "shake",
  dance: "play",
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

/**
 * Ступени донатов: сумма → сигнал. Чем больше сумма, тем богаче звук.
 * Порог в валюте доната (₽ по умолчанию).
 */
export const DONATION_TIERS: Array<{ min: number; cue: SoundCueId; label: string }> = [
  { min: 1000, cue: "mythicDonate", label: "Царский донат" },
  { min: 500, cue: "bigDonate", label: "Крупный донат" },
  { min: 100, cue: "donate", label: "Донат" },
  { min: 0, cue: "coin", label: "Мелочь на сахар" },
];

/** Совместимость: раньше был один порог «крупного» доната. */
export const BIG_DONATION_AMOUNT = 500;

export function donationCue(amount: number | null | undefined): SoundCueId {
  const value = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return DONATION_TIERS.find((tier) => value >= tier.min)?.cue ?? "coin";
}

/**
 * Какое событие журнала каким сигналом озвучивать.
 * Возвращает null, если событие тихое (служебные записи без звука).
 */
export function cueForEvent(event: {
  effectCode?: string | null;
  source?: string | null;
  amount?: number | null;
}): SoundCueId | null {
  const code = (event.effectCode ?? "").trim();
  const money = event.source === "donation_alerts" || event.source === "twitch_pubsub" || event.source === "channel_points";

  // Донат озвучивается по сумме: 1 ₽ звенит скромно, 1000 ₽ — по-царски.
  if (money || code === "donation_boost" || code === "donate" || code === "donation") {
    return donationCue(event.amount);
  }
  if (code && CUE_BY_CODE[code]) return CUE_BY_CODE[code];
  return null;
}

export type SoundGroupMap = Record<SoundGroup, boolean>;

/** «off» — событие молчит, иначе — id сигнала, который прозвучит вместо родного. */
export type SoundBinding = SoundCueId | "off";

/** Своя раскладка: слот события (`SoundCueId`) → выбранный сигнал. Пусто = родной звук. */
export type SoundBindings = Partial<Record<SoundCueId, SoundBinding>>;

export type SoundSettings = {
  enabled: boolean;
  /** Громкость 0–100. */
  volume: number;
  /** auto — тембр под текущий стиль банки. */
  pack: SoundPackChoice;
  groups: SoundGroupMap;
  /** Громкость каждой группы отдельно, 0–100 (100 — как общая громкость). */
  groupVolume: Record<SoundGroup, number>;
  /** Ручная привязка сигналов к событиям: «на чай поставить монетку» и т.п. */
  bindings: SoundBindings;
  /** Сколько «зала» в сигналах, 0–100 (0 — сухой звук для наушников). */
  reverb: number;
  /** Стерео-панорама; выключено — моно, чтобы в OBS не разъезжалось. */
  stereo: boolean;
  /** Приглушать сигналы, пока гриб говорит: голос всегда разборчив. */
  duckVoice: boolean;
  /** Насколько приглушать, 0–100. */
  duckLevel: number;
};

export const DEFAULT_SOUND: SoundSettings = {
  enabled: true,
  volume: 55,
  pack: "auto",
  groups: { care: true, chat: true, donations: true, growth: true, health: true },
  groupVolume: { care: 100, chat: 100, donations: 100, growth: 100, health: 100 },
  bindings: {},
  reverb: 35,
  stereo: true,
  duckVoice: true,
  duckLevel: 45,
};

const CUE_IDS = new Set<string>(SOUND_CUES.map((c) => c.id));

/**
 * Какой сигнал реально прозвучит для события `cue`:
 * своя привязка → «off» превращается в null (тишина) → иначе родной сигнал.
 */
export function resolveCue(settings: SoundSettings, cue: SoundCueId): SoundCueId | null {
  const binding = settings.bindings?.[cue];
  if (binding === "off") return null;
  if (binding && CUE_IDS.has(binding)) return binding;
  return cue;
}

/** Сколько событий переозвучено вручную (для бейджа «своя раскладка»). */
export function customBindingCount(settings: SoundSettings): number {
  return Object.values(settings.bindings ?? {}).filter((v) => Boolean(v)).length;
}

/** Список для выпадающего списка: родной звук, все сигналы и «без звука». */
export function bindingOptions(): Array<{ value: SoundBinding | ""; label: string }> {
  return [
    { value: "", label: "Родной звук" },
    { value: "off", label: "Без звука" },
    ...SOUND_CUES.map((c) => ({ value: c.id as SoundBinding, label: `${c.emoji} ${c.label}` })),
  ];
}

/** Готовые пресеты для студии: применяются целиком, но не трогают привязки без нужды. */
/**
 * «Быстрый выбор» вверху студии звука: четыре понятных сценария эфира.
 * В отличие от SOUND_PRESETS (тонкая настройка конкретных привязок) эти
 * пресеты целиком задают громкость, зал и набор звучащих групп — стримеру
 * достаточно одного клика.
 */
export const SOUND_QUICK_PRESETS: Array<{
  id: string;
  label: string;
  emoji: string;
  hint: string;
  patch: Partial<SoundSettings>;
}> = [
  {
    id: "quiet",
    label: "Тихий эфир",
    emoji: "🤫",
    hint: "Тихо и аккуратно: 35% громкости, лёгкий зал, звучат только донаты и рост",
    patch: {
      enabled: true,
      volume: 35,
      reverb: 15,
      stereo: true,
      duckVoice: true,
      duckLevel: 55,
      bindings: {},
      groups: { care: false, chat: false, donations: true, growth: true, health: true },
      groupVolume: { care: 60, chat: 50, donations: 100, growth: 85, health: 80 },
    },
  },
  {
    id: "standard",
    label: "Стандарт",
    emoji: "🎙️",
    hint: "Сбалансированно для большинства стримов: 55% громкости, зал 35%, все группы включены",
    patch: {
      enabled: true,
      volume: DEFAULT_SOUND.volume,
      pack: DEFAULT_SOUND.pack,
      reverb: DEFAULT_SOUND.reverb,
      stereo: DEFAULT_SOUND.stereo,
      duckVoice: DEFAULT_SOUND.duckVoice,
      duckLevel: DEFAULT_SOUND.duckLevel,
      bindings: {},
      groups: { ...DEFAULT_SOUND.groups },
      groupVolume: { ...DEFAULT_SOUND.groupVolume },
    },
  },
  {
    id: "party",
    label: "Праздничный эфир",
    emoji: "🎉",
    hint: "Громко и с залом: 70% громкости, зал 55%, все сигналы и группы на полную",
    patch: {
      enabled: true,
      volume: 70,
      reverb: 55,
      stereo: true,
      duckVoice: true,
      duckLevel: 40,
      bindings: {},
      groups: { care: true, chat: true, donations: true, growth: true, health: true },
      groupVolume: { care: 100, chat: 100, donations: 100, growth: 100, health: 100 },
    },
  },
  {
    id: "donations-only",
    label: "Только донаты",
    emoji: "💰",
    hint: "Ничего лишнего: звучат только донаты и баллы канала, уход и рост — молча",
    patch: {
      enabled: true,
      volume: 55,
      reverb: 35,
      stereo: true,
      duckVoice: true,
      duckLevel: 50,
      bindings: {},
      groups: { care: false, chat: false, donations: true, growth: false, health: false },
      groupVolume: { care: 100, chat: 100, donations: 100, growth: 100, health: 100 },
    },
  },
];

export const SOUND_PRESETS: Array<{ id: string; label: string; hint: string; patch: Partial<SoundSettings> }> = [
  {
    id: "native",
    label: "Всё родное",
    hint: "Сбросить свои привязки и вернуть авторские сигналы",
    patch: {
      bindings: {},
      groups: { care: true, chat: true, donations: true, growth: true, health: true },
      groupVolume: { care: 100, chat: 100, donations: 100, growth: 100, health: 100 },
    },
  },
  {
    id: "money",
    label: "Только деньги",
    hint: "Донаты и баллы звучат, уход и чат — тихо",
    patch: { bindings: {}, groups: { care: false, chat: false, donations: true, growth: true, health: true } },
  },
  {
    id: "calm",
    label: "Спокойный эфир",
    hint: "Крупные донаты и рост — громко, мелочь и уход — без звука",
    patch: {
      groups: { care: true, chat: false, donations: true, growth: true, health: true },
      bindings: { coin: "off", donate: "off", tea: "off", sugar: "off", wash: "off", play: "off", talk: "off" },
    },
  },
  {
    id: "cinema",
    label: "Кинозал",
    hint: "Много зала и стерео: красиво в наушниках, аккуратно в эфире",
    patch: { reverb: 65, stereo: true, duckVoice: true, duckLevel: 55 },
  },
  {
    id: "podcast",
    label: "Подкаст",
    hint: "Сухой моно-звук и тихие сигналы — не мешают голосу",
    patch: {
      reverb: 10,
      stereo: false,
      volume: 45,
      duckVoice: true,
      duckLevel: 70,
      groupVolume: { care: 70, chat: 45, donations: 100, growth: 85, health: 70 },
    },
  },
];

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

  const groupVolume: Record<SoundGroup, number> = { ...DEFAULT_SOUND.groupVolume };
  const groupVolumeRaw = (raw.groupVolume && typeof raw.groupVolume === "object" ? raw.groupVolume : {}) as Record<string, unknown>;
  for (const key of Object.keys(SOUND_GROUPS) as SoundGroup[]) {
    const n = Number(groupVolumeRaw[key]);
    if (Number.isFinite(n)) groupVolume[key] = Math.min(100, Math.max(0, Math.round(n)));
  }

  const bindings: SoundBindings = {};
  const bindingsRaw = (raw.bindings && typeof raw.bindings === "object" ? raw.bindings : {}) as Record<string, unknown>;
  for (const [slot, value] of Object.entries(bindingsRaw)) {
    if (!CUE_IDS.has(slot) || typeof value !== "string") continue;
    if (value === "off" || CUE_IDS.has(value)) bindings[slot as SoundCueId] = value as SoundBinding;
  }

  // Флаги приходят и из формы, и из ссылки OBS, и из чужого клиента:
  // понимаем булево, 0/1 и слова «да/нет/вкл/выкл/моно».
  const TRUE_WORDS = new Set(["1", "on", "true", "yes", "да", "вкл", "включён", "включен"]);
  const FALSE_WORDS = new Set(["0", "off", "false", "no", "нет", "выкл", "моно", "mute"]);
  const flag = (value: unknown, fallback: boolean): boolean => {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    if (typeof value === "string") {
      const key = value.trim().toLowerCase();
      if (TRUE_WORDS.has(key)) return true;
      if (FALSE_WORDS.has(key)) return false;
    }
    return fallback;
  };

  const percent = (value: unknown, fallback: number): number => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
  };

  const reverb = percent(raw.reverb, DEFAULT_SOUND.reverb);
  const duckLevel = percent(raw.duckLevel, DEFAULT_SOUND.duckLevel);
  const stereo = flag(raw.stereo, DEFAULT_SOUND.stereo);
  const duckVoice = flag(raw.duckVoice, DEFAULT_SOUND.duckVoice);

  return { enabled, volume, pack, groups, groupVolume, bindings, reverb, stereo, duckVoice, duckLevel };
}

/** Тембр для конкретной сцены: auto → стиль графики гриба. */
export function resolvePack(choice: SoundPackChoice, art?: string | null): SoundPackId {
  if (choice !== "auto") return choice;
  const style = (art ?? "").toLowerCase();
  if (style in SOUND_PACKS) return style as SoundPackId;
  return "real";
}

/** Громкость сигнала: общая × громкость группы (0–100 → 0–1). */
/** Короткое описание настроек для шапки и подсказок. */
export function soundSummary(settings: SoundSettings): string {
  const pack = settings.pack === "auto" ? "по стилю банки" : SOUND_PACKS[settings.pack].label;
  const parts = [`${settings.volume}%`, pack];
  if (settings.reverb > 0) parts.push(`зал ${settings.reverb}%`);
  if (!settings.stereo) parts.push("моно");
  if (settings.duckVoice && settings.duckLevel > 0) parts.push("голос важнее");
  return parts.join(" · ");
}

export function cueVolume(settings: SoundSettings, cue: SoundCueId): number {
  const def = SOUND_CUES.find((c) => c.id === cue);
  const groupGain = def ? (settings.groupVolume?.[def.group] ?? 100) / 100 : 1;
  return Math.max(0, Math.min(1, (settings.volume / 100) * groupGain));
}

/** Играть ли сигнал при текущих настройках (и включена ли группа события). */
export function shouldPlayCue(settings: SoundSettings, cue: SoundCueId): boolean {
  if (!settings.enabled || settings.volume <= 0) return false;
  const def = SOUND_CUES.find((c) => c.id === cue);
  if (!def) return false;
  return settings.groups[def.group] !== false;
}

/**
 * Финальное решение: слот события → привязка → группа. Возвращает сигнал,
 * который нужно синтезировать, или null, если событие должно молчать.
 */
export function cueToPlay(settings: SoundSettings, slot: SoundCueId): SoundCueId | null {
  if (!shouldPlayCue(settings, slot)) return null;
  const resolved = resolveCue(settings, slot);
  if (!resolved) return null;
  // Привязка может указывать на событие из выключенной группы — это осознанный
  // выбор пользователя, поэтому проверяем только слот.
  return resolved;
}
