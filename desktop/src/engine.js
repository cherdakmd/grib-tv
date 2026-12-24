// engine.js — pure simulation rules for the desktop app.
// Port of the web engine (src/lib/game.ts): same constants, parsing and math,
// so the desktop client and the web simulator behave identically.

"use strict";

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

const TEA_TYPES = {
  black: { label: "Чёрный чай", liquid: "#c07a2c", note: "Классический терпкий SCOBY" },
  green: { label: "Зелёный чай", liquid: "#b09d3e", note: "Лёгкий и свежий" },
  hibiscus: { label: "Каркаде", liquid: "#cf3f63", note: "Рубиновый и дерзкий" },
  oolong: { label: "Улун", liquid: "#cf9a45", note: "Медово-цветочный" },
  herbal: { label: "Травяной сбор", liquid: "#8f9e57", note: "Луговой и спокойный" },
};

const TEA_OPTIONS = Object.entries(TEA_TYPES).map(([value, meta]) => ({ value, label: meta.label }));

const MUTATION_PALETTE = ["#c07a2c", "#d6532f", "#cf3f86", "#8a4fd6", "#2f93d6", "#3fc978", "#e3c53b"];

const STAGES = [
  { id: "baby", label: "Малыш", min: 0, emoji: "🫧" },
  { id: "young", label: "Юный гриб", min: 20, emoji: "🌱" },
  { id: "mature", label: "Зрелый SCOBY", min: 45, emoji: "🍄" },
  { id: "elder", label: "Старожил банки", min: 70, emoji: "🎩" },
  { id: "mythic", label: "Мифический гриб", min: 90, emoji: "👑" },
];

function stageForGrowth(growth) {
  let stage = STAGES[0].id;
  for (const s of STAGES) if (growth >= s.min) stage = s.id;
  return stage;
}

function stageMeta(id) {
  return STAGES.find((s) => s.id === id) || STAGES[1];
}

const DEFAULT_EFFECTS = [
  { code: "feed_tea", label: "Подлить чая", description: "Свежая заварка: бодрит гриб и разбавляет брожение.", icon: "CupSoda", source: "free", minAmount: 0, cooldownSeconds: 3, sortOrder: 10, deltas: { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5, volumeMl: 25 } },
  { code: "add_sugar", label: "Добавить сахар", description: "Любимое лакомство SCOBY — быстрый скачок брожения.", icon: "Candy", source: "free", minAmount: 0, cooldownSeconds: 4, sortOrder: 20, deltas: { sugarGrams: 14, fermentation: 5, happiness: 2, health: -1 } },
  { code: "pet", label: "Погладить гриб", description: "Тактильная поддержка. Гриб довольно жмурится.", icon: "HandHeart", source: "free", minAmount: 0, cooldownSeconds: 2, sortOrder: 30, deltas: { happiness: 9, health: 1 } },
  { code: "talk", label: "Поговорить с грибом", description: "Доброе слово и гриб растёт чуть быстрее.", icon: "MessagesSquare", source: "free", minAmount: 0, cooldownSeconds: 4, sortOrder: 40, deltas: { happiness: 6, growth: 1 } },
  { code: "sing", label: "Спеть грибу", description: "Уникальный звуковой резонанс чайного гриба.", icon: "Music", source: "free", minAmount: 0, cooldownSeconds: 6, sortOrder: 50, deltas: { happiness: 12, growth: 1, health: 1 } },
  { code: "shake", label: "Потрясти банку", description: "Риск! Взбалтывает дрожжи и характер гриба.", icon: "Vibrate", source: "free", minAmount: 0, cooldownSeconds: 8, sortOrder: 60, deltas: { happiness: 3, fermentation: 8, health: -2 } },
  { code: "donation_boost", label: "Донат-поддержка", description: "Донат от 1 ₽: гриб чувствует любовь зрителя.", icon: "HeartHandshake", source: "donation", minAmount: 1, cooldownSeconds: 0, sortOrder: 110, deltas: { happiness: 7, fermentation: 5, health: 2, sugarGrams: 8 } },
  { code: "big_feed", label: "Большая подача", description: "Донат от 100 ₽: щедрая порция сахара и чая.", icon: "Gift", source: "donation", minAmount: 100, cooldownSeconds: 0, sortOrder: 120, deltas: { sugarGrams: 22, health: 6, happiness: 9, fermentation: 9, growth: 2, volumeMl: 60 } },
  { code: "super_feed", label: "Царская подача", description: "Донат от 300 ₽: пир для всей колонии.", icon: "Crown", source: "donation", minAmount: 300, cooldownSeconds: 0, sortOrder: 130, deltas: { sugarGrams: 45, health: 11, happiness: 14, fermentation: 16, growth: 5, volumeMl: 120 } },
  { code: "mythic_mutate", label: "Мифическая мутация", description: "Донат от 1000 ₽: SCOBY мутирует в новую окраску и стадию.", icon: "Sparkles", source: "donation", minAmount: 1000, cooldownSeconds: 0, sortOrder: 140, deltas: { health: 16, happiness: 22, fermentation: 22, growth: 14, sugarGrams: 60 }, special: "mutate" },
];

