import type { SoundSettings } from "./sound";
import type { SpeechSettings } from "./speech";

// ===========================================================================
// game.ts — isomorphic domain core for the Kombucha stream simulator.
// Pure types + rules shared by server routes, server pages and client islands.
// ===========================================================================

import { JAR_CAPACITY_ML, JAR_DYING_ML, JAR_DRY_ML, JAR_MIN_ML, jarLossPerHour, jarStateOf, spoilFactorFor, type JarState } from "./jar";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

// ---------------------------------------------------------------------------
// Mood & neglect — the mushroom gets sour when nobody looks after it.
// ---------------------------------------------------------------------------
export type Mood = "happy" | "calm" | "sad" | "toxic";

export const TOXIC_AT = 60;

export const MOOD_META: Record<Mood, { label: string; emoji: string; hint: string; tone: string }> = {
  happy: { label: "Довольный", emoji: "💚", hint: "Гриб сыт, счастлив и пузырится от восторга.", tone: "#3f9e57" },
  calm: { label: "Спокойный", emoji: "🫧", hint: "Бродит размеренно, ждёт внимания зрителей.", tone: "#b07a3a" },
  sad: { label: "Грустный", emoji: "😔", hint: "Гриб заброшен: мало чая, сахара и поглаживаний.", tone: "#8a6fa8" },
  toxic: { label: "Токсичный", emoji: "🤢", hint: "Закваска прокисла: гриб ругается и плесневеет. Нужны «Промыть гриб» в пульте и забота.", tone: "#6f8f3a" },
};

export function moodOf(m: { toxicity?: number | null; happiness?: number | null; health?: number | null }): Mood {
  const toxicity = Number(m.toxicity ?? 0);
  const happiness = Number(m.happiness ?? 50);
  const health = Number(m.health ?? 50);
  if (toxicity >= TOXIC_AT) return "toxic";
  if (happiness >= 70 && health >= 55 && toxicity < 30) return "happy";
  if (happiness < 35 || health < 35) return "sad";
  return "calm";
}

// ---------------------------------------------------------------------------
// Память питомца (чистая часть: тон общения по накопленным поступкам).
// ---------------------------------------------------------------------------
export type MemoryTone = "friend" | "grudge" | "wary" | "neutral";

export function memoryTone(m: { kindness: number; harm: number } | null | undefined): MemoryTone {
  if (!m) return "neutral";
  const { kindness, harm } = m;
  if (harm >= 2 && harm >= kindness) return "grudge";
  if (kindness >= 3 && kindness > harm * 2) return "friend";
  if (harm > 0 && harm >= kindness - 1) return "wary";
  return "neutral";
}

/** Hours since the last real act of care (commands, pettings, donations). */
export function neglectHours(lastCareAt: string | Date | null | undefined, now = Date.now()): number {
  if (!lastCareAt) return 999;
  const ts = new Date(lastCareAt).getTime();
  if (!Number.isFinite(ts)) return 999;
  return Math.max(0, (now - ts) / 3_600_000);
}

// ---------------------------------------------------------------------------
// Болезни питомца — выводятся из его же показателей, а не из таймера.
// ---------------------------------------------------------------------------
export type AilmentId = "mold" | "sour" | "dry";

export type Ailment = {
  id: AilmentId;
  label: string;
  emoji: string;
  hint: string;
  severity: 1 | 2 | 3;
};

export const AILMENT_META: Record<AilmentId, { label: string; emoji: string; hint: string; cure: string }> = {
  mold: {
    label: "Плесень",
    emoji: "🦠",
    hint: "Грязь плюс токсичность — на SCOBY завёлся пушок.",
    cure: "Промыть и полечить кнопками в пульте, затем поддерживать чистоту.",
  },
  sour: {
    label: "Перекис",
    emoji: "🧪",
    hint: "Брожение зашкалило: закваска стала уксусной.",
    cure: "Подлить чая (!чай) и полечить (!лечить), чтобы сбить брожение.",
  },
  dry: {
    label: "Пересыхает",
    emoji: "🏜️",
    hint: "Чай испаряется, а долива нет — грибу негде жить.",
    cure: "Долить чая: объём должен вернуться выше 900 мл (банка — 3 л).",
  },
};

/** Все болезни сейчас: пусто — питомец здоров. */
export function ailmentsOf(m: {
  toxicity?: number | null;
  cleanliness?: number | null;
  fermentation?: number | null;
  volumeMl?: number | null;
}): Ailment[] {
  const out: Ailment[] = [];
  const toxicity = Number(m.toxicity ?? 0);
  const cleanliness = Number(m.cleanliness ?? 80);
  const fermentation = Number(m.fermentation ?? 0);
  const volume = Number(m.volumeMl ?? 1200);

  if (volume < JAR_DRY_ML) {
    out.push({
      id: "dry",
      ...AILMENT_META.dry,
      severity: volume < JAR_DYING_ML ? 3 : 2,
    });
  }
  // Перелив: культура в переполненной банке протухает в разы быстрее,
  // поэтому «портится» она уже на среднем брожении.
  const overflowing = volume >= JAR_CAPACITY_ML;
  if (fermentation >= (overflowing ? 70 : 92)) {
    out.push({
      id: "sour",
      ...AILMENT_META.sour,
      severity: fermentation >= 99 || overflowing ? 3 : 2,
    });
  }
  if (toxicity >= (overflowing ? TOXIC_AT - 15 : TOXIC_AT) && cleanliness < 55) {
    out.push({
      id: "mold",
      ...AILMENT_META.mold,
      severity: toxicity >= 85 ? 3 : 2,
    });
  }
  return out;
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
  toxicity: number;
  mood: Mood;
  neglected: boolean;
  stage: string;
  // Тамагочи: чистота банки, бодрость, сон, возраст, вылупление.
  cleanliness: number;
  energy: number;
  sleeping: boolean;
  hatchedAt: string | null;
  hatchAt: string | null;
  hatchProgress: number;
  ageHours: number;
  lifePhase: LifePhase;
  satiety: number;
  ailments: Ailment[];
  mutation: number;
  /** Гриб засох насмерть: не растёт, пока его не отпоят. */
  dead: boolean;
  diedAt: string | null;
  /** Состояние банки: объём, зона, скорость порчи (см. lib/jar.ts). */
  jar: JarState;
  isActive: boolean;
  isPublic: boolean;
  tagline: string;
  jarShape: string;
  scobyTone: string;
  eyeStyle: string;
  accessory: string;
  pattern: string;
  /** Коллекция 1.16.0: шляпка на крышке, наряд на стекле, стекло и реплика. */
  hat: string;
  clothes: string;
  jarSkin: string;
  replica: string;
  fizz: number;
  /** Стиль отрисовки банки: real | toon | pixel | neon | watercolor. */
  art: string;
  neonAccent: string;
  neonScan: boolean;
  pixelPalette: string;
  /** История роста: точки {t, g} для графика. */
  growthLog: GrowthPoint[];
  lastCareAt: string;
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
  globalCooldownSeconds: number;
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
  /** Личное приветствие зрителю («С возвращением, Аня!»), если память включена. */
  greeting: string | null;
  createdAt: string;
};

export type SettingsDTO = {
  twitchChannel: string;
  chatRateLimit: number;
  donationGoalAmount: number;
  donationGoalTitle: string;
  donationGoalStartedAt: string;
  channelRewardsEnabled: boolean;
  daCurrency: string;
  mutateThreshold: number;
  superFeedThreshold: number;
  hasSecret: boolean;
  /** Синтез речи и ИИ-реплики (см. lib/speech.ts и lib/ai.ts). */
  speech: SpeechSettings;
  setupStep: number;
  setupDone: boolean;
  setupOverlayDone: boolean;
  /** Звук: набор, громкость и включённые группы событий. */
  sound: SoundSettings;
};

export type DonationGoalDTO = {
  title: string;
  target: number;
  raised: number;
  donations: number;
  percent: number;
  startedAt: string;
};

export type TopDonorDTO = { name: string; total: number; count: number; currency: string };

export type DonationStatsDTO = { goal: DonationGoalDTO; topDonors: TopDonorDTO[] };

// ---------------------------------------------------------------------------
// Stream goals — эфирные цели, которые видно и в пульте, и в оверлее.
// ---------------------------------------------------------------------------
export type GoalMetric = "donations_sum" | "donations_count" | "commands" | "effects" | "mutations" | "actors";

