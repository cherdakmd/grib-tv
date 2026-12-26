// ===========================================================================
// cosmetics.ts — коллекция скинов, шляпок, нарядов, стёкол и реплик.
//
// Всё, что можно «надеть» на гриб и банку, живёт здесь одним каталогом:
// категория, редкость, условие открытия и внешний вид. Предметы не покупаются
// за реальные деньги и не выдаются «просто так»: каждый привязан к прогрессу
// питомца (рост, стадия, мутации, возраст) — так коллекция не обесценивает
// игру. Премиальные наборы помечены планом pro: они открываются, когда у
// аккаунта есть подписка (см. lib/plans.ts), но механика игры от них не
// зависит — только внешний вид.
// ===========================================================================

export type CosmeticCategory = "hat" | "clothes" | "jarSkin" | "replica";

export type Rarity = "common" | "rare" | "epic" | "mythic";

export type UnlockRule =
  | { kind: "free" }
  | { kind: "growth"; min: number }
  | { kind: "stage"; stage: string }
  | { kind: "mutation"; min: number }
  | { kind: "age"; min: number }
  | { kind: "plan"; plan: "pro" };

export type Cosmetic = {
  id: string;
  category: CosmeticCategory;
  label: string;
  hint: string;
  rarity: Rarity;
  unlock: UnlockRule;
  /** Реплика — что гриб говорит. */
  phrase?: string;
  /** Цвета для отрисовки (шляпки, наряды, стекло). */
  colors?: { main: string; accent: string; dark?: string };
};

export const RARITY_META: Record<Rarity, { label: string; tone: string; ring: string }> = {
  common: { label: "Обычный", tone: "text-tea-800/70", ring: "ring-tea-700/15" },
  rare: { label: "Редкий", tone: "text-[#2f6fa0]", ring: "ring-[#2f6fa0]/30" },
  epic: { label: "Эпический", tone: "text-[#8a4fd6]", ring: "ring-[#8a4fd6]/30" },
  mythic: { label: "Мифический", tone: "text-[#b8860b]", ring: "ring-[#b8860b]/35" },
};

export const CATEGORY_META: Record<CosmeticCategory, { label: string; hint: string; emoji: string }> = {
  hat: { label: "Шляпки", hint: "Надеваются на крышку банки — видно в пульте и в OBS", emoji: "🎩" },
  clothes: { label: "Наряды", hint: "Вязаный чехол, фартук или гирлянда на стекле", emoji: "🧣" },
  jarSkin: { label: "Стёкла", hint: "Мороз, янтарь, гравировка — характер банки", emoji: "🫙" },
  replica: { label: "Реплики", hint: "Любимая фраза гриба: пузырь в оверлее и голос", emoji: "💬" },
};

