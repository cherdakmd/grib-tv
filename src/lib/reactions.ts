// ===========================================================================
// reactions.ts — анимационные реакции банки на события.
//
// Каждому эффекту соответствует «вспышка»: набор частиц (пузыри, сердечки,
// ноты, монеты, снежинки плесени) и движение самой банки (толчок, тряска,
// наклон, пульс). Данные отделены от DOM: их используют и пульт, и оверлей,
// и тесты. Частицы рисует TankReactions, движение — классы из globals.css.
// ===========================================================================

export type ReactionAction = "jolt" | "shake" | "tilt" | "pulse" | "glow" | "none";

export type ReactionParticle = "bubble" | "heart" | "note" | "coin" | "spark" | "steam" | "sugar" | "zzz" | "flake" | "drop";

export type TankReaction = {
  /** Код эффекта, из которого собрана реакция. */
  code: string;
  label: string;
  /** Что происходит с банкой. */
  action: ReactionAction;
  /** Основные частицы. */
  particles: ReactionParticle;
  /** Эмодзи-акценты, которые всплывают вместе с частицами. */
  emoji: string[];
  /** Сколько живёт вспышка, мс. */
  ms: number;
  /** Цвет свечения вокруг банки. */
  color: string;
};

const R = (
  code: string,
  label: string,
  action: ReactionAction,
  particles: ReactionParticle,
  emoji: string[],
  ms: number,
  color: string,
): TankReaction => ({ code, label, action, particles, emoji, ms, color });

/**
 * Реакции по коду эффекта. Порядок и названия совпадают с каталогом
 * DEFAULT_EFFECTS — если появляется новый эффект, добавляем сюда строку.
 */
export const TANK_REACTIONS: Record<string, TankReaction> = {
  feed_tea: R("feed_tea", "Чай наливается", "tilt", "steam", ["🫖", "💧"], 1500, "#a9e06b"),
  add_sugar: R("add_sugar", "Сахар сыплется", "pulse", "sugar", ["🧂", "✨"], 1400, "#ffd166"),
  pet: R("pet", "Погладили", "pulse", "heart", ["🤲", "💚"], 1600, "#ff9ec4"),
  talk: R("talk", "Поговорили", "none", "bubble", ["💬", "🫧"], 1400, "#9ad2ff"),
  sing: R("sing", "Спели песню", "pulse", "note", ["🎵", "🎶"], 1900, "#c9a2ff"),
  wash: R("wash", "Промыли банку", "shake", "drop", ["🚿", "🫧"], 1600, "#7fd8ff"),
  drain: R("drain", "Слили лишнее", "tilt", "drop", ["🫗", "💧"], 1700, "#7fd8ff"),
  overfill: R("overfill", "Через край", "shake", "drop", ["🌊", "🫧", "💦"], 2200, "#7fd8ff"),
  play: R("play", "Поиграли", "jolt", "spark", ["🎲", "✨"], 1500, "#ffb347"),
  sleep: R("sleep", "Уложили спать", "none", "zzz", ["😴", "🌙"], 2200, "#8aa0d8"),
  wake: R("wake", "Разбудили", "jolt", "spark", ["☀️", "✨"], 1300, "#ffd166"),
  heal: R("heal", "Лечение", "glow", "spark", ["🩹", "💚"], 1700, "#7ee0a0"),
  soothe: R("soothe", "Помирились", "pulse", "heart", ["🤝", "💛"], 1700, "#ffd166"),
  shake: R("shake", "Потрясли банку", "shake", "bubble", ["🫨", "💥"], 1300, "#ff8fa8"),
  toxin: R("toxin", "Подкислили", "jolt", "flake", ["🧪", "🦠"], 1600, "#9bd15f"),
  donation_boost: R("donation_boost", "Донат", "pulse", "coin", ["🪙", "💛"], 1500, "#ffd166"),
  big_feed: R("big_feed", "Большая подача", "tilt", "steam", ["🍶", "💧"], 1800, "#a9e06b"),
  super_feed: R("super_feed", "Царская подача", "tilt", "coin", ["🏺", "👑"], 2100, "#ffe08a"),
  feast_combo: R("feast_combo", "Пир-комбо", "jolt", "spark", ["🎉", "✨", "👑"], 2300, "#ffb347"),
  restore: R("restore", "Реанимация", "glow", "heart", ["💚", "✨"], 2000, "#7ee0a0"),
  mythic_mutate: R("mythic_mutate", "Мифическая мутация", "glow", "spark", ["✨", "👑", "🧬"], 2800, "#e9c8ff"),
  mutate: R("mutate", "Мутация", "glow", "spark", ["🧬", "✨"], 2000, "#c9a2ff"),
  hatch: R("hatch", "Вылупление", "jolt", "spark", ["🐣", "✨"], 2000, "#ffd166"),
  stage_up: R("stage_up", "Новая стадия", "glow", "spark", ["⭐", "✨"], 2200, "#ffe08a"),
  illness: R("illness", "Заболел", "none", "flake", ["🦠", "🤢"], 2000, "#9bd15f"),
  chat: R("chat", "Сообщение", "none", "bubble", ["💬"], 1200, "#9ad2ff"),
};