function effectForAmount(amount, thresholds) {
  const mutate = thresholds ? thresholds.mutate : 1000;
  const superFeed = thresholds ? thresholds.superFeed : 300;
  if (amount >= mutate) return "mythic_mutate";
  if (amount >= superFeed) return "super_feed";
  if (amount >= 100) return "big_feed";
  return "donation_boost";
}

const EFFECT_ALIASES = [
  { code: "feed_tea", aliases: ["!чай", "!tea", "!чайок", "!заварка", "чай", "чайок"] },
  { code: "add_sugar", aliases: ["!сахар", "!sugar", "!сахарок", "сахар"] },
  { code: "pet", aliases: ["!гладить", "!pet", "!погладить", "!обнять", "гладить"] },
  { code: "talk", aliases: ["!разговор", "!talk", "!поговорить", "!привет", "привет"] },
  { code: "sing", aliases: ["!петь", "!sing", "!песня", "спой"] },
  { code: "shake", aliases: ["!трясти", "!shake", "!встряска", "тряси"] },
];

const COMMAND_HINTS = ["!чай", "!сахар", "!гладить", "!поговорить", "!спой", "!трясти", "!имя"];

const HELP_TEXT =
  "Команды гриба: !чай — подлить чая, !сахар — добавить сахар, !гладить — погладить, !поговорить — поболтать, !спой — спеть, !трясти — потрясти банку, !имя <новое имя> — переименовать. Донат через DonationAlerts усиливает эффект!";

function parseChat(rawMessage) {
  if (!rawMessage) return { kind: "chat" };
  const raw = String(rawMessage).trim();
  const text = raw.toLowerCase().replace(/ё/g, "е");
  if (!text) return { kind: "chat" };

  const renameMatch = raw.match(/^!(?:имя|name|rename)\s+(.{1,40})$/i);
  if (renameMatch) return { kind: "rename", name: renameMatch[1].trim() };
  const bareRename = raw.match(/^(?:назови\s+его|переименуй|имя)\s+(.{1,40})$/i);
  if (bareRename) return { kind: "rename", name: bareRename[1].trim() };
  if (/^!(?:help|команды|помощь|commands)$/.test(text)) return { kind: "help" };
  for (const entry of EFFECT_ALIASES) {
    for (const alias of entry.aliases) {
      if (text === alias || text.startsWith(alias + " ")) return { kind: "effect", code: entry.code };
    }
  }
  return { kind: "chat" };
}

function parseRenameAnywhere(rawMessage) {
  if (!rawMessage) return null;
  const m = String(rawMessage).match(/!(?:имя|name|rename)\s+([^\n!]{1,40})/i);
  return m ? m[1].trim() : null;
}