export const GOAL_METRICS: Record<GoalMetric, { label: string; unit: string; hint: string }> = {
  donations_sum: { label: "Сумма донатов", unit: "₽", hint: "Сколько денег зрители задонатили с начала цели." },
  donations_count: { label: "Количество донатов", unit: "шт", hint: "Сколько донатов пришло с начала цели." },
  commands: { label: "Награды за баллы", unit: "шт", hint: "Награды канала, выкупленные зрителями за баллы." },
  effects: { label: "Эффекты и действия", unit: "шт", hint: "Любые влияния: кнопки пульта, награды за баллы, донаты." },
  mutations: { label: "Мутации гриба", unit: "шт", hint: "Сколько раз гриб мутировал." },
  actors: { label: "Уникальные зрители", unit: "чел", hint: "Сколько разных зрителей повлияли на гриб." },
};

export type GoalDTO = {
  id: string;
  title: string;
  metric: GoalMetric;
  target: number;
  rewardText: string;
  status: "active" | "done" | "archived";
  startedAt: string;
  completedAt: string | null;
  value: number;
  percent: number;
};

export const GOAL_PRESETS: Array<{ title: string; metric: GoalMetric; target: number; rewardText: string }> = [
  { title: "Собрать 5000 ₽ на новый SCOBY", metric: "donations_sum", target: 5000, rewardText: "Стример пьёт комбучу на камеру" },
  { title: "30 наград за баллы", metric: "commands", target: 30, rewardText: "Гриб получает двойную порцию чая" },
  { title: "5 мутаций за эфир", metric: "mutations", target: 5, rewardText: "Новый узор на банке" },
  { title: "10 активных зрителей", metric: "actors", target: 10, rewardText: "Чат придумывает грибу имя" },
];

export type BundleDTO = {
  mushroom: MushroomDTO;
  events: EventDTO[];
  effects: EffectDTO[];
  settings: SettingsDTO;
  stats: DonationStatsDTO;
  goals: GoalDTO[];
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
  { id: "spore", label: "Спора", min: -2, emoji: "🥚", hint: "Ещё не вылупился: грейте заботой." },
  { id: "hatchling", label: "Новорождённый", min: 0, emoji: "🐣", hint: "Только что вылупился из споры." },
  { id: "baby", label: "Малыш", min: 6, emoji: "🫧", hint: "Мягкий, пузырится, всему рад." },
  { id: "young", label: "Юный гриб", min: 20, emoji: "🌱", hint: "Активно растёт, любит внимание." },
  { id: "mature", label: "Зрелый SCOBY", min: 45, emoji: "🍄", hint: "Толстый, уверенный хозяин банки." },
  { id: "elder", label: "Старожил банки", min: 70, emoji: "🎩", hint: "Много видел, немного ворчит." },
  { id: "mythic", label: "Мифический гриб", min: 90, emoji: "👑", hint: "Легенда стрима — с короной." },
] as const;

export function stageForGrowth(growth: number, hatched = true): string {
  if (!hatched) return "spore";
  let stage: string = "hatchling";
  for (const s of STAGES) if (s.min >= 0 && growth >= s.min) stage = s.id;
  return stage;
}

export function stageMeta(id: string): (typeof STAGES)[number] {
  return STAGES.find((s) => s.id === id) ?? STAGES[3];
}

// ---------------------------------------------------------------------------
// Тамагочи-слой: возраст, вылупление, сытость, чистка, сон и старение.
// ---------------------------------------------------------------------------
/** Сколько минут спора зреет «сама», без заботы (забота ускоряет). */
export const HATCH_MINUTES = 20;

export function ageHours(createdAt: string | Date | null | undefined, now = Date.now()): number {
  if (!createdAt) return 0;
  const ts = new Date(createdAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, (now - ts) / 3_600_000);
}

export function ageDays(createdAt: string | Date | null | undefined, now = Date.now()): number {
  return ageHours(createdAt, now) / 24;
}

/** Фаза жизни по возрасту — влияет на скорость роста и внешний вид. */
export type LifePhase = "детство" | "юность" | "зрелость" | "старость" | "легенда";

export function lifePhaseOf(days: number): LifePhase {
  if (days < 0.25) return "детство";
  if (days < 1) return "юность";
  if (days < 4) return "зрелость";
  if (days < 14) return "старость";
  return "легенда";
}

/** Чем старше гриб, тем медленнее он растёт — но и опытнее. */
export function agingFactor(days: number): number {
  return clamp(1.15 - days / 30, 0.35, 1.15);
}

// ---------------------------------------------------------------------------
// Скорость роста.
//
// Гриб растёт сам, пока в банке есть чай, сахар и порядок: без заботы он
// топчется на месте. Полный путь «вылупился → мифический» при идеальном уходе
// (не спит, чисто, сытая закваска) занимает примерно двое суток реального
// времени; с донатами и заботой — быстрее. Это и есть «настоящий» рост:
// проценты капают непрерывно, а не прыгают от кнопки к кнопке.
// ---------------------------------------------------------------------------

/** Базовый прирост (в процентах роста) за секунду при идеальных условиях. */
export const GROWTH_PER_SECOND = 0.0006;

/** Сколько процентов роста капает за час при идеальном уходе. */
export const GROWTH_PER_HOUR = Math.round(GROWTH_PER_SECOND * 3600 * 100) / 100;

/** Множитель возраста: молодой растёт быстрее, старик почти встал. */
export function growthPace(ageDays: number): number {
  return agingFactor(ageDays);
}

/** Идеальные сутки до полного созревания — для подсказок в интерфейсе. */
export const GROWTH_IDEAL_DAYS = Math.round((100 / (GROWTH_PER_SECOND * 86400 * 1.05)) * 10) / 10;

/**
 * Вне эфира гриб растёт медленнее: «эфир» — это активность в банке (команды
 * чата, донаты, эффекты) за последние LIVE_WINDOW_MINUTES минут.
 */
export const OFFLINE_GROWTH_FACTOR = 0.35;
export const LIVE_WINDOW_MINUTES = 10;

/** Идёт ли эфир: была ли активность за последние LIVE_WINDOW_MINUTES минут. */
export function isLiveNow(lastActivityAt: string | Date | null | undefined, now = Date.now()): boolean {
  if (!lastActivityAt) return false;
  const ts = new Date(lastActivityAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return now - ts <= LIVE_WINDOW_MINUTES * 60_000;
}

/** Точка истории роста: время (мс) и процент. */
export type GrowthPoint = { t: number; g: number };

export function parseGrowthLog(raw: unknown): GrowthPoint[] {
  if (Array.isArray(raw)) return raw.filter((p): p is GrowthPoint => Boolean(p) && Number.isFinite((p as GrowthPoint).t) && Number.isFinite((p as GrowthPoint).g));
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parseGrowthLog(parsed) : [];
  } catch {
    return [];
  }
}

/**
 * Добавляет точку в историю роста, если с прошлой прошло не меньше everyMs.
 * Хранится компактно (до max точек), чтобы не раздувать строку в базе.
 */