/** Базовые искры для событий, которых нет в каталоге. */
export const FALLBACK_REACTION: TankReaction = R("chat", "Событие", "pulse", "spark", ["✨"], 1300, "#ffd166");

/** Реакция случая журнала: код эффекта + сумма (для донатов). */
export function tankReactionFor(event: {
  effectCode?: string | null;
  source?: string | null;
  amount?: number | null;
}): TankReaction | null {
  const code = (event.effectCode ?? "").trim();
  const base = TANK_REACTIONS[code];
  if (base) {
    // Крупный донат на любой эффект звучит и выглядит богаче.
    if (event.amount && event.amount >= 1000) {
      return { ...base, ms: Math.round(base.ms * 1.35), emoji: Array.from(new Set([...base.emoji, "👑", "💎"])) };
    }
    return base;
  }
  if (event.source === "donation_alerts" || event.source === "channel_points" || event.source === "twitch_pubsub") {
    return FALLBACK_REACTION;
  }
  return code ? FALLBACK_REACTION : null;
}

/** Класс движения банки для CSS. */
export function actionClass(action: ReactionAction | undefined): string {
  switch (action) {
    case "jolt":
      return "tank-jolt";
    case "shake":
      return "tank-shake";
    case "tilt":
      return "tank-tilt";
    case "pulse":
      return "tank-pulse";
    case "glow":
      return "tank-glow";
    default:
      return "";
  }
}

/**
 * Детерминированные позиции частиц: без Math.random в рендере, чтобы React
 * не ругался на нестабильный вывод и SSR совпадал с клиентом.
 */
export function particleLayout(kind: ReactionParticle, count: number): Array<{ left: number; delay: number; scale: number; drift: number }> {
  const seeds: Record<ReactionParticle, number[]> = {
    bubble: [0.5, 0.28, 0.72, 0.4, 0.62, 0.2, 0.8, 0.55, 0.35, 0.68],
    heart: [0.3, 0.55, 0.75, 0.45, 0.65, 0.2],
    note: [0.35, 0.6, 0.45, 0.7, 0.25, 0.8],
    coin: [0.3, 0.5, 0.7, 0.4, 0.6, 0.85, 0.2],
    spark: [0.2, 0.4, 0.6, 0.8, 0.3, 0.5, 0.7, 0.9],
    steam: [0.35, 0.5, 0.65, 0.42, 0.58],
    sugar: [0.25, 0.45, 0.65, 0.85, 0.35, 0.55, 0.75],
    zzz: [0.55, 0.68, 0.8],
    flake: [0.25, 0.5, 0.75, 0.35, 0.65, 0.15, 0.85],
    drop: [0.3, 0.55, 0.75, 0.4, 0.65],
  };
  const list = seeds[kind] ?? seeds.spark;
  return Array.from({ length: Math.min(count, list.length) }, (_, i) => ({
    left: 12 + list[i] * 76,
    delay: i * 90,
    scale: 0.8 + ((i * 37) % 40) / 100,
    drift: ((i * 53) % 60) - 30,
  }));
}
