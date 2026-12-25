// ===========================================================================
// game.ts — isomorphic domain core for the Kombucha stream simulator.
// Pure types + rules shared by server routes, server pages and client islands.
// ===========================================================================

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

// ---------------------------------------------------------------------------
// DTOs (plain serializable shapes sent over the API / into client components)
// ---------------------------------------------------------------------------
export type MushroomDTO = {
  id: string;
  ownerId: string | null;
  name: string;
  teaType: string;
  liquidColor: string;
  volumeMl: number;
  sugarGrams: number;
  ageDays: number;
  health: number;
  growth: number;
  happiness: number;
  fermentation: number;
  stage: string;
  mutation: number;
  isActive: boolean;
  isPublic: boolean;
  tagline: string;
  jarShape: string;
  scobyTone: string;
  eyeStyle: string;
  accessory: string;
  pattern: string;
  fizz: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EffectDTO = {
  id: string;
  code: string;
  label: string;
  description: string;
  icon: string;
  source: string;
  minAmount: number;
  cooldownSeconds: number;
  sortOrder: number;
  deltas: Record<string, number>;
  special: string | null;
  enabled: boolean;
};

export type EventDTO = {
  id: string;
  mushroomId: string;
  userId: string | null;
  effectId: string | null;
  source: string;
  actorName: string;
  effectCode: string;
  effectLabel: string;
  message: string | null;
  amount: number | null;
  currency: string;
  deltas: Record<string, number>;
  reaction: string | null;
  createdAt: string;
};

export type SettingsDTO = {
  twitchChannel: string;
  twitchBotEnabled: boolean;
  twitchRelayEnabled: boolean;
  daCurrency: string;
  mutateThreshold: number;
  superFeedThreshold: number;
  hasSecret: boolean;
  setupStep: number;
  setupDone: boolean;
  setupOverlayDone: boolean;
};

export type BundleDTO = {
  mushroom: MushroomDTO;
  events: EventDTO[];
  effects: EffectDTO[];
  settings: SettingsDTO;
};

// ---------------------------------------------------------------------------
// Tea varieties & visuals
// ---------------------------------------------------------------------------
export type TeaMeta = { label: string; liquid: string; liquidDark: string; note: string };

export const TEA_TYPES: Record<string, TeaMeta> = {
  black: { label: "Чёрный чай", liquid: "#c07a2c", liquidDark: "#7a4315", note: "Классический терпкий SCOBY" },
  green: { label: "Зелёный чай", liquid: "#b09d3e", liquidDark: "#6f6420", note: "Лёгкий и свежий" },
  hibiscus: { label: "Каркаде", liquid: "#cf3f63", liquidDark: "#7e1d38", note: "Рубиновый и дерзкий" },
  oolong: { label: "Улун", liquid: "#cf9a45", liquidDark: "#8a5e1e", note: "Медово-цветочный" },
  herbal: { label: "Травяной сбор", liquid: "#8f9e57", liquidDark: "#55612c", note: "Луговой и спокойный" },
};

export const TEA_OPTIONS = Object.entries(TEA_TYPES).map(([value, meta]) => ({ value, label: meta.label }));

// Palette used by the "mythic mutation" donation effect.
export const MUTATION_PALETTE = ["#c07a2c", "#d6532f", "#cf3f86", "#8a4fd6", "#2f93d6", "#3fc978", "#e3c53b"];

export const STAGES = [
  { id: "baby", label: "Малыш", min: 0, emoji: "🫧" },
  { id: "young", label: "Юный гриб", min: 20, emoji: "🌱" },
  { id: "mature", label: "Зрелый SCOBY", min: 45, emoji: "🍄" },
  { id: "elder", label: "Старожил банки", min: 70, emoji: "🎩" },
  { id: "mythic", label: "Мифический гриб", min: 90, emoji: "👑" },
] as const;

export function stageForGrowth(growth: number): string {
  let stage: string = STAGES[0].id;
  for (const s of STAGES) if (growth >= s.min) stage = s.id;
  return stage;
}

export function stageMeta(id: string): (typeof STAGES)[number] {
  return STAGES.find((s) => s.id === id) ?? STAGES[1];
}

// ---------------------------------------------------------------------------
// Look & feel — the full SCOBY editor renders these options. Stored per
// mushroom and passed into <MushroomTank />, so the same character looks
// identical in the studio, the simulator, the collection and the OBS overlay.
// ---------------------------------------------------------------------------
export type MushroomLook = {
  tagline: string;
  jarShape: string;
  scobyTone: string;
  eyeStyle: string;
  accessory: string;
  pattern: string;
  fizz: number;
};

export const SCOBY_TONES: Record<string, { label: string; light: string; mid: string; dark: string; edge: string }> = {
  cream: { label: "Кремовый", light: "#F7E9C8", mid: "#ECD7AC", dark: "#D3B583", edge: "#B8945F" },
  peach: { label: "Персиковый", light: "#FFE6D2", mid: "#F7C8A8", dark: "#E0A17C", edge: "#BA7755" },
  rose: { label: "Розовый", light: "#FFE1E9", mid: "#F5BCCD", dark: "#DB90A9", edge: "#BA6B86" },
  mint: { label: "Мятный", light: "#E0F6E3", mid: "#BCE5C5", dark: "#8FC79D", edge: "#669B72" },
  lilac: { label: "Лиловый", light: "#EBE0FF", mid: "#D2BFF5", dark: "#B298E2", edge: "#8C71C1" },
  honey: { label: "Медовый", light: "#FFF0C6", mid: "#F7DC95", dark: "#E2BD63", edge: "#BA933D" },
};

export const JAR_SHAPES: Record<
  string,
  { label: string; hint: string; x: number; y: number; w: number; h: number; rx: number; path?: string }
> = {
  classic: { label: "Классическая банка", hint: "Та самая трёхлитровая", x: 58, y: 78, w: 204, h: 286, rx: 38 },
  tall: { label: "Высокая", hint: "Узкая и строгая", x: 78, y: 62, w: 164, h: 312, rx: 30 },
  round: { label: "Круглая", hint: "Пузатая склянка", x: 62, y: 92, w: 196, h: 262, rx: 92 },
  flask: {
    label: "Колба", hint: "Лабораторная посуда",
    x: 92, y: 60, w: 136, h: 314, rx: 24,
    path: "M124 58 H196 V118 L248 330 Q252 366 214 366 H106 Q68 366 72 330 L124 118 Z",
  },
  pot: { label: "Горшок", hint: "Широкий и уютный", x: 42, y: 110, w: 236, h: 244, rx: 26 },
};

export const EYE_STYLES: Record<string, { label: string; hint: string }> = {
  dot: { label: "Точки", hint: "Классический добрый взгляд" },
  sparkle: { label: "Искорки", hint: "Восторг и пузырьки" },
  heart: { label: "Сердечки", hint: "Гриб влюблён в чат" },
  sleepy: { label: "Сонные", hint: "Спокойное брожение" },
  star: { label: "Звёзды", hint: "Мифическая харизма" },
};

export const ACCESSORIES: Record<string, { label: string; hint: string }> = {
  none: { label: "Без аксессуара", hint: "Чистый SCOBY" },
  glasses: { label: "Очки", hint: "Интеллигент банки" },
  bow: { label: "Бантик", hint: "Нарядный гриб" },
  hat: { label: "Шляпа", hint: "Джентльмен" },
  flower: { label: "Цветок", hint: "Романтик" },
  cap: { label: "Кепка", hint: "Свой в доску" },
};

export const PATTERNS: Record<string, { label: string; hint: string }> = {
  plain: { label: "Гладкий", hint: "Без узора" },
  spots: { label: "Пятнышки", hint: "Пузырьковые крапинки" },
  stripes: { label: "Полоски", hint: "Слои роста" },
  rings: { label: "Кольца", hint: "Годовые кольца SCOBY" },
  stars: { label: "Звёзды", hint: "Грибная магия" },
};

export const LOOK_PRESETS: Array<{ id: string; label: string; hint: string; look: MushroomLook }> = [
  {
    id: "classic",
    label: "Бабуля",
    hint: "Тёплая классика с очками",
    look: { tagline: "Бабушка всех SCOBY", jarShape: "classic", scobyTone: "cream", eyeStyle: "dot", accessory: "glasses", pattern: "rings", fizz: 5 },
  },
  {
    id: "neon",
    label: "Неон",
    hint: "Лиловая колба и искорки",
    look: { tagline: "Брожу ярче всех", jarShape: "flask", scobyTone: "lilac", eyeStyle: "sparkle", accessory: "none", pattern: "stars", fizz: 9 },
  },
  {
    id: "royal",
    label: "Королевский",
    hint: "Медовый трон и бантик",
    look: { tagline: "Его Величество SCOBY", jarShape: "round", scobyTone: "honey", eyeStyle: "star", accessory: "bow", pattern: "stripes", fizz: 6 },
  },
  {
    id: "zen",
    label: "Дзен",
    hint: "Мятный горшок и сонный взгляд",
    look: { tagline: "Тише, я брожу", jarShape: "pot", scobyTone: "mint", eyeStyle: "sleepy", accessory: "flower", pattern: "plain", fizz: 3 },
  },
  {
    id: "retro",
    label: "Ретро-кепка",
    hint: "Высокая банка, кепка и пятна",
    look: { tagline: "Чай со вкусом 90-х", jarShape: "tall", scobyTone: "peach", eyeStyle: "dot", accessory: "cap", pattern: "spots", fizz: 7 },
  },
];

export const DEFAULT_LOOK: MushroomLook = {
  tagline: "",
  jarShape: "classic",
  scobyTone: "cream",
  eyeStyle: "dot",
  accessory: "none",
  pattern: "plain",
  fizz: 5,
};

export function normalizeLook(input?: Partial<MushroomLook> | null): MushroomLook {
  const raw = input ?? {};
  return {
    tagline: typeof raw.tagline === "string" ? raw.tagline.slice(0, 80) : "",
    jarShape: JAR_SHAPES[raw.jarShape ?? ""] ? (raw.jarShape as string) : "classic",
    scobyTone: SCOBY_TONES[raw.scobyTone ?? ""] ? (raw.scobyTone as string) : "cream",
    eyeStyle: EYE_STYLES[raw.eyeStyle ?? ""] ? (raw.eyeStyle as string) : "dot",
    accessory: ACCESSORIES[raw.accessory ?? ""] ? (raw.accessory as string) : "none",
    pattern: PATTERNS[raw.pattern ?? ""] ? (raw.pattern as string) : "plain",
    fizz: clamp(Math.round(Number(raw.fizz ?? 5) || 5), 1, 10),
  };
}

/** Extract the visual look from a mushroom row/DTO. */
export function lookOf(m: Partial<MushroomLook> | null | undefined): MushroomLook {
  return normalizeLook(m ?? undefined);
}

// ---------------------------------------------------------------------------
// Effect catalog (seeded into the effects table; used as fallback too)
// ---------------------------------------------------------------------------
export type EffectDef = {
  code: string;
  label: string;
  description: string;
  icon: string;
  source: "free" | "donation";
  minAmount: number;
  cooldownSeconds: number;
  sortOrder: number;
  deltas: Record<string, number>;
  special?: string | null;
};

export const DEFAULT_EFFECTS: EffectDef[] = [
  {
    code: "feed_tea",
    label: "Подлить чая",
    description: "Свежая заварка: бодрит гриб и разбавляет брожение.",
    icon: "CupSoda",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 3,
    sortOrder: 10,
    deltas: { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5, volumeMl: 25 },
  },
  {
    code: "add_sugar",
    label: "Добавить сахар",
    description: "Любимое лакомство SCOBY — быстрый скачок брожения.",
    icon: "Candy",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 4,
    sortOrder: 20,
    deltas: { sugarGrams: 14, fermentation: 5, happiness: 2, health: -1 },
  },
  {
    code: "pet",
    label: "Погладить гриб",
    description: "Тактильная поддержка. Гриб довольно жмурится.",
    icon: "HandHeart",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 2,
    sortOrder: 30,
    deltas: { happiness: 9, health: 1 },
  },
  {
    code: "talk",
    label: "Поговорить с грибом",
    description: "Доброе слово и гриб растёт чуть быстрее.",
    icon: "MessagesSquare",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 4,
    sortOrder: 40,
    deltas: { happiness: 6, growth: 1 },
  },
  {
    code: "sing",
    label: "Спеть грибу",
    description: "Уникальный звуковой резонанс чайного гриба.",
    icon: "Music",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 6,
    sortOrder: 50,
    deltas: { happiness: 12, growth: 1, health: 1 },
  },
  {
    code: "shake",
    label: "Потрясти банку",
    description: "Риск! Взбалтывает дрожжи и характер гриба.",
    icon: "Vibrate",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 8,
    sortOrder: 60,
    deltas: { happiness: 3, fermentation: 8, health: -2 },
  },
  {
    code: "donation_boost",
    label: "Донат-поддержка",
    description: "Донат от 1 ₽: гриб чувствует любовь зрителя.",
    icon: "HeartHandshake",
    source: "donation",
    minAmount: 1,
    cooldownSeconds: 0,
    sortOrder: 110,
    deltas: { happiness: 7, fermentation: 5, health: 2, sugarGrams: 8 },
  },
  {
    code: "big_feed",
    label: "Большая подача",
    description: "Донат от 100 ₽: щедрая порция сахара и чая.",
    icon: "Gift",
    source: "donation",
    minAmount: 100,
    cooldownSeconds: 0,
    sortOrder: 120,
    deltas: { sugarGrams: 22, health: 6, happiness: 9, fermentation: 9, growth: 2, volumeMl: 60 },
  },
  {
    code: "super_feed",
    label: "Царская подача",
    description: "Донат от 300 ₽: пир для всей колонии.",
    icon: "Crown",
    source: "donation",
    minAmount: 300,
    cooldownSeconds: 0,
    sortOrder: 130,
    deltas: { sugarGrams: 45, health: 11, happiness: 14, fermentation: 16, growth: 5, volumeMl: 120 },
  },
  {
    code: "mythic_mutate",
    label: "Мифическая мутация",
    description: "Донат от 1000 ₽: SCOBY мутирует в новую окраску и стадию.",
    icon: "Sparkles",
    source: "donation",
    minAmount: 1000,
    cooldownSeconds: 0,
    sortOrder: 140,
    deltas: { health: 16, happiness: 22, fermentation: 22, growth: 14, sugarGrams: 60 },
    special: "mutate",
  },
];

export const FREE_ACTION_CODES = DEFAULT_EFFECTS.filter((e) => e.source === "free").map((e) => e.code);

export function effectForAmount(amount: number, thresholds?: { mutate: number; superFeed: number }): string {
  const mutate = thresholds?.mutate ?? 1000;
  const superFeed = thresholds?.superFeed ?? 300;
  if (amount >= mutate) return "mythic_mutate";
  if (amount >= superFeed) return "super_feed";
  if (amount >= 100) return "big_feed";
  return "donation_boost";
}

// ---------------------------------------------------------------------------
// Chat command parsing (Twitch-style !commands, with Russian aliases)
// ---------------------------------------------------------------------------
export type ParsedCommand =
  | { kind: "effect"; code: string }
  | { kind: "rename"; name: string }
  | { kind: "help" }
  | { kind: "chat" };

const EFFECT_ALIASES: Array<{ code: string; aliases: string[] }> = [
  { code: "feed_tea", aliases: ["!чай", "!tea", "!чайок", "!заварка", "чай", "чайок"] },
  { code: "add_sugar", aliases: ["!сахар", "!sugar", "!сахарок", "сахар"] },
  { code: "pet", aliases: ["!гладить", "!pet", "!погладить", "!обнять", "гладить"] },
  { code: "talk", aliases: ["!разговор", "!talk", "!поговорить", "!привет", "привет"] },
  { code: "sing", aliases: ["!петь", "!sing", "!песня", "спой"] },
  { code: "shake", aliases: ["!трясти", "!shake", "!встряска", "тряси"] },
];

export const COMMAND_HINTS = ["!чай", "!сахар", "!гладить", "!поговорить", "!спой", "!трясти", "!имя"];

export const HELP_TEXT =
  "Команды гриба: !чай — подлить чая, !сахар — добавить сахар, !гладить — погладить, !поговорить — поболтать, !спой — спеть, !трясти — потрясти банку, !имя <новое имя> — переименовать. Донат через DonationAlerts усиливает эффект!";

export function parseChat(rawMessage: string | null | undefined): ParsedCommand {
  if (!rawMessage) return { kind: "chat" };
  const raw = rawMessage.trim();
  const text = raw.toLowerCase().replace(/ё/g, "е");
  if (!text) return { kind: "chat" };

  // Capture the new name from the ORIGINAL text so casing is preserved.
  const renameMatch = raw.match(/^!(?:имя|name|rename)\s+(.{1,40})$/i);
  if (renameMatch) return { kind: "rename", name: renameMatch[1].trim() };
  const bareRename = raw.match(/^(?:назови\s+его|переименуй|имя)\s+(.{1,40})$/i);
  if (bareRename) return { kind: "rename", name: bareRename[1].trim() };

  if (/^!(?:help|команды|помощь|commands)$/.test(text)) return { kind: "help" };

  for (const entry of EFFECT_ALIASES) {
    for (const alias of entry.aliases) {
      if (text === alias || text.startsWith(`${alias} `)) return { kind: "effect", code: entry.code };
    }
  }
  return { kind: "chat" };
}

export function parseRenameAnywhere(rawMessage: string | null | undefined): string | null {
  if (!rawMessage) return null;
  const m = rawMessage.match(/!(?:имя|name|rename)\s+([^\n!]{1,40})/i);
  return m ? m[1].trim() : null;
}

// ---------------------------------------------------------------------------
// Simulation: passive fermentation tick + applying effect deltas
// ---------------------------------------------------------------------------
export type VitalsTarget = {
  health: number;
  growth: number;
  happiness: number;
  fermentation: number;
  sugarGrams: number;
  volumeMl: number;
  stage: string;
  mutation: number;
  liquidColor: string;
};

/** Advance the autonomous culture by dtSeconds of real time. Mutates target. */
export function applyTick(m: VitalsTarget, dtSeconds: number): void {
  const dt = clamp(dtSeconds, 0, 6 * 3600);
  if (dt <= 0.5) return;

  if (m.sugarGrams > 1) {
    m.fermentation = clamp(m.fermentation + 0.1 * dt, 0, 100);
    m.sugarGrams = clamp(m.sugarGrams - 0.055 * dt, 0, 500);
  } else {
    m.fermentation = clamp(m.fermentation - 0.015 * dt, 0, 100);
  }

  if (m.health > 40 && m.fermentation > 18 && m.fermentation < 96) {
    m.growth = clamp(m.growth + 0.011 * dt, 0, 100);
  }

  // Mood slowly drifts toward a content 64.
  m.happiness = clamp(m.happiness + (64 - m.happiness) * Math.min(1, 0.008 * dt), 0, 100);

  if (m.fermentation >= 100) {
    m.health = clamp(m.health - 0.045 * dt, 0, 100); // over-fermented
  } else if (m.sugarGrams <= 0) {
    m.health = clamp(m.health - 0.028 * dt, 0, 100); // starved
  } else {
    m.health = clamp(m.health + 0.006 * dt, 0, 100);
  }

  m.health = Math.round(m.health);
  m.growth = Math.round(m.growth * 10) / 10;
  m.happiness = Math.round(m.happiness);
  m.fermentation = Math.round(m.fermentation);
  m.sugarGrams = Math.round(m.sugarGrams);
  m.stage = stageForGrowth(m.growth);
}

/** Apply an effect's delta map to the mushroom. Mutates target. */
export function applyDeltas(m: VitalsTarget, deltas: Record<string, number> | null | undefined): void {
  if (!deltas) return;
  for (const [key, raw] of Object.entries(deltas)) {
    const d = Number(raw) || 0;
    switch (key) {
      case "health":
        m.health = clamp(Math.round(m.health + d), 0, 100);
        break;
      case "happiness":
        m.happiness = clamp(Math.round(m.happiness + d), 0, 100);
        break;
      case "fermentation":
        m.fermentation = clamp(Math.round(m.fermentation + d), 0, 100);
        break;
      case "growth":
        m.growth = clamp(Math.round((m.growth + d) * 10) / 10, 0, 100);
        break;
      case "sugarGrams":
        m.sugarGrams = clamp(Math.round(m.sugarGrams + d), 0, 500);
        break;
      case "volumeMl":
        m.volumeMl = clamp(Math.round(m.volumeMl + d), 100, 5000);
        break;
      default:
        break;
    }
  }
  m.stage = stageForGrowth(m.growth);
}

export function mutateAppearance(m: VitalsTarget): void {
  m.mutation += 1;
  m.liquidColor = MUTATION_PALETTE[m.mutation % MUTATION_PALETTE.length];
  m.stage = stageForGrowth(Math.max(m.growth, 90));
}

// ---------------------------------------------------------------------------
// In-character reaction lines
// ---------------------------------------------------------------------------
const REACTIONS: Record<string, string[]> = {
  feed_tea: [
    "Буль-буль… свежий чаёк! Чувствую прилив сил.",
    "Аромат заварки… мои грибные нейроны ликуют.",
    "Ещё чая? Для меня? Ты лучший(ая)!",
  ],
  add_sugar: [
    "Са-а-ахар! Мои дрожжи устраивают праздник.",
    "Сладенькое! Брожу с удвоенной энергией.",
    "Хрум! Спасибо, теперь я ещё чуть живее.",
  ],
  pet: [
    "Ммм… моя студенистая макушка обожает поглаживания.",
    "Я аж забурчал от удовольствия. Буль!",
    "Так приятно… еще разок?",
  ],
  talk: [
    "Говоришь со мной? Я всё понимаю, просто я — гриб.",
    "Мои колонии шепчутся, что ты отличный человек.",
    "Привет-привет! Я тут брожу помаленьку.",
  ],
  sing: [
    "Буль-буль-буль! Это мой оперный этюд пузырьков.",
    "Резонанс! Кажется, мой SCOBY вибрирует в такт.",
    "Твой голос греет мой чай лучше солнца.",
  ],
  shake: [
    "ЭЙ! Мои споры не готовы к таким американским горкам!",
    "Буль-КРАК! Кажется, я перемешался с восторгом.",
    "Ещё раз тряхни — и я выдам новый вкус!",
  ],
  donation_boost: [
    "Донат?! Для меня?! Я пускаю счастливые пузыри!",
    "Спасибо! Каждый рубль уходит в рост моей грибной души.",
  ],
  big_feed: [
    "Ого, щедрая подача! Целая грибная пирушка!",
    "Я такой богатый гриб! Сахар, чай — всё моё!",
  ],
  super_feed: [
    "ЦАРСКИЙ ПИР! Мои колонии салютуют пузырьками!",
    "Это… это лучший день в моей баночной жизни!",
  ],
  mythic_mutate: [
    "МУ-ТА-ЦИ-Я!!! Моя форма меняется, я ощущаю ВЕЧНОСТЬ!",
    "Новый цвет, новое я! Легенда о Чайном Грибе становится реальностью!",
  ],
  rename: ["Мне дали новое имя… Оно мне идёт! Теперь я — {name}."],
  help: [HELP_TEXT],
  chat: ["Буль! (гриб довольно пузырится в ответ)"],
};

export function reactionFor(code: string, ctx?: { name?: string }): string {
  const pool = REACTIONS[code] ?? REACTIONS.chat;
  const line = pool[Math.floor(Math.random() * pool.length)];
  return ctx?.name ? line.replace("{name}", ctx.name) : line;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
const ruNumber = new Intl.NumberFormat("ru-RU");

export function formatNumber(v: number): string {
  return ruNumber.format(Math.round(v));
}

export function formatAmount(v: number, currency = "RUB"): string {
  const symbol = currency === "RUB" ? "₽" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency;
  return `${ruNumber.format(v)} ${symbol}`;
}

export function timeAgo(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  const diff = Math.max(0, Date.now() - d.getTime());
  const sec = Math.floor(diff / 1000);
  if (sec < 8) return "только что";
  if (sec < 60) return `${sec} сек назад`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} дн назад`;
}

export function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return "Г";
  const parts = clean.split(/[\s_]+/);
  return (parts[0]?.[0] ?? "Г").toUpperCase();
}