export const COSMETICS: Cosmetic[] = [
  // ------------------------------------------------------------------ шляпки
  { id: "hat-none", category: "hat", label: "Без шляпки", hint: "Чистая крышка банки", rarity: "common", unlock: { kind: "free" } },
  { id: "hat-beanie", category: "hat", label: "Вязаная шапка", hint: "Тёплый помпон на макушке банки", rarity: "common", unlock: { kind: "growth", min: 10 }, colors: { main: "#c8553d", accent: "#f2d0a4", dark: "#8f3a2a" } },
  { id: "hat-cap", category: "hat", label: "Кепка", hint: "Свой в доску: козырёк вправо", rarity: "common", unlock: { kind: "growth", min: 25 }, colors: { main: "#2f6fa0", accent: "#e9e2cf", dark: "#1d4a6e" } },
  { id: "hat-straw", category: "hat", label: "Соломенная шляпа", hint: "Для летних эфиров", rarity: "rare", unlock: { kind: "age", min: 3 }, colors: { main: "#e2c07a", accent: "#8f6c33" } },
  { id: "hat-flower", category: "hat", label: "Венок из цветов", hint: "Романтика и ромашка", rarity: "rare", unlock: { kind: "growth", min: 40 }, colors: { main: "#e98aa8", accent: "#7cb342" } },
  { id: "hat-party", category: "hat", label: "Праздничный колпак", hint: "Для донатов и дней рождения", rarity: "rare", unlock: { kind: "stage", stage: "young" }, colors: { main: "#e04a3a", accent: "#ffe08a" } },
  { id: "hat-wizard", category: "hat", label: "Колпак мага", hint: "Звёзды и тайны брожения", rarity: "epic", unlock: { kind: "growth", min: 60 }, colors: { main: "#4b2f8a", accent: "#ffd166" } },
  { id: "hat-headphones", category: "hat", label: "Наушники", hint: "Для стримерского вайба", rarity: "epic", unlock: { kind: "stage", stage: "mature" }, colors: { main: "#2b2b33", accent: "#a8ff60" } },
  { id: "hat-crown", category: "hat", label: "Корона", hint: "Царская подача заслуживает", rarity: "epic", unlock: { kind: "mutation", min: 1 }, colors: { main: "#d8a53b", accent: "#fff0c6" } },
  { id: "hat-santa", category: "hat", label: "Шапка Санты", hint: "Зимний сезон эфиров", rarity: "epic", unlock: { kind: "age", min: 14 }, colors: { main: "#b3242f", accent: "#f6f1e3" } },
  { id: "hat-antenna", category: "hat", label: "Антенны", hint: "Ловит сигналы зрителей", rarity: "mythic", unlock: { kind: "stage", stage: "mythic" }, colors: { main: "#8a4fd6", accent: "#3ef2ff" } },
  { id: "hat-halo", category: "hat", label: "Нимб", hint: "Святая закваска", rarity: "mythic", unlock: { kind: "growth", min: 90 }, colors: { main: "#ffe08a", accent: "#fff8e0" } },

  // ------------------------------------------------------------------ наряды
  { id: "clothes-none", category: "clothes", label: "Без наряда", hint: "Голое стекло", rarity: "common", unlock: { kind: "free" } },
  { id: "clothes-cozy", category: "clothes", label: "Вязаный чехол", hint: "Уютно и тепло даже зимой", rarity: "common", unlock: { kind: "growth", min: 15 }, colors: { main: "#b1583f", accent: "#f2d0a4" } },
  { id: "clothes-apron", category: "clothes", label: "Фартук", hint: "Банка-повар", rarity: "common", unlock: { kind: "growth", min: 30 }, colors: { main: "#efe4cd", accent: "#8a6b44" } },
  { id: "clothes-scarf", category: "clothes", label: "Шарф", hint: "Полосатый шарф на горлышке", rarity: "rare", unlock: { kind: "age", min: 2 }, colors: { main: "#3f8a5a", accent: "#e3c53b" } },
  { id: "clothes-tuxedo", category: "clothes", label: "Смокинг", hint: "Для торжественных донатов", rarity: "rare", unlock: { kind: "stage", stage: "elder" }, colors: { main: "#1e1e26", accent: "#f6f1e3" } },
  { id: "clothes-garland", category: "clothes", label: "Гирлянда", hint: "Лампочки мигают по кругу", rarity: "epic", unlock: { kind: "mutation", min: 2 }, colors: { main: "#e3c53b", accent: "#3ef2ff" } },
  { id: "clothes-cape", category: "clothes", label: "Плащ", hint: "Супергерой банки", rarity: "epic", unlock: { kind: "growth", min: 75 }, colors: { main: "#7b3ff2", accent: "#ffd166" } },
  { id: "clothes-lab", category: "clothes", label: "Лабораторный халат", hint: "Наука брожения", rarity: "mythic", unlock: { kind: "stage", stage: "mythic" }, colors: { main: "#f4f6f8", accent: "#2f6fa0" } },

  // ------------------------------------------------------------------ стёкла
  { id: "jar-none", category: "jarSkin", label: "Обычное стекло", hint: "Классическая прозрачная банка", rarity: "common", unlock: { kind: "free" } },
  { id: "jar-frost", category: "jarSkin", label: "Морозное", hint: "Иней по кромке стекла", rarity: "rare", unlock: { kind: "age", min: 1 }, colors: { main: "#bfe6ff", accent: "#ffffff" } },
  { id: "jar-amber", category: "jarSkin", label: "Янтарное", hint: "Тёплый медовый отблеск", rarity: "rare", unlock: { kind: "growth", min: 35 }, colors: { main: "#e0a83c", accent: "#fff0c6" } },
  { id: "jar-cobalt", category: "jarSkin", label: "Кобальтовое", hint: "Синее аптечное стекло", rarity: "rare", unlock: { kind: "growth", min: 45 }, colors: { main: "#2f6fa0", accent: "#bfe6ff" } },
  { id: "jar-etched", category: "jarSkin", label: "Гравировка", hint: "Тонкий узор по стеклу", rarity: "epic", unlock: { kind: "stage", stage: "elder" }, colors: { main: "#f6f1e3", accent: "#8a6b44" } },
  { id: "jar-glow", category: "jarSkin", label: "Светящееся", hint: "Мягкое свечение по контуру", rarity: "epic", unlock: { kind: "mutation", min: 1 }, colors: { main: "#a8ff60", accent: "#3ef2ff" } },
  { id: "jar-retro", category: "jarSkin", label: "Ретро-наклейки", hint: "Винтажные этикетки", rarity: "epic", unlock: { kind: "age", min: 7 }, colors: { main: "#e3c53b", accent: "#c8553d" } },
  { id: "jar-cosmic", category: "jarSkin", label: "Космос", hint: "Звёзды внутри стекла", rarity: "mythic", unlock: { kind: "growth", min: 95 }, colors: { main: "#4b2f8a", accent: "#ffd166" } },

  // ----------------------------------------------------------------- реплики
  { id: "replica-classic", category: "replica", label: "«Буль»", hint: "Коротко и по делу", rarity: "common", unlock: { kind: "free" }, phrase: "Буль." },
  { id: "replica-tea", category: "replica", label: "«Ещё чаю»", hint: "Намёк, который все понимают", rarity: "common", unlock: { kind: "free" }, phrase: "Ещё чаю, пожалуйста." },
  { id: "replica-star", category: "replica", label: "«Я звезда»", hint: "Для самоуверенных SCOBY", rarity: "common", unlock: { kind: "growth", min: 20 }, phrase: "Я звезда этого эфира, если честно." },
  { id: "replica-philosophy", category: "replica", label: "«Брожение — жизнь»", hint: "Философия в трёх словах", rarity: "rare", unlock: { kind: "growth", min: 35 }, phrase: "Брожение — это и есть жизнь." },
  { id: "replica-thanks", category: "replica", label: "«Спасибо, донатер»", hint: "Вежливость украшает гриб", rarity: "rare", unlock: { kind: "age", min: 2 }, phrase: "Спасибо тебе, щедрый человек." },
  { id: "replica-sleepy", category: "replica", label: "«Я в дрёме»", hint: "Спокойный эфир", rarity: "rare", unlock: { kind: "stage", stage: "mature" }, phrase: "Тише… я в дрёме, брожу потихоньку." },
  { id: "replica-drama", category: "replica", label: "«Драма в банке»", hint: "Для эмоциональных стримов", rarity: "rare", unlock: { kind: "growth", min: 50 }, phrase: "Драма в банке: у меня скис характер." },
  { id: "replica-king", category: "replica", label: "«Я король»", hint: "Только с мутацией", rarity: "epic", unlock: { kind: "mutation", min: 1 }, phrase: "Я король этой банки, и точка." },
  { id: "replica-poet", category: "replica", label: "«Ода сахару»", hint: "Гриб-поэт", rarity: "epic", unlock: { kind: "stage", stage: "elder" }, phrase: "О сахар, ты — мой сладкий смысл бытия." },
  { id: "replica-menu", category: "replica", label: "«Меню на сегодня»", hint: "Чай, сахар и тишина", rarity: "epic", unlock: { kind: "growth", min: 65 }, phrase: "Меню на сегодня: чай, сахар и немного тишины." },
  { id: "replica-myth", category: "replica", label: "«Я легенда»", hint: "Мифическая стадия", rarity: "mythic", unlock: { kind: "stage", stage: "mythic" }, phrase: "Легенды не киснут. Легенды бродят вечно." },
  { id: "replica-space", category: "replica", label: "«Космос внутри»", hint: "Звёздное стекло", rarity: "mythic", unlock: { kind: "mutation", min: 3 }, phrase: "Во мне целый космос, и он слегка газирован." },
];