function applyTick(m, dtSeconds) {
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
  m.happiness = clamp(m.happiness + (64 - m.happiness) * Math.min(1, 0.008 * dt), 0, 100);
  if (m.fermentation >= 100) {
    m.health = clamp(m.health - 0.045 * dt, 0, 100);
  } else if (m.sugarGrams <= 0) {
    m.health = clamp(m.health - 0.028 * dt, 0, 100);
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

function applyDeltas(m, deltas) {
  if (!deltas) return;
  for (const [key, raw] of Object.entries(deltas)) {
    const d = Number(raw) || 0;
    switch (key) {
      case "health": m.health = clamp(Math.round(m.health + d), 0, 100); break;
      case "happiness": m.happiness = clamp(Math.round(m.happiness + d), 0, 100); break;
      case "fermentation": m.fermentation = clamp(Math.round(m.fermentation + d), 0, 100); break;
      case "growth": m.growth = clamp(Math.round((m.growth + d) * 10) / 10, 0, 100); break;
      case "sugarGrams": m.sugarGrams = clamp(Math.round(m.sugarGrams + d), 0, 500); break;
      case "volumeMl": m.volumeMl = clamp(Math.round(m.volumeMl + d), 100, 5000); break;
      default: break;
    }
  }
  m.stage = stageForGrowth(m.growth);
}

function mutateAppearance(m) {
  m.mutation += 1;
  m.liquidColor = MUTATION_PALETTE[m.mutation % MUTATION_PALETTE.length];
  m.stage = stageForGrowth(Math.max(m.growth, 90));
}

const REACTIONS = {
  feed_tea: ["Буль-буль… свежий чаёк! Чувствую прилив сил.", "Аромат заварки… мои грибные нейроны ликуют.", "Ещё чая? Для меня? Ты лучший(ая)!"],
  add_sugar: ["Са-а-ахар! Мои дрожжи устраивают праздник.", "Сладенькое! Брожу с удвоенной энергией.", "Хрум! Спасибо, теперь я ещё чуть живее."],
  pet: ["Ммм… моя студенистая макушка обожает поглаживания.", "Я аж забурчал от удовольствия. Буль!", "Так приятно… еще разок?"],
  talk: ["Говоришь со мной? Я всё понимаю, просто я — гриб.", "Мои колонии шепчутся, что ты отличный человек.", "Привет-привет! Я тут брожу помаленьку."],
  sing: ["Буль-буль-буль! Это мой оперный этюд пузырьков.", "Резонанс! Кажется, мой SCOBY вибрирует в такт.", "Твой голос греет мой чай лучше солнца."],
  shake: ["ЭЙ! Мои споры не готовы к таким американским горкам!", "Буль-КРАК! Кажется, я перемешался с восторгом.", "Ещё раз тряхни — и я выдам новый вкус!"],
  donation_boost: ["Донат?! Для меня?! Я пускаю счастливые пузыри!", "Спасибо! Каждый рубль уходит в рост моей грибной души."],
  big_feed: ["Ого, щедрая подача! Целая грибная пирушка!", "Я такой богатый гриб! Сахар, чай — всё моё!"],
  super_feed: ["ЦАРСКИЙ ПИР! Мои колонии салютуют пузырьками!", "Это… это лучший день в моей баночной жизни!"],
  mythic_mutate: ["МУ-ТА-ЦИ-Я!!! Моя форма меняется, я ощущаю ВЕЧНОСТЬ!", "Новый цвет, новое я! Легенда о Чайном Грибе становится реальностью!"],
  rename: ["Мне дали новое имя… Оно мне идёт! Теперь я — {name}."],
  help: [HELP_TEXT],
  chat: ["Буль! (гриб довольно пузырится в ответ)"],
};

function reactionFor(code, ctx) {
  const pool = REACTIONS[code] || REACTIONS.chat;
  const line = pool[Math.floor(Math.random() * pool.length)];
  return ctx && ctx.name ? line.replace("{name}", ctx.name) : line;
}

function formatAmount(v, currency) {
  const symbol = currency === "RUB" ? "₽" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency || "";
  return `${Math.round(Number(v) || 0).toLocaleString("ru-RU")} ${symbol}`.trim();
}

function timeAgo(input) {
  const d = typeof input === "string" ? new Date(input) : input;
  const diff = Math.max(0, Date.now() - d.getTime());
  const sec = Math.floor(diff / 1000);
  if (sec < 8) return "только что";
  if (sec < 60) return `${sec} сек назад`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  return `${Math.floor(hours / 24)} дн назад`;
}

function uid() {
  return require("crypto").randomUUID();
}

module.exports = {
  clamp, TEA_TYPES, TEA_OPTIONS, MUTATION_PALETTE, STAGES,
  stageForGrowth, stageMeta, DEFAULT_EFFECTS, effectForAmount,
  COMMAND_HINTS, HELP_TEXT, parseChat, parseRenameAnywhere,
  applyTick, applyDeltas, mutateAppearance, reactionFor,
  formatAmount, timeAgo, uid,
};
