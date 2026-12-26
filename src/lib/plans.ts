// ===========================================================================
// plans.ts — тарифы аккаунта и платные функции (заготовка 1.16.0).
//
// Оплата пока не подключена: в приложении нет платёжного провайдера, и это
// осознанно — сначала нужен облачный аккаунт (см. docs/CLOUD.md), потом касса.
// Здесь описано, ЧТО будет платным и как это проверяется в коде, чтобы к
// моменту подключения оплаты не переписывать интерфейсы:
//
//   • механика игры (рост, забота, болезни, реакции) — бесплатна всегда;
//   • платными будут только косметика сверх базовой коллекции, дополнительные
//     облачные слоты и «сезонные» наборы;
//   • всё, что влияет на зрителей (донаты, баллы канала), не продаётся.
// ===========================================================================

export type PlanId = "free" | "pro" | "studio";

export type Entitlement =
  | "cosmetics.pro"
  | "cloud.slots.1"
  | "cloud.slots.5"
  | "cloud.history.90d"
  | "voice.premium"
  | "overlay.presets.50"
  | "branding.nologo";

export type Plan = {
  id: PlanId;
  label: string;
  /** Цена в рублях в месяц, 0 — бесплатно. */
  pricePerMonth: number;
  hint: string;
  entitlements: Entitlement[];
  features: string[];
};

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    label: "Бесплатный",
    pricePerMonth: 0,
    hint: "Всё, что нужно для эфира: питомец, звук, оверлей, баллы канала",
    entitlements: ["cloud.slots.1"],
    features: [
      "Один гриб и облачное сохранение",
      "Полная коллекция косметики по прогрессу",
      "Звук, реакции и оверлей в OBS",
      "Награды за баллы канала и донаты",
    ],
  },
  pro: {
    id: "pro",
    label: "Pro",
    pricePerMonth: 299,
    hint: "Для тех, кто стримит регулярно: больше слотов, истории и пресетов",
    entitlements: ["cloud.slots.5", "cloud.history.90d", "cosmetics.pro", "overlay.presets.50", "branding.nologo"],
    features: [
      "Пять грибов и история сохранений за 90 дней",
      "Сезонные наборы косметики (шляпки, стёкла, наряды)",
      "До 50 пресетов оверлея",
      "Оверлей без подписи Гриб.TV",
    ],
  },
  studio: {
    id: "studio",
    label: "Studio",
    pricePerMonth: 799,
    hint: "Для команд и каналов с несколькими эфирами",
    entitlements: [
      "cloud.slots.5",
      "cloud.history.90d",
      "cosmetics.pro",
      "overlay.presets.50",
      "branding.nologo",
      "voice.premium",
    ],
    features: [
      "Всё из Pro",
      "Премиальные голоса синтеза речи",
      "Совместный доступ к пульту (несколько редакторов)",
      "Приоритетная поддержка",
    ],
  },
};

export const DEFAULT_PLAN: PlanId = "free";

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && value in PLANS;
}

export function planOf(value: unknown): Plan {
  return isPlanId(value) ? PLANS[value] : PLANS[DEFAULT_PLAN];
}

/** Есть ли у тарифа конкретная возможность. */
export function hasEntitlement(plan: unknown, entitlement: Entitlement): boolean {
  return planOf(plan).entitlements.includes(entitlement);
}

/** Сколько облачных слотов доступно тарифу. */
export function cloudSlots(plan: unknown): number {
  return hasEntitlement(plan, "cloud.slots.5") ? 5 : 1;
}

/**
 * Пределы бесплатного тарифа — чтобы интерфейс мог честно сказать «это в Pro»,
 * а не просто выключить кнопку без объяснений.
 */
export const PLAN_LIMITS = {
  freeMushrooms: 1,
  proMushrooms: 5,
  freePresets: 5,
  proPresets: 50,
  freeCloudHistoryDays: 14,
  proCloudHistoryDays: 90,
} as const;