export function withGrowthPoint(
  raw: unknown,
  growth: number,
  now = Date.now(),
  everyMs = 15 * 60_000,
  max = 240,
): GrowthPoint[] {
  const log = parseGrowthLog(raw);
  const last = log[log.length - 1];
  const g = Math.round(growth * 10) / 10;
  if (last && now - last.t < everyMs) {
    // обновляем последнюю точку, чтобы график не «телепался» назад
    const next = [...log];
    next[next.length - 1] = { ...last, g: Math.max(last.g, g) };
    return next;
  }
  const next = [...log, { t: now, g }];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** Прирост роста за последние N часов по истории. */
export function growthDelta(log: GrowthPoint[], hours: number, now = Date.now()): number {
  if (log.length === 0) return 0;
  const since = now - hours * 3_600_000;
  const past = [...log].reverse().find((p) => p.t <= since);
  const current = log[log.length - 1];
  const from = past ? past.g : log[0].g;
  return Math.round((current.g - from) * 10) / 10;
}

/** Один день недельной сводки: сколько процентов гриб прибавил за сутки. */
export type GrowthDay = {
  /** Локальная дата в виде 2026-12-25. */
  date: string;
  /** Короткая подпись дня: «пн», «вт», … */
  weekday: string;
  /** Прирост за день, %. */
  delta: number;
  /** Уровень роста на конец дня, %. */
  level: number;
  /** Журнал покрывает день не полностью (первый день истории или сегодняшний). */
  partial: boolean;
  /** Сегодняшний день — ещё идёт. */
  today: boolean;
};

const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

function localDayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function localDateKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Значение роста на момент ts: последняя точка не позже ts. */
function levelAt(log: GrowthPoint[], ts: number): number | null {
  let value: number | null = null;
  for (const p of log) {
    if (p.t <= ts) value = p.g;
    else break;
  }
  return value;
}

/**
 * Недельная сводка по журналу роста: прирост за каждый локальный день.
 * Честно помечает неполные дни — первый день журнала и сегодняшний.
 */
export function growthDaily(log: GrowthPoint[], days = 7, now = Date.now()): GrowthDay[] {
  if (log.length === 0) return [];
  const todayStart = localDayStart(now);
  const out: GrowthDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dayStart = todayStart - i * 86_400_000;
    const dayEnd = i === 0 ? now : dayStart + 86_400_000;
    const startLevel = levelAt(log, dayStart);
    // Конец суток — состояние на 23:59:59.999: точка ровно в полночь уже
    // принадлежит следующему дню и не должна раздувать прирост.
    const endLevel = i === 0 ? log[log.length - 1].g : (levelAt(log, dayEnd - 1) ?? log[log.length - 1].g);
    const from = startLevel ?? log[0].g;
    const partial = startLevel === null || i === 0;
    out.push({
      date: localDateKey(dayStart),
      weekday: WEEKDAYS_SHORT[new Date(dayStart).getDay()],
      delta: Math.max(0, Math.round((endLevel - from) * 10) / 10),
      level: Math.round(endLevel * 10) / 10,
      partial,
      today: i === 0,
    });
  }
  return out;
}

/** Итоги недели: лучший день, средний прирост, число дней без роста. */
export function growthWeekSummary(days: GrowthDay[]): {
  best: GrowthDay | null;
  average: number;
  idleDays: number;
  total: number;
  fullDays: number;
} {
  const full = days.filter((d) => !d.today);
  const fullDays = full.length;
  const total = Math.round(days.reduce((sum, d) => sum + d.delta, 0) * 10) / 10;
  const best = days.reduce<GrowthDay | null>((acc, d) => (!acc || d.delta > acc.delta ? d : acc), null);
  const fullTotal = full.reduce((sum, d) => sum + d.delta, 0);
  const average = fullDays > 0 ? Math.round((fullTotal / fullDays) * 10) / 10 : 0;
  const idleDays = full.filter((d) => d.delta <= 0).length;
  return { best: best && best.delta > 0 ? best : null, average, idleDays, total, fullDays };
}

/** Следующая ступень роста и сколько часов до неё при идеальном уходе. */
export function nextStage(growth: number): { id: string; label: string; min: number; left: number } | null {
  const g = clamp(Number(growth) || 0, 0, 100);
  const next = STAGES.find((s) => s.min >= 0 && s.min > g);
  if (!next) return null;
  return { id: next.id, label: next.label, min: next.min, left: Math.max(0, next.min - g) };
}

/**
 * Через сколько реальных часов гриб дойдёт до следующей стадии при идеальном
 * уходе. Возвращает null, если расти уже некуда.
 */
export function hoursToNextStage(growth: number, ageDays = 0): number | null {
  const next = nextStage(growth);
  if (!next) return null;
  const pace = GROWTH_PER_SECOND * growthPace(ageDays) * 1.4; // сон «в плюс»
  if (pace <= 0) return null;
  return Math.round((next.left / pace / 3600) * 10) / 10;
}

/** Сытость: сколько сахара в банке (100% = 150 г и больше). */
export function satietyOf(sugarGrams: number): number {
  return clamp(Math.round((Number(sugarGrams) / 150) * 100), 0, 100);
}

export type PetVitals = {
  stage: string;
  stageLabel: string;
  emoji: string;
  ageDays: number;
  ageLabel: string;
  phase: LifePhase;
  hatched: boolean;
  hatchProgress: number;
  satiety: number;
  cleanliness: number;
  energy: number;
  happiness: number;
  health: number;
  sleeping: boolean;
  mood: Mood;
  ailments: Ailment[];
};

/** Всё, что нужно панели питомца и оверлею. */
export function petVitalsOf(m: {
  stage?: string | null;
  growth?: number | null;
  sugarGrams?: number | null;
  cleanliness?: number | null;
  energy?: number | null;
  happiness?: number | null;
  health?: number | null;
  toxicity?: number | null;
  sleeping?: boolean | null;
  createdAt?: string | Date | null;
  hatchedAt?: string | Date | null;
  hatchAt?: string | Date | null;
  /** Явно заданный возраст в днях (сид, студия) — берём максимум с реальным. */
  ageDays?: number | null;
}): PetVitals {
  const created = m.createdAt ? new Date(m.createdAt) : new Date();
  const days = Math.max(Number(m.ageDays ?? 0), ageDays(created));
  const hatched = Boolean(m.hatchedAt) || !m.hatchAt;
  const stage = hatched ? stageForGrowth(Number(m.growth ?? 0), true) : "spore";
  const meta = stageMeta(stage);
  const hatchTotal = HATCH_MINUTES * 60_000;
  const left = m.hatchAt ? new Date(m.hatchAt).getTime() - Date.now() : 0;
  const hatchProgress = hatched
    ? 1
    : clamp(1 - left / hatchTotal, 0.02, 0.99);
  const ageLabel =
    days >= 1
      ? `${Math.floor(days)} дн ${Math.round((days % 1) * 24)} ч`
      : `${Math.max(1, Math.round(days * 24))} ч`;
  return {
    stage,
    stageLabel: meta.label,
    emoji: meta.emoji,
    ageDays: Math.round(days * 100) / 100,
    ageLabel,
    phase: lifePhaseOf(days),
    hatched,
    hatchProgress,
    satiety: satietyOf(Number(m.sugarGrams ?? 0)),
    cleanliness: clamp(Math.round(Number(m.cleanliness ?? 80)), 0, 100),
    energy: clamp(Math.round(Number(m.energy ?? 80)), 0, 100),
    happiness: clamp(Math.round(Number(m.happiness ?? 50)), 0, 100),
    health: clamp(Math.round(Number(m.health ?? 50)), 0, 100),
    sleeping: Boolean(m.sleeping),
    mood: moodOf(m),
    ailments: ailmentsOf(m),
  };
}

// ---------------------------------------------------------------------------
// Look & feel — the full SCOBY editor renders these options. Stored per
// mushroom and passed into <MushroomTank />, so the same character looks
// identical in the studio, the simulator, the collection and the OBS overlay.
// ---------------------------------------------------------------------------
export type MushroomLook = {
  tagline: string;
  /** Графика сцены: real | toon | pixel | neon | watercolor. */
  art: string;
  jarShape: string;
  scobyTone: string;
  eyeStyle: string;
  accessory: string;
  pattern: string;
  /** Коллекция 1.16.0: шляпка на крышке, наряд на стекле, стекло и реплика. */
  hat: string;
  clothes: string;
  jarSkin: string;
  replica: string;
  fizz: number;
  /** Акцент неонового стиля: cyan | magenta | lime | gold | blood. */
  neonAccent: string;
  /** Сканлайн внутри стекла — только для неона. */
  neonScan: boolean;
  /** Палитра пиксельного стиля: modern | gameboy | nes | c64. */
  pixelPalette: string;
};

export const ART_STYLES: Record<string, { label: string; hint: string; icon: string }> = {
  real: { label: "Реалистичный", hint: "Стекло, свет, блики и живые пузырьки — как в настоящей банке", icon: "◍" },
  toon: { label: "Мультяшный", hint: "Прежний рисованный вид с толстым контуром", icon: "✎" },
  pixel: { label: "Пиксельный", hint: "8-бит: сетка 4×4, дизеринг и пошаговые анимации", icon: "▦" },
  neon: { label: "Неоновый", hint: "Тёмный корпус, светящиеся трубки и сканлайн — для тёмных сцен", icon: "✧" },
  watercolor: { label: "Акварельный", hint: "Бумага, размытые пятна чая, тушь и мягкие затёки", icon: "❀" },
};

