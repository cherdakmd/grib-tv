// ===========================================================================
// jar.ts — объём банки: 3 литра, перелив, испарение и усыхание.
//
// Банка не бесконечная. Налили больше 3 литров — лишнее выливается через
// край, а культура в переполненной банке портится в разы быстрее (5×): чай
// выдыхается, брожение скачет, на поверхности заводится пушок. Наоборот,
// если чай испаряется, а его никто не доливает, гриб подсыхает, перестаёт
// расти и в конце концов засыхает насмерть.
//
// Модуль чистый: ни базы, ни таймеров — только числа. Его используют движок
// (applyTick/applyDeltas), пульт, оверлей и проверки в CI.
// ===========================================================================

/** Номинальный объём трёхлитровой банки. */
export const JAR_CAPACITY_ML = 3000;
/** Ниже этого уровня гриб начинает голодать («мало чая»). */
export const JAR_LOW_ML = 900;
/** Ниже этого — гриб подсыхает, здоровье падает. */
export const JAR_DRY_ML = 600;
/** Ниже этого — критическая сухость: жизнь держится на последних каплях. */
export const JAR_DYING_ML = 300;
/** С этого уровня банка считается полной: вот-вот польётся. */
export const JAR_FULL_ML = 2700;
/** Минимальный объём, ниже которого движок не опускает счётчик. */
export const JAR_MIN_ML = 200;

export type JarZone = "dying" | "dry" | "low" | "ok" | "full" | "overflow";

export type JarState = {
  /** Текущий объём чая, мл. */
  ml: number;
  capacity: number;
  /** Заполненность 0..100. */
  pct: number;
  /** Уровень жидкости для отрисовки 0..1. */
  level: number;
  zone: JarZone;
  label: string;
  hint: string;
  /** Сколько мл можно долить до края. */
  headroomMl: number;
  /** Во сколько раз быстрее портится культура при таком уровне. */
  spoil: number;
  /** Мл/час, которые банка теряет сама (испарение + перелив через край). */
  lossPerHour: number;
  /** Гриб в зоне, где здоровье тает. */
  danger: boolean;
};

export const JAR_ZONE_META: Record<JarZone, { label: string; emoji: string; hint: string; tone: "good" | "warn" | "bad" }> = {
  overflow: {
    label: "Перелив",
    emoji: "🌊",
    hint: "Чай льётся через край. В переполненной банке культура портится в 5 раз быстрее — слейте лишнее или подождите, пока испарится.",
    tone: "bad",
  },
  full: {
    label: "Полная банка",
    emoji: "🫗",
    hint: "Почти до края: ещё немного чая — и польётся. Перелив ускоряет протухание.",
    tone: "warn",
  },
  ok: {
    label: "Норма",
    emoji: "🫖",
    hint: "Объём в норме — грибу есть где жить и бродить.",
    tone: "good",
  },
  low: {
    label: "Мало чая",
    emoji: "🥄",
    hint: "Чай на дне: гриб голодает. Долейте чая — объём должен быть выше 900 мл.",
    tone: "warn",
  },
  dry: {
    label: "Подсыхает",
    emoji: "🏜️",
    hint: "Гриб начал сохнуть — здоровье падает. Срочно долейте чая (от 600 мл).",
    tone: "bad",
  },
  dying: {
    label: "Погибает",
    emoji: "💀",
    hint: "Почти сухо. Ещё немного — и гриб засохнет насмерть. Долейте чая и полечите.",
    tone: "bad",
  },
};

export function jarZoneOf(ml: number): JarZone {
  const v = Number(ml);
  if (!Number.isFinite(v) || v < JAR_DYING_ML) return v >= JAR_MIN_ML ? "dying" : "dying";
  if (v >= JAR_CAPACITY_ML) return "overflow";
  if (v >= JAR_FULL_ML) return "full";
  if (v < JAR_DRY_ML) return "dry";
  if (v < JAR_LOW_ML) return "low";
  return "ok";
}

/**
 * Множитель порчи: переполненная банка «протухает» в 5 раз быстрее —
 * брожение, токсичность и падение здоровья считаются с этим коэффициентом.
 */
export function spoilFactorFor(ml: number): number {
  const zone = jarZoneOf(ml);
  switch (zone) {
    case "overflow":
      return 5;
    case "full":
      return 2.4;
    case "dying":
    case "dry":
      return 1.6;
    case "low":
      return 1.15;
    default:
      return 1;
  }
}

/** Потеря объёма в час: испарение плюс «через край» для переполненной банки. */
export function jarLossPerHour(ml: number, opts: { sleeping?: boolean } = {}): number {
  const base = opts.sleeping ? 27 : 48;
  if (ml >= JAR_CAPACITY_ML) return base + 240; // лишнее активно стекает по стеклу
  if (ml >= JAR_FULL_ML) return base + 60;
  return base;
}

export function jarStateOf(m: { volumeMl?: number | null }): JarState {
  const ml = Math.max(0, Math.round(Number(m.volumeMl ?? 0)));
  const zone = jarZoneOf(ml);
  const meta = JAR_ZONE_META[zone];
  return {
    ml,
    capacity: JAR_CAPACITY_ML,
    pct: Math.min(100, Math.round((ml / JAR_CAPACITY_ML) * 100)),
    level: Math.min(1, Math.max(0, ml / JAR_CAPACITY_ML)),
    zone,
    label: meta.label,
    hint: meta.hint,
    headroomMl: Math.max(0, JAR_CAPACITY_ML - ml),
    spoil: spoilFactorFor(ml),
    lossPerHour: jarLossPerHour(ml),
    danger: zone === "dry" || zone === "dying" || zone === "overflow",
  };
}

/** «1.2 л» — короткая подпись для пульта и оверлея. */
export function formatMl(ml: number): string {
  const v = Number(ml) || 0;
  return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 2)} л` : `${v} мл`;
}

/** Сколько чая реально останется после долива: лишнее выливается. */
export function volumeAfterPour(ml: number, addMl: number): number {
  return Math.min(JAR_CAPACITY_ML, Math.max(JAR_MIN_ML, Math.round(ml + addMl)));
}