export function cosmeticsOf(category: CosmeticCategory): Cosmetic[] {
  return COSMETICS.filter((c) => c.category === category);
}

export function cosmeticById(id: string | null | undefined): Cosmetic | null {
  return COSMETICS.find((c) => c.id === id) ?? null;
}

/** Прогресс, по которому открываются предметы. */
export type UnlockProgress = {
  growth: number;
  stage: string;
  mutation: number;
  ageDays: number;
  /** Активный план аккаунта: free | pro. */
  plan: string;
};

const STAGE_LABEL: Record<string, string> = {
  spore: "спора",
  hatchling: "вылупился",
  baby: "малыш",
  young: "юный",
  mature: "зрелый",
  elder: "старший",
  mythic: "мифический",
};

export function unlockText(rule: UnlockRule): string {
  switch (rule.kind) {
    case "free":
      return "Открыто сразу";
    case "growth":
      return `Рост от ${rule.min}%`;
    case "stage":
      return `Стадия «${STAGE_LABEL[rule.stage] ?? rule.stage}»`;
    case "mutation":
      return `Мутаций: ${rule.min}`;
    case "age":
      return `Возраст от ${rule.min} дн`;
    case "plan":
      return "Входит в набор Pro";
    default:
      return "";
  }
}

export function isUnlocked(item: Cosmetic, progress: UnlockProgress): boolean {
  const rule = item.unlock;
  switch (rule.kind) {
    case "free":
      return true;
    case "growth":
      return Number(progress.growth ?? 0) >= rule.min;
    case "stage": {
      const order = ["spore", "hatchling", "baby", "young", "mature", "elder", "mythic"];
      const need = order.indexOf(rule.stage);
      const have = order.indexOf(progress.stage);
      return have >= 0 && have >= need;
    }
    case "mutation":
      return Number(progress.mutation ?? 0) >= rule.min;
    case "age":
      return Number(progress.ageDays ?? 0) >= rule.min;
    case "plan":
      return progress.plan === "pro";
    default:
      return false;
  }
}

/** Сколько предметов открыто — для витрины коллекции. */
export function collectionProgress(progress: UnlockProgress): {
  total: number;
  unlocked: number;
  byCategory: Record<CosmeticCategory, { total: number; unlocked: number }>;
} {
  const byCategory = {
    hat: { total: 0, unlocked: 0 },
    clothes: { total: 0, unlocked: 0 },
    jarSkin: { total: 0, unlocked: 0 },
    replica: { total: 0, unlocked: 0 },
  } as Record<CosmeticCategory, { total: number; unlocked: number }>;
  let unlocked = 0;
  for (const item of COSMETICS) {
    byCategory[item.category].total += 1;
    if (isUnlocked(item, progress)) {
      byCategory[item.category].unlocked += 1;
      unlocked += 1;
    }
  }
  return { total: COSMETICS.length, unlocked, byCategory };
}

/** Реплика, которую гриб говорит по умолчанию (если наряд-реплика не выбран). */
export const DEFAULT_REPLICA_PHRASE = "Буль.";