/** Акценты неона: пара «трубки» + «вывеска». */
export const NEON_ACCENTS: Record<string, { label: string; hint: string; tube: string; sign: string; warm: string }> = {
  cyan: { label: "Циан", hint: "Классический киберпанк: циан и маджента", tube: "#3ef2ff", sign: "#ff54d8", warm: "#a8ff60" },
  magenta: { label: "Маджента", hint: "Розовый неон и фиолетовые трубки", tube: "#ff54d8", sign: "#a06bff", warm: "#ffd166" },
  lime: { label: "Лайм", hint: "Кислотный зелёный и бирюза", tube: "#a8ff60", sign: "#3ef2ff", warm: "#ffe066" },
  gold: { label: "Золото", hint: "Тёплый янтарный неон, лаунж-бар", tube: "#ffcf6b", sign: "#ff8a3d", warm: "#a8ff60" },
  blood: { label: "Кровь", hint: "Красный неон для хоррор-сцен", tube: "#ff4d4d", sign: "#ff2f6d", warm: "#ffd166" },
};

/** Палитры пиксельного стиля. */
export const PIXEL_PALETTES: Record<string, { label: string; hint: string; ink: string; paper: string; tea: string; glass: string; accent: string }> = {
  modern: { label: "Современная", hint: "Тёплый чай, голубое стекло", ink: "#2b1c12", paper: "#f6ead3", tea: "#b8742c", glass: "#cbe7f5", accent: "#7cb342" },
  gameboy: { label: "Game Boy", hint: "Четыре оттенка зелёного", ink: "#0f380f", paper: "#9bbc0f", tea: "#8bac0f", glass: "#e0f8d0", accent: "#306230" },
  nes: { label: "NES", hint: "Яркая 8-битная палитра", ink: "#000000", paper: "#fcfcfc", tea: "#d82800", glass: "#a4e4fc", accent: "#00a800" },
  c64: { label: "C64", hint: "Синий и фиолетовый, как на Commodore", ink: "#1b1b4b", paper: "#8b8bd6", tea: "#6c5eb5", glass: "#b0b0e8", accent: "#7cbb5c" },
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

export const LOOK_PRESETS: Array<{
  id: string;
  label: string;
  hint: string;
  /** Пресет-«образ» переключает и стиль графики, а не только форму и тон. */
  switchArt?: boolean;
  look: Partial<MushroomLook>;
}> = [
  {
    id: "classic",
    label: "Бабуля",
    hint: "Тёплая классика с очками (реалистичная)",
    look: { art: "real", tagline: "Бабушка всех SCOBY", jarShape: "classic", scobyTone: "cream", eyeStyle: "dot", accessory: "glasses", pattern: "rings", fizz: 5 },
  },
  {
    id: "sparkles",
    label: "Искры",
    hint: "Лиловая колба и искорки (реалистичная)",
    look: { art: "real", tagline: "Брожу ярче всех", jarShape: "flask", scobyTone: "lilac", eyeStyle: "sparkle", accessory: "none", pattern: "stars", fizz: 9 },
  },
  {
    id: "royal",
    label: "Королевский",
    hint: "Медовый трон и бантик (реалистичный)",
    look: { art: "real", tagline: "Его Величество SCOBY", jarShape: "round", scobyTone: "honey", eyeStyle: "star", accessory: "bow", pattern: "stripes", fizz: 6 },
  },
  {
    id: "zen",
    label: "Дзен",
    hint: "Мятный горшок и сонный взгляд (реалистичный)",
    look: { art: "real", tagline: "Тише, я брожу", jarShape: "pot", scobyTone: "mint", eyeStyle: "sleepy", accessory: "flower", pattern: "plain", fizz: 3 },
  },
  {
    id: "retro",
    label: "Ретро-кепка",
    hint: "Мультяшный стиль: высокая банка, кепка и пятна",
    switchArt: true,
    look: { art: "toon", tagline: "Чай со вкусом 90-х", jarShape: "tall", scobyTone: "peach", eyeStyle: "dot", accessory: "cap", pattern: "spots", fizz: 7 },
  },
  {
    id: "arcade",
    label: "Аркада",
    hint: "Пиксельный стиль: 8-бит, звёзды и кепка",
    switchArt: true,
    look: { art: "pixel", tagline: "Играю в 8 бит", jarShape: "tall", scobyTone: "mint", eyeStyle: "star", accessory: "cap", pattern: "stars", fizz: 9 },
  },
  {
    id: "cyber",
    label: "Киберпанк",
    hint: "Неоновый стиль: колба, очки и сканлайн",
    switchArt: true,
    look: { art: "neon", tagline: "Брожу в неоне", jarShape: "flask", scobyTone: "lilac", eyeStyle: "sparkle", accessory: "glasses", pattern: "rings", fizz: 8 },
  },
  {
    id: "sketch",
    label: "Этюд",
    hint: "Акварельный стиль: бумага, тушь и пятна чая",
    switchArt: true,
    look: { art: "watercolor", tagline: "Нарисован с натуры", jarShape: "round", scobyTone: "honey", eyeStyle: "dot", accessory: "flower", pattern: "spots", fizz: 4 },
  },
];

export const DEFAULT_LOOK: MushroomLook = {
  tagline: "",
  art: "real",
  neonAccent: "cyan",
  neonScan: true,
  pixelPalette: "modern",
  jarShape: "classic",
  scobyTone: "cream",
  eyeStyle: "dot",
  accessory: "none",
  pattern: "plain",
  hat: "hat-none",
  clothes: "clothes-none",
  jarSkin: "jar-none",
  replica: "replica-classic",
  fizz: 5,
};

/** Набор допустимых id из каталога коллекции (проверка при сохранении). */
const COSMETIC_IDS = {
  hat: new Set(["hat-none", "hat-beanie", "hat-cap", "hat-straw", "hat-flower", "hat-party", "hat-wizard", "hat-headphones", "hat-crown", "hat-santa", "hat-antenna", "hat-halo"]),
  clothes: new Set(["clothes-none", "clothes-cozy", "clothes-apron", "clothes-scarf", "clothes-tuxedo", "clothes-garland", "clothes-cape", "clothes-lab"]),
  jarSkin: new Set(["jar-none", "jar-frost", "jar-amber", "jar-cobalt", "jar-etched", "jar-glow", "jar-retro", "jar-cosmic"]),
  replica: new Set(["replica-classic", "replica-tea", "replica-star", "replica-philosophy", "replica-thanks", "replica-sleepy", "replica-drama", "replica-king", "replica-poet", "replica-menu", "replica-myth", "replica-space"]),
} as const;

export function normalizeLook(input?: Partial<MushroomLook> | null): MushroomLook {
  const raw = input ?? {};
  return {
    tagline: typeof raw.tagline === "string" ? raw.tagline.slice(0, 80) : "",
    art: ART_STYLES[raw.art ?? ""] ? (raw.art as string) : "real",
    jarShape: JAR_SHAPES[raw.jarShape ?? ""] ? (raw.jarShape as string) : "classic",
    scobyTone: SCOBY_TONES[raw.scobyTone ?? ""] ? (raw.scobyTone as string) : "cream",
    eyeStyle: EYE_STYLES[raw.eyeStyle ?? ""] ? (raw.eyeStyle as string) : "dot",
    accessory: ACCESSORIES[raw.accessory ?? ""] ? (raw.accessory as string) : "none",
    pattern: PATTERNS[raw.pattern ?? ""] ? (raw.pattern as string) : "plain",
    hat: COSMETIC_IDS.hat.has(raw.hat ?? "") ? (raw.hat as string) : "hat-none",
    clothes: COSMETIC_IDS.clothes.has(raw.clothes ?? "") ? (raw.clothes as string) : "clothes-none",
    jarSkin: COSMETIC_IDS.jarSkin.has(raw.jarSkin ?? "") ? (raw.jarSkin as string) : "jar-none",
    replica: COSMETIC_IDS.replica.has(raw.replica ?? "") ? (raw.replica as string) : "replica-classic",
    fizz: clamp(Math.round(Number(raw.fizz ?? 5) || 5), 1, 10),
    neonAccent: NEON_ACCENTS[raw.neonAccent ?? ""] ? (raw.neonAccent as string) : "cyan",
    neonScan: raw.neonScan === undefined ? true : Boolean(raw.neonScan),
    pixelPalette: PIXEL_PALETTES[raw.pixelPalette ?? ""] ? (raw.pixelPalette as string) : "modern",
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
  globalCooldownSeconds?: number;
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
    deltas: { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5, volumeMl: 300 },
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
    code: "play",
    label: "Поиграть с грибом",
    description: "Пузырьковая возня: настроение вверх, бодрость немного вниз.",
    icon: "Gamepad2",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 8,
    sortOrder: 35,
    deltas: { happiness: 8, energy: -7, growth: 1 },
  },
  {
    code: "sleep",
    label: "Уложить спать",
    description: "Гриб засыпает: растёт быстрее, но чай испаряется медленнее.",
    icon: "MoonStar",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 20,
    sortOrder: 36,
    deltas: { energy: 6, happiness: 3 },
    special: "sleep",
  },
  {
    code: "wake",
    label: "Разбудить",
    description: "Подъём! Гриб потягивается и просит чая.",
    icon: "Sunrise",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 20,
    sortOrder: 37,
    deltas: { energy: 3, happiness: -1 },
    special: "wake",
  },
  {
    code: "wash",
    label: "Промыть гриб",
    description: "Свежая вода смывает налёт и токсичную закваску — самый быстрый способ успокоить прокисший SCOBY.",
    icon: "Droplets",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 45,
    sortOrder: 35,
    deltas: { toxicity: -26, health: 4, happiness: 3, fermentation: -6, cleanliness: 40 },
  },
  {
    code: "heal",
    label: "Полечить гриб",
    description: "Лечебная закваска: снимает токсичность, чистит банку и поднимает здоровье.",
    icon: "Stethoscope",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 60,
    globalCooldownSeconds: 20,
    sortOrder: 38,
    deltas: { health: 7, toxicity: -20, cleanliness: 22, happiness: -2 },
    special: "heal",
  },
  {
    code: "soothe",
    label: "Помириться с грибом",
    description: "Извинения и добрые слова: снижают токсичность и возвращают настроение.",
    icon: "Sprout",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 30,
    sortOrder: 36,
    deltas: { toxicity: -14, happiness: 10, health: 1 },
  },
  {
    code: "drain",
    label: "Слить лишнее",
    description: "Убрать чай из переполненной банки: объём падает, стекло чище, культура перестаёт киснуть.",
    icon: "Droplets",
    source: "free",
    minAmount: 0,
    cooldownSeconds: 5,
    sortOrder: 105,
    deltas: { volumeMl: -900, cleanliness: 6, health: 2, fermentation: -4 },
  },
  {
    code: "overfill",
    label: "Через край",
    description: "Донат от 150 ₽: зритель выливает в банку сразу два литра. Лишнее потечёт по стеклу, а культура начнёт протухать в 5 раз быстрее.",
    icon: "Waves",
    source: "donation",
    minAmount: 150,
    cooldownSeconds: 0,
    sortOrder: 125,
    deltas: { volumeMl: 2000, cleanliness: -6, happiness: 6, fermentation: 8 },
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
    code: "toxin",
    label: "Подкислить гриб (пранк)",
    description: "Оплаченный пранк: гриб киснет, злится и начинает язвить. Смывается кнопкой «Промыть гриб» в пульте или донатом-реанимацией.",
    icon: "Skull",
    source: "donation",
    minAmount: 50,
    cooldownSeconds: 0,
    sortOrder: 115,
    deltas: { toxicity: 20, happiness: -6, fermentation: 6 },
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
    deltas: { sugarGrams: 22, health: 6, happiness: 9, fermentation: 9, growth: 2, volumeMl: 700 },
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
    deltas: { sugarGrams: 45, health: 11, happiness: 14, fermentation: 16, growth: 5, volumeMl: 1200 },
  },
  {
    code: "feast_combo",
    label: "Пир-комбо",
    description: "Донат от 500 ₽: гриб получает большую подачу и сразу три случайных бесплатных эффекта.",
    icon: "PartyPopper",
    source: "donation",
    minAmount: 500,
    cooldownSeconds: 0,
    sortOrder: 135,
    deltas: { sugarGrams: 50, health: 10, happiness: 16, fermentation: 14, growth: 6, volumeMl: 1500, toxicity: -6 },
    special: "combo",
  },
  {
    code: "restore",
    label: "Реанимация SCOBY",
    description: "Донат от 700 ₽: полная чистка — токсичность обнуляется, здоровье и настроение восстанавливаются.",
    icon: "HeartPulse",
    source: "donation",
    minAmount: 700,
    cooldownSeconds: 0,
    sortOrder: 136,
    deltas: { toxicity: -100, health: 22, happiness: 20, growth: 4, fermentation: -10 },
    special: "cleanse",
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

export function effectForAmount(
  amount: number,
  thresholds?: { mutate: number; superFeed: number },
  opts?: { toxic?: boolean },
): string {
  const mutate = thresholds?.mutate ?? 1000;
  const superFeed = thresholds?.superFeed ?? 300;
  if (amount >= mutate) return "mythic_mutate";
  if (opts?.toxic && amount >= 700) return "restore";
  if (amount >= 500) return "feast_combo";
  if (amount >= superFeed) return "super_feed";
  if (amount >= 100) return "big_feed";
  return "donation_boost";
}

// ---------------------------------------------------------------------------
// Управление грибом: только донаты и баллы канала.
// Команд чата больше нет — зритель влияет деньгами (DonationAlerts, биты) или
// наградой за баллы канала, а стример — кнопками пульта.
// ---------------------------------------------------------------------------
/** Codes that count as "care" — they refresh lastCareAt and calm toxicity. */
export const CARE_CODES = [
  "feed_tea",
  "add_sugar",
  "pet",
  "talk",
  "sing",
  "wash",
  "soothe",
  "play",
  "sleep",
  "heal",
  "donation_boost",
  "big_feed",
  "super_feed",
  "feast_combo",
  "restore",
  "drain",
];

export const DONATION_SOURCES = ["donation_alerts", "twitch_pubsub"] as const;
export const PAID_SOURCES = ["donation_alerts", "twitch_pubsub", "channel_points"] as const;

/** Источник влияния, который считается платным (донат или награда за баллы). */
export function isPaidSource(source: string | null | undefined): boolean {
  return source === "donation_alerts" || source === "twitch_pubsub" || source === "channel_points";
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
  toxicity?: number;
  lastCareAt?: string | Date | null;
  // Тамагочи-слой (у старых записей может отсутствовать).
  cleanliness?: number;
  energy?: number;
  sleeping?: boolean;
  createdAt?: string | Date | null;
  hatchAt?: string | Date | null;
  hatchedAt?: string | Date | null;
  /** Когда гриб засох насмерть (null — жив). */
  diedAt?: string | Date | null;
};

/** Гриб засох: здоровье на нуле. Пока его не отпоят — не растёт. */
export function isDead(m: { health?: number | null; diedAt?: string | Date | null }): boolean {
  return Boolean(m.diedAt) || Number(m.health ?? 100) <= 0;
}

/** True, пока гриб ещё сидит в споре. */
export function isSpore(m: { hatchAt?: string | Date | null; hatchedAt?: string | Date | null }): boolean {
  return Boolean(m.hatchAt) && !m.hatchedAt;
}

/**
 * Advance the autonomous pet by dtSeconds of real time. Mutates target.
 * Besides fermentation it ages the pet: the jar evaporates, dust settles, the
 * SCOBY gets tired, sleeps, and its growth slows down with age.
 */
export function applyTick(m: VitalsTarget, dtSeconds: number, opts?: { live?: boolean }): void {
  const dt = clamp(dtSeconds, 0, 6 * 3600);
  if (dt <= 0.5) return;

  const hours = dt / 3600;
  const sleeping = Boolean(m.sleeping);
  const metabolism = sleeping ? 0.6 : 1;
  const age = ageDays(m.createdAt ?? null);
  const factor = agingFactor(age);
  const spore = isSpore(m);
  // Вне эфира рост идёт медленнее — но не останавливается совсем.
  const liveFactor = opts?.live === false ? OFFLINE_GROWTH_FACTOR : 1;

  let cleanliness = clamp(Number(m.cleanliness ?? 80), 0, 100);
  let energy = clamp(Number(m.energy ?? 80), 0, 100);

  // --- Fermentation & sugar — slower while asleep --------------------------
  // Перелив и сушь ускоряют порчу: в переполненной банке культура «протухает»
  // в 5 раз быстрее, в подсыхающей — в 1.6.
  const spoil = spoilFactorFor(m.volumeMl);
  if (m.sugarGrams > 1) {
    m.fermentation = clamp(m.fermentation + 0.01 * metabolism * dt * (spoil > 1 ? spoil : 1), 0, 100);
    m.sugarGrams = clamp(m.sugarGrams - 0.006 * metabolism * dt, 0, 500);
  } else {
    m.fermentation = clamp(m.fermentation - 0.015 * dt, 0, 100);
  }

  // --- The jar evaporates: tea level drops, visually too -------------------
  // Переполненная банка теряет объём быстрее (лишнее стекает по стеклу),
  // сухая — медленнее: последние капли испаряются неохотно.
  const lossPerHour = jarLossPerHour(m.volumeMl, { sleeping });
  m.volumeMl = clamp(m.volumeMl - (lossPerHour * hours), JAR_MIN_ML, JAR_CAPACITY_ML);

  // --- Dust & film settle on the glass ------------------------------------
  cleanliness = clamp(cleanliness - (sleeping ? 0.5 : 1.8) * hours, 0, 100);

  // --- Energy: awake drains, sleep refills --------------------------------
  energy = clamp(energy + (sleeping ? 22 : -9) * hours, 0, 100);
  if (sleeping && energy >= 98) m.sleeping = false;
  if (!sleeping && energy <= 4) m.sleeping = true;

  // --- Growth: comfort, sleep and age all matter --------------------------
  const comfort = (cleanliness >= 40 ? 1 : 0.6) * (energy >= 25 ? 1 : 0.7);
  if (m.health > 40 && m.fermentation > 18 && m.fermentation < 96 && !spore) {
    m.growth = clamp(m.growth + GROWTH_PER_SECOND * factor * (sleeping ? 1.4 : 1) * comfort * liveFactor * dt, 0, 100);
  } else if (m.health > 40 && m.fermentation > 10 && m.fermentation < 96 && spore) {
    // Спора зреет медленно и сама — забота ускоряет вылупление.
    m.growth = clamp(m.growth + 0.002 * dt, 0, 100);
  }

  // --- Neglect → toxicity, dirt and exhaustion also sour the culture ------
  const neglected = neglectHours(m.lastCareAt ?? null);
  let toxicity = clamp(Number(m.toxicity ?? 0), 0, 100);
  const starving = m.sugarGrams <= 0 || m.fermentation >= 100;

  if (neglected > 3) toxicity += Math.min(0.9, ((neglected - 3) / 24) * 0.9) * hours * (spoil > 1 ? spoil : 1);
  if (starving) toxicity += 0.5 * hours;
  if (cleanliness < 30) toxicity += ((30 - cleanliness) / 30) * 0.5 * hours;
  if (m.health > 55 && m.happiness > 60 && m.sugarGrams > 5 && m.fermentation < 90 && cleanliness > 55) {
    toxicity -= 0.4 * hours;
  }
  toxicity = clamp(toxicity, 0, 100);

  // Mood drifts toward content 64 — or toward grumpy when sour, dirty, tired.
  const moodTarget = toxicity >= TOXIC_AT ? 28 : cleanliness < 35 ? 44 : energy < 25 ? 48 : 64;
  m.happiness = clamp(m.happiness + (moodTarget - m.happiness) * Math.min(1, 0.008 * dt), 0, 100);

  // Сушь: без воды гриб сохнет и в конце концов погибает.
  if (m.volumeMl < JAR_DRY_ML) {
    const severity = m.volumeMl < JAR_DYING_ML ? 2.4 : 1;
    m.health = clamp(m.health - 0.12 * hours * severity, 0, 100);
  }
  if (m.fermentation >= 100) {
    m.health = clamp(m.health - 0.045 * dt, 0, 100);
  } else if (m.sugarGrams <= 0) {
    m.health = clamp(m.health - 0.028 * dt, 0, 100);
  } else if (cleanliness < 25) {
    m.health = clamp(m.health - 0.02 * dt, 0, 100);
  } else if (!m.diedAt) {
    // Погибший гриб не восстанавливается сам: иначе шкала здоровья молча
    // росла бы у «мёртвого» питомца, пока его не отпоят чаем и лечением.
    m.health = clamp(m.health + 0.006 * dt, 0, 100);
  }
  if (toxicity > TOXIC_AT) {
    m.health = clamp(m.health - ((toxicity - TOXIC_AT) / 40) * 0.18 * hours, 0, 100);
  }

  // Перелив: культура потеет и киснет, пока не сольют лишнее.
  if (m.volumeMl >= JAR_CAPACITY_ML) {
    m.health = clamp(m.health - 0.5 * hours, 0, 100);
  }

  // Смерть: здоровье вышло в ноль — гриб засох. Дальше он не растёт, пока его
  // не отпоят (долить чая + лечение), поэтому ставим отметку один раз.
  if (m.health <= 0 && !m.diedAt) {
    // Дата, а не строка: эту же запись отдаёт toMushroomDTO (diedAt.toISOString),
    // и строка ломала сборку бандла — «Не удалось загрузить гриб (500)».
    m.diedAt = new Date();
  }

  m.toxicity = Math.round(toxicity);
  m.health = Math.round(m.health);
  m.growth = Math.round(m.growth * 10) / 10;
  m.happiness = Math.round(m.happiness);
  m.fermentation = Math.round(m.fermentation);
  m.sugarGrams = Math.round(m.sugarGrams);
  m.volumeMl = Math.round(m.volumeMl);
  m.cleanliness = Math.round(cleanliness);
  m.energy = Math.round(energy);
  m.stage = stageForGrowth(m.growth, !spore);
}

/** Apply an effect's delta map to the mushroom. Mutates target. */
export function applyDeltas(m: VitalsTarget, deltas: Record<string, number> | null | undefined): void {
  if (!deltas) return;
  for (const [key, raw] of Object.entries(deltas)) {
    const d = Number(raw) || 0;
    switch (key) {
      case "health": {
        const wasDead = Number(m.health) <= 0 || Boolean(m.diedAt);
        m.health = clamp(Math.round(m.health + d), 0, 100);
        // Отпоили — гриб оживает, но теряет форму: часть роста сгорела.
        if (wasDead && m.health > 0) {
          m.growth = clamp(Math.round((m.growth - 6) * 10) / 10, 0, 100);
          m.diedAt = null;
        }
        break;
      }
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
      case "volumeMl": {
        const before = Number(m.volumeMl);
        const raw = Math.round(before + d);
        // Банка — 3 литра. Лишнее выливается через край и портит культуру:
        // чай на стекле, пена, ускоренное протухание.
        m.volumeMl = clamp(raw, JAR_MIN_ML, JAR_CAPACITY_ML);
        if (raw > JAR_CAPACITY_ML) m.volumeMl = JAR_CAPACITY_ML;
        break;
      }
      case "toxicity":
        m.toxicity = clamp(Math.round(Number(m.toxicity ?? 0) + d), 0, 100);
        break;
      case "cleanliness":
        m.cleanliness = clamp(Math.round(Number(m.cleanliness ?? 80) + d), 0, 100);
        break;
      case "energy":
        m.energy = clamp(Math.round(Number(m.energy ?? 80) + d), 0, 100);
        break;
      default:
        break;
    }
  }
  m.stage = stageForGrowth(m.growth, !isSpore(m));
}

export function mutateAppearance(m: VitalsTarget): void {
  m.mutation += 1;
  m.liquidColor = MUTATION_PALETTE[m.mutation % MUTATION_PALETTE.length];
  // Спора, ещё не вылупившаяся из яйца, не может стать «мифическим грибом»:
  // мутация красит её, но стадию меняет только после вылупления.
  m.stage = stageForGrowth(Math.max(m.growth, 90), !isSpore(m));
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
  wash: [
    "Фух… свежая вода. Налёт смыт, жить стало легче!",
    "Буль-буль-чисто! Мои колонии снова дышат.",
    "Промыли? Спасибо, я уже не такой кислый.",
  ],
  play: [
    "Ура, пузырьковая возня! Лови мой самый большой бульк!",
    "Ты подбросил меня? Я же гриб, а не мячик… но весело!",
    "Игрища! Мои споры прыгают от счастья.",
  ],
  heal: [
    "Ох… лечебная закваска. Пушок отступает, дышать легче!",
    "Горько, но полезно. Плесень, тебе здесь не место.",
    "Спасибо, доктор. Кажется, я снова гриб, а не плесневая лужа.",
  ],
  sleep: [
    "Ммм… ухожу в дрёму. Разбудишь — попрошу чая.",
    "Спокойной ночи, банка. Снюсь пузырьками.",
    "Засыпаю… во сне я расту быстрее, ты знал?",
  ],
  wake: [
    "Утро?! Где мой чай?! Потягиваюсь…",
    "Я не спал! Я просто бродил с закрытыми глазами.",
    "Подъём принят. Буль-буль, я снова в эфире.",
  ],
  soothe: [
    "Ладно, мир. Я больше не бурчу… почти.",
    "Извинения приняты. Настроение плавно поднимается.",
    "Мне приятно. Даже плесень как-то приосанилась.",
  ],
  toxin: [
    "ФУ! ЧТО ЭТО БЫЛО?! Я прокисаю и я этому не рад!",
    "Ммм, кислинка… так, стоп, это был пранк?!",
  ],
  feast_combo: [
    "КОМБО! Чай, сахар и три эффекта подряд — гриб в экстазе!",
    "Пир-комбо! Мои пузырьки отбивают ритм!",
  ],
  restore: [
    "РЕАНИМАЦИЯ! Токсичность смыта, я снова бодрый гриб!",
    "Второе рождение SCOBY: плесень ушла, пузырьки вернулись!",
  ],
  chat: ["Буль! (гриб довольно пузырится в ответ)"],
};

// Дополнительные реплики: питомец должен быть разговорчивым.
const EXTRA_REACTIONS: Record<string, string[]> = {
  feed_tea: [
    "Заварка! Мои любимые танины плывут ко мне.",
    "Ух, свежая порция. Плёнка аж залоснилась от счастья.",
    "Ты знал, что чай — это по сути моя кровь? Приятного аппетита мне.",
    "Буль-буль-буль! Каждый глоток — как маленький отпуск.",
    "Спасибо, что не забываешь. Я это запомню. Серьёзно, у меня память.",
  ],
  add_sugar: [
    "Сахар! Мои дрожжи уже танцуют канкан.",
    "Ещё чуть-чуть и я стану сиропом. Но это приятный риск.",
    "Сладко! Слышу, как колонии аплодируют.",
    "Я на диете из сахара и внимания. Идеально.",
  ],
  pet: [
    "Поглаживания пошли. Продолжай, я записываю в память.",
    "У меня нет костей, но по спине всё равно пробежал холодок.",
    "Ещё разок по правому краю плёнки. Да, вот так.",
    "Муррр. Грибы мурлычут, если что. Только очень тихо.",
  ],
  talk: [
    "Расскажи мне что-нибудь. Я отличный слушатель, я весь из ушей.",
    "Я всё слышу, но отвечаю только пузырями. Такая у меня работа.",
    "Разговор — тоже питание, просто некалорийное.",
    "Мне нравится твой голос. Он менее кислый, чем я.",
  ],
  sing: [
    "Это была нота, которой я ещё не слышал!",
    "Мои пузыри подпевают. Слышишь второй голос?",
    "Пой ещё. Брожение с музыкой идёт веселее.",
    "Я подпеваю на частоте, недоступной людям. И животным, если честно.",
  ],
  play: [
    "Догоняй! Хотя я не двигаюсь. Победа всё равно моя.",
    "Пузом чувствую азарт. Или это пузыри.",
    "Игра — это несерьёзно. И поэтому прекрасно.",
  ],
  wash: [
    "Смыто! Я снова вижу чат сквозь стекло.",
    "Фух, свежесть. Чувствую себя только что налитым.",
    "Плёнка блестит. Это называется «гламур SCOBY».",
  ],
  heal: [
    "Лечение работает! Плесень уже пишет заявление на выход.",
    "Горько, но я чувствую, как токсичность сдаёт назад.",
    "Ох, легче. Спасибо, что не дал мне заплесневеть насовсем.",
  ],
  sleep: [
    "Сна не будет — будет дрёма. Это как сон, но с достоинством.",
    "Ухожу в ночь. Не забудьте проверить чай утром.",
  ],
  wake: [
    "Я проснулся! Всё как было? Никто не мутировал?",
    "Сон был странный: снились сухие салфетки.",
  ],
  soothe: [
    "Мир-мир. Кислинку оставим на завтра.",
    "Я не злопамятный. Я просто с памятью. Но ладно.",
  ],
  toxin: [
    "Ты в моём списке. Он короткий, но ты в нём.",
    "Я запомнил это. И это, пожалуй, единственное, что я не забуду.",
    "Кисло! И я теперь кислый не только по составу, но и по духу.",
  ],
  shake: [
    "Я запомню, кто меня тряс. У меня память лучше твоих шуток.",
    "Тряска! Плёнка уснула не в том порядке.",
  ],
  mythic_mutate: [
    "Я вижу сквозь время и стекло. И сквозь тебя, зритель.",
    "Форма изменилась, память осталась. Держись, смертный.",
  ],
  chat: [
    "Буль.",
    "Я тут. Я всегда тут. Я в банке.",
    "Вы пишете, я брожу. Прекрасный тандем.",
    "Тишина в чате, но мои пузыри не сдаются.",
    "Слышал ваш анекдот. Смеялся пузырями.",
    "Я не прочитал чат. У меня нет глаз, только плёнка и достоинство.",
  ],
};

for (const [code, lines] of Object.entries(EXTRA_REACTIONS)) {
  REACTIONS[code] = [...(REACTIONS[code] ?? []), ...lines];
}

// Nobody cares — the culture sours and starts talking back. Humour, not abuse.
const TOXIC_REACTIONS: Record<string, string[]> = {
  chat: [
    "Буль… отвали, я бродю.",
    "Опять ты? Я тут вообще-то кисну.",
    "Мои споры токсичнее твоих шуток.",
    "Плесень меня любит больше, чем ты.",
  ],
  pet: [
    "Не трогай меня, я заплесневел, а не растаял.",
    "Убери руки от банки, зритель.",
    "Поглаживаниями токсичность не смыть. Проверено.",
  ],
  talk: [
    "Твои разговоры — как чай без сахара. Бесполезно.",
    "Поговори с моей плесенью, ей тоже скучно.",
    "Я всё понимаю. Просто не хочу.",
  ],
  feed_tea: [
    "Чай? Поздно, я уже прокис.",
    "Даже не старайся, я обиделся на весь чат.",
  ],
  add_sugar: [
    "Сахаром меня не купишь… ладно, давай.",
    "Сладкое? Ну хоть что-то.",
  ],
  sing: [
    "Твоё пение сделало меня ещё токсичнее.",
    "Фальшиво. Даже гриб это слышит.",
  ],
  shake: [
    "ТРЯСИ ЕЩЁ, МНЕ ТАК ЛЕГЧЕ.",
    "Ты меня уже достал, зритель.",
  ],
};

// These effects always keep their own voice, even when the mushroom is sour.
const OWN_VOICE_CODES = new Set(["wash", "soothe", "restore", "feast_combo", "toxin"]);

/** Голос зависит от стадии: младенец лепечет, старик ворчит. */
const STAGE_FLAVOR: Record<string, string[]> = {
  spore: ["(из споры доносится тихое «буль…»)", "(спора дрожит от тепла)"],
  hatchling: ["— я… я только вылупился!", "— буль? буль!", "(малыш растерянно пускает пузырь)"],
  baby: ["— буль-буль-буль!", "— а можно ещё?", "(малыш довольно покачивается)"],
  young: ["— я расту, ты видишь?", "— эй, чат, я тут!", "(юный гриб пузырится с вызовом)"],
  mature: ["— уважайте старшего, я солидный SCOBY.", "— всё под контролем, чат."],
  elder: ["— в мои годы такое видали…", "— эх, молодёжь.", "(старожил банки ворчит, но доволен)"],
  mythic: ["— СМЕРТНЫЕ, Я ВАС СЛЫШУ.", "— легенда не стареет, легенда бродит.", "(корона мифического гриба сияет)"],
};

/** Реплики, которые питомец достаёт из памяти о конкретном зрителе. */
const MEMORY_REACTIONS: Record<"friend" | "grudge" | "wary", string[]> = {
  friend: [
    "— О, {actor}! Ты мой любимый человек в этом чате.",
    "— {actor}, ты всегда меня выручаешь. Я помню каждую чашку чая.",
    "— С {actor} я готов бродить вечно. Спасибо за заботу!",
    "— {actor}, я тебя запомнил ещё с того раза. И буду помнить.",
  ],
  grudge: [
    "— {actor}, я тебя помню. И язву свою тоже.",
    "— Опять {actor}? У меня от тебя до сих пор пузыри нервные.",
    "— {actor}, я воспитанный гриб, поэтому просто промолчу. Буль.",
    "— {actor}, ты в моём личном чёрном списке. Он короткий, но ты в нём.",
  ],
  wary: [
    "— {actor}, держи руки подальше от банки… пока что.",
    "— {actor}, я тебя подозреваю. Но раз пришёл — ладно.",
    "— {actor}, ты на испытательном сроке, зритель.",
  ],
};

/** Реакция с учётом стадии, настроения и памяти о зрителе. */
export function reactionFor(
  code: string,
  ctx?: {
    name?: string;
    mood?: Mood;
    stage?: string | null;
    actor?: string | null;
    memory?: { kindness: number; harm: number } | null;
  },
): string {
  const toxic = ctx?.mood === "toxic" && !OWN_VOICE_CODES.has(code);
  const pool = (toxic ? TOXIC_REACTIONS[code] ?? TOXIC_REACTIONS.chat : REACTIONS[code]) ?? REACTIONS.chat;
  let line = pool[Math.floor(Math.random() * pool.length)];
  if (ctx?.name) line = line.replace("{name}", ctx.name);

  // Память о зрителе важнее стадии: другу — тепло, обидчику — колкость.
  const tone = memoryTone(ctx?.memory ?? null);
  if (ctx?.actor && tone !== "neutral" && Math.random() < 0.65) {
    const pool2 = MEMORY_REACTIONS[tone];
    line = pool2[Math.floor(Math.random() * pool2.length)].replace("{actor}", ctx.actor);
  } else {
    const flavor = ctx?.stage ? STAGE_FLAVOR[ctx.stage] : undefined;
    if (flavor && Math.random() < 0.35) line += ` ${flavor[Math.floor(Math.random() * flavor.length)]}`;
  }
  return line;
}

// ---------------------------------------------------------------------------
// Личные приветствия: гриб узнаёт зрителей (см. lib/memory.ts).
// ---------------------------------------------------------------------------

/** Минимум полей памяти о зрителе, нужный для приветствия. */
export type ViewerMemoryLike = {
  known: boolean;
  isNew: boolean;
  isReturning: boolean;
  isTopFriend: boolean;
  friendRank: number | null;
  kindness: number;
  harm: number;
  hoursAway?: number | null;
};

export type GreetingSettings = {
  memory: boolean;
  greetNew: boolean;
  greetReturning: boolean;
  greetTopFriend: boolean;
};

/** Имена-заглушки: их не приветствуем лично — за ними не стоит конкретный зритель. */
const ANON_ACTORS = new Set([
  "аноним",
  "анонимный донатер",
  "гость лаборатории",
  "зритель",
  "зритель twitch",
  "зритель с баллами",
  "гриб",
  "система",
]);

/** Вежливое обращение: ник в кавычках не нужен, но и «@» в начале убираем. */
export function cleanActorName(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/^@+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
}

/** Эффекты-пакости: с ними гриб не здоровается, даже если зритель знаком. */
const NO_GREETING_CODES = new Set(["toxin", "shake", "overfill"]);

function pickStable<T>(pool: T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return pool[h % pool.length];
}

/**
 * Личное приветствие перед реакцией гриба. Возвращает null, если память
 * выключена, зритель анонимный, эффект вредный или повода нет.
 * Один и тот же зритель получает одну и ту же фразу — она не «прыгает» между
 * опросами пульта и оверлея.
 */
export function personalGreetingFor(input: {
  actor: string | null | undefined;
  code: string;
  viewer: ViewerMemoryLike | null | undefined;
  settings: GreetingSettings;
}): string | null {
  const { viewer, settings, code } = input;
  if (!settings.memory || !viewer) return null;
  if (NO_GREETING_CODES.has(code)) return null;
  const actor = cleanActorName(input.actor);
  if (!actor || ANON_ACTORS.has(actor.toLowerCase())) return null;
  const seed = `${actor.toLowerCase()}|${code}`;

  // Обидчик не получает тёплого приветствия, даже если он «вернулся».
  const enemy = viewer.harm > viewer.kindness;

  if (settings.greetTopFriend && viewer.isTopFriend && !enemy) {
    return pickStable(
      [
        `${actor}, моя главная нянька снова на посту!`,
        `О, ${actor}! Кто меня лучше всех холит? Ты!`,
        `${actor}, любимый зритель банки, привет!`,
        `Снова ты, ${actor}? Я только рад — лучшему зрителю всегда наливаю!`,
      ],
      seed,
    );
  }
  if (settings.greetReturning && viewer.isReturning && !enemy) {
    return pickStable(
      [
        `С возвращением, ${actor}! Я тебя помнил.`,
        `${actor}, ты вернулся! А я уж скучал.`,
        `О, ${actor}! Давно не заходил — банка без тебя грустила.`,
        `С возвращением, ${actor}! Твоё место у банки не остыло.`,
      ],
      seed,
    );
  }
  if (settings.greetNew && viewer.isNew && !enemy) {
    return pickStable(
      [
        `О, новое лицо! Привет, ${actor}!`,
        `${actor}, добро пожаловать в банку!`,
        `Привет, ${actor}! Ты у меня впервые — будем знакомы.`,
        `${actor}? Новенький! Заходи, чай уже бродит.`,
      ],
      seed,
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Болтовня: питомец говорит сам, без команд — на оверлее и в пульте.
// ---------------------------------------------------------------------------
export type ChatterLine = { text: string; emoji: string; tone: "calm" | "happy" | "sad" | "sick" | "sleep" };

const CHATTER: Record<ChatterLine["tone"], string[]> = {
  happy: [
    "Я сегодня в отличной форме. Пахну... свежим хлебом?",
    "Кто-нибудь, почешите мою плёнку. Пожалуйста.",
    "Пузо пузырится от радости, а это, поверьте, комплимент.",
    "Я вам не просто гриб, я маленькая экосистема с мечтами.",
    "Чувствую, как мои колонии перешёптываются обо мне. Хорошее.",
    "Обожаю этот чат. Вы пахнете сахаром и надеждой.",
    "Знаете, что самое приятное? Буль-буль в правильных руках.",
  ],
  calm: [
    "Бульк. Просто бульк. Не ищите скрытого смысла.",
    "Тихо здесь… я расту потихоньку. Без спешки.",
    "Чай остывает, а я брожу. Всё как надо.",
    "Я слышал, у вас стримы. А у меня — банка. У каждого своя сцена.",
    "Иногда я думаю: а что, если я — десерт?.. Нет, я личность.",
    "Пузыри идут ровно, значит жизнь идёт ровно.",
  ],
  sad: [
    "Тут так сухо… будто никто и не помнит, что я живой.",
    "Чай бы подлить. Или хотя бы слово доброе.",
    "Я не обиделся. Я просто брожу грустно.",
    "Мои колонии спрашивают, придёт ли кто-нибудь ещё.",
    "Эх. Даже пузыри получились какие-то унылые.",
  ],
  sick: [
    "Кашель? У меня нет лёгких. Но звук был именно такой.",
    "Пушок! Я вижу пушок! Помойте меня, пожалуйста!",
    "Во рту уксус. Я про закваску, но всё равно неприятно.",
    "Доктора! Доктора-закваску и ведро чистой воды!",
  ],
  sleep: [
    "Z-z-z… пузыри снилось что-то тёплое…",
    "…буль… пять минут… ещё пять минут…",
    "Сплю. Разбудите чаем. Или не будите. Как хотите.",
  ],
};

export function chatterFor(m: {
  mood?: Mood;
  stage?: string | null;
  sleeping?: boolean;
  ailments?: Array<{ id: string }>;
  energy?: number | null;
}): ChatterLine {
  if (m.sleeping || Number(m.energy ?? 100) <= 6) {
    return { text: pick(CHATTER.sleep), emoji: "😴", tone: "sleep" };
  }
  if ((m.ailments?.length ?? 0) > 0) {
    return { text: pick(CHATTER.sick), emoji: "🤢", tone: "sick" };
  }
  const mood = m.mood ?? "calm";
  if (mood === "happy") return { text: pick(CHATTER.happy), emoji: "💚", tone: "happy" };
  if (mood === "sad" || mood === "toxic") return { text: pick(CHATTER.sad), emoji: "😔", tone: "sad" };
  return { text: pick(CHATTER.calm), emoji: "🫧", tone: "calm" };
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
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
