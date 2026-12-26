import { db } from "@/db";
import {
  appSettings,
  donations,
  effects,
  influenceEvents,
  mushrooms,
  streamGoals,
  users,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "./auth";
import { DEFAULT_EFFECTS } from "./game";
import { ensureSchema } from "@/db/bootstrap";

// ===========================================================================
// seed.ts — idempotent demo data. Runs once per server process (memoized).
// ===========================================================================

const globalForSeed = globalThis as typeof globalThis & { __gribSeed?: Promise<void> | null };

export function ensureSeed(): Promise<void> {
  if (!globalForSeed.__gribSeed) {
    globalForSeed.__gribSeed = runSeed().catch((err) => {
      console.error("[ensureSeed] failed:", err);
      globalForSeed.__gribSeed = null;
    });
  }
  return globalForSeed.__gribSeed;
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

async function runSeed(): Promise<void> {
  // Fresh database (e.g. first run of the desktop app) → create tables first.
  await ensureSchema();

  // --- Users ---------------------------------------------------------------
  let demo = await db.query.users.findFirst({ where: eq(users.username, "demo") });
  if (!demo) {
    const passwordHash = await hashPassword("demo1234");
    const inserted = await db
      .insert(users)
      .values({
        email: "demo@grib.lab",
        username: "demo",
        displayName: "Демид Стример",
        passwordHash,
        role: "streamer",
        twitchChannel: "grib_lab_tv",
        twitchConnected: true,
        daConnected: true,
      })
      .returning();
    demo = inserted[0];
  }
  if (!demo) return;

  // --- Effect catalog ------------------------------------------------------
  const codeToEffectId = new Map<string, string>();
  for (const def of DEFAULT_EFFECTS) {
    const existing = await db.query.effects.findFirst({ where: eq(effects.code, def.code) });
    if (existing) {
      codeToEffectId.set(def.code, existing.id);
      continue;
    }
    const row = await db
      .insert(effects)
      .values({
        code: def.code,
        label: def.label,
        description: def.description,
        icon: def.icon,
        source: def.source,
        minAmount: def.minAmount,
        cooldownSeconds: def.cooldownSeconds,
        sortOrder: def.sortOrder,
        deltas: def.deltas,
        special: def.special ?? null,
        enabled: true,
      })
      .returning();
    if (row[0]) codeToEffectId.set(def.code, row[0].id);
  }

  // --- Settings ------------------------------------------------------------
  const settingsRow = await db.query.appSettings.findFirst({ where: eq(appSettings.id, 1) });
  if (!settingsRow) {
    await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  }

  // --- Mushrooms -----------------------------------------------------------
  // Демо-цель эфира: прогресс считается из уже засеянных донатов и команд.
  const existingGoals = await db.select().from(streamGoals).limit(1);
  if (existingGoals.length === 0) {
    await db.insert(streamGoals).values({
      title: "Собрать 5000 ₽ на новый SCOBY",
      metric: "donations_sum",
      target: 5000,
      rewardText: "Стример пьёт комбучу на камеру",
      status: "active",
      startedAt: new Date(Date.now() - 3 * 24 * HOUR),
    });
  }

  const existingMushrooms = await db.select().from(mushrooms).limit(1);
  if (existingMushrooms.length === 0) {
    const [babula] = await db
      .insert(mushrooms)
      .values({
        ownerId: demo.id,
        name: "Бабуля",
        teaType: "black",
        liquidColor: "#c07a2c",
        volumeMl: 1500,
        sugarGrams: 96,
        ageDays: 23,
        health: 88,
        growth: 54,
        happiness: 81,
        fermentation: 58,
        stage: "mature",
        mutation: 0,
        isActive: true,
        isPublic: true,
        tagline: "Бабушка всех SCOBY",
        jarShape: "classic",
        scobyTone: "cream",
        eyeStyle: "dot",
        accessory: "glasses",
        pattern: "rings",
        fizz: 5,
        notes: "Главная звезда канала. Любит Моцарта и долгие разговоры про брожение.",
        lastTickAt: new Date(),
      })
      .returning();

    await db.insert(mushrooms).values([
      {
        ownerId: demo.id,
        name: "Зелёный Дракон",
        teaType: "green",
        liquidColor: "#b09d3e",
        volumeMl: 1000,
        sugarGrams: 70,
        ageDays: 6,
        health: 80,
        growth: 24,
        happiness: 66,
        fermentation: 31,
        stage: "young",
        mutation: 0,
        isActive: false,
        isPublic: true,
        tagline: "Зелёный и дерзкий",
        jarShape: "flask",
        scobyTone: "mint",
        eyeStyle: "sparkle",
        accessory: "flower",
        pattern: "stars",
        fizz: 7,
        notes: "Эксперимент с зелёным чаем. Пахнет яблоками и летом.",
        lastTickAt: new Date(),
      },
      {
        ownerId: demo.id,
        name: "Каркаде-Феникс",
        teaType: "hibiscus",
        liquidColor: "#cf3f63",
        volumeMl: 2000,
        sugarGrams: 140,
        ageDays: 142,
        health: 96,
        growth: 94,
        happiness: 95,
        fermentation: 87,
        stage: "mythic",
        mutation: 3,
        isActive: false,
        isPublic: true,
        tagline: "Его Величество SCOBY",
        jarShape: "round",
        scobyTone: "honey",
        eyeStyle: "star",
        accessory: "bow",
        pattern: "stripes",
        fizz: 9,
        notes: "Легендарный SCOBY: пережил три переезда, холодильник и один неудачный отпуск.",
        lastTickAt: new Date(),
      },
    ]);

    // --- Stream history for the active mushroom ----------------------------
    if (babula) {
      type SeedEvent = {
        minsAgo: number;
        source: "channel_points" | "donation_alerts" | "web";
        actor: string;
        code: string;
        label: string;
        message?: string;
        amount?: number;
        deltas?: Record<string, number>;
        reaction?: string;
      };

      const seedEvents: SeedEvent[] = [
        { minsAgo: 60 * 26, source: "channel_points", actor: "kefir_lovers", code: "pet", label: "Награда: погладить гриб", message: "Награда за баллы канала: погладить гриб", deltas: { happiness: 9, health: 1 }, reaction: "Ммм… моя студенистая макушка обожает поглаживания." },
        { minsAgo: 60 * 25, source: "channel_points", actor: "BrewMaster42", code: "feed_tea", label: "Награда: подлить чая", message: "Награда за баллы канала: подлить чая", deltas: { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5 }, reaction: "Буль-буль… свежий чаёк!" },
        { minsAgo: 60 * 22, source: "donation_alerts", actor: "Николай", code: "big_feed", label: "Большая подача", amount: 150, message: "На развитие грибной империи!", deltas: { sugarGrams: 22, health: 6, happiness: 9, fermentation: 9, growth: 2 }, reaction: "Ого, щедрая подача! Целая грибная пирушка!" },
        { minsAgo: 60 * 20, source: "channel_points", actor: "scoby_fan", code: "talk", label: "Награда: поговорить с грибом", message: "Награда за баллы канала: поговорить с грибом", deltas: { happiness: 6, growth: 1 }, reaction: "Привет-привет! Я тут брожу помаленьку." },
        { minsAgo: 60 * 9, source: "channel_points", actor: "ferment_goddess", code: "sing", label: "Награда: спеть грибу", message: "Награда за баллы канала: спеть грибу", deltas: { happiness: 12, growth: 1, health: 1 }, reaction: "Буль-буль-буль! Это мой оперный этюд пузырьков." },
        { minsAgo: 60 * 8, source: "channel_points", actor: "kefir_tyrannosaurus", code: "shake", label: "Награда: потрясти банку", message: "Награда за баллы канала: потрясти банку", deltas: { happiness: 3, fermentation: 8, health: -2 }, reaction: "ЭЙ! Мои споры не готовы к таким горкам!" },
        { minsAgo: 60 * 5, source: "donation_alerts", actor: "Аноним", code: "donation_boost", label: "Донат-поддержка", amount: 50, message: "Бабуля, держи сахарок", deltas: { happiness: 7, fermentation: 5, health: 2, sugarGrams: 8 }, reaction: "Донат?! Для меня?! Я пускаю счастливые пузыри!" },
        { minsAgo: 42, source: "channel_points", actor: "tea_witch", code: "add_sugar", label: "Награда: добавить сахар", message: "Награда за баллы канала: добавить сахар", deltas: { sugarGrams: 14, fermentation: 5, happiness: 2, health: -1 }, reaction: "Са-а-ахар! Мои дрожжи устраивают праздник." },
        { minsAgo: 31, source: "channel_points", actor: "bubbles_everywhere", code: "pet", label: "Награда: погладить гриб", message: "Награда за баллы канала: погладить гриб", deltas: { happiness: 9, health: 1 }, reaction: "Так приятно… еще разок?" },
        { minsAgo: 24, source: "donation_alerts", actor: "KombuchaKing", code: "super_feed", label: "Царская подача", amount: 500, message: "Сделай Бабуле царскую подачу 👑", deltas: { sugarGrams: 45, health: 11, happiness: 14, fermentation: 16, growth: 5 }, reaction: "ЦАРСКИЙ ПИР! Мои колонии салютуют пузырьками!" },
        { minsAgo: 15, source: "channel_points", actor: "night_viewer_77", code: "feed_tea", label: "Награда: подлить чая", message: "Награда за баллы канала: подлить чая", deltas: { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5 }, reaction: "Аромат заварки… мои грибные нейроны ликуют." },
        { minsAgo: 6, source: "channel_points", actor: "mod_alisa", code: "pet", label: "Награда: погладить гриб", message: "Награда за баллы канала: Бабуля сегодня прекрасна", deltas: { happiness: 9, health: 1 }, reaction: "Я аж забурчал от удовольствия. Буль!" },
        { minsAgo: 2, source: "donation_alerts", actor: "МистерПузырь", code: "mythic_mutate", label: "Мифическая мутация", amount: 1500, message: "МУТИРУЙ! Хочу легенду чата", deltas: { health: 16, happiness: 22, fermentation: 22, growth: 14, sugarGrams: 60 }, reaction: "МУ-ТА-ЦИ-Я!!! Моя форма меняется, я ощущаю ВЕЧНОСТЬ!" },
      ];

      for (const se of seedEvents) {
        const createdAt = new Date(Date.now() - se.minsAgo * MIN);
        const [eventRow] = await db
          .insert(influenceEvents)
          .values({
            mushroomId: babula.id,
            userId: demo.id,
            effectId: codeToEffectId.get(se.code) ?? null,
            source: se.source,
            actorName: se.actor,
            effectCode: se.code,
            effectLabel: se.label,
            message: se.message ?? null,
            amount: se.amount ?? null,
            currency: "RUB",
            deltas: se.deltas ?? {},
            reaction: se.reaction ?? null,
            createdAt,
          })
          .returning();

        if (se.source === "donation_alerts" && eventRow && se.amount) {
          await db.insert(donations).values({
            eventId: eventRow.id,
            externalId: `da-seed-${se.minsAgo}`,
            ownerId: demo.id,
            donorName: se.actor,
            amount: se.amount,
            currency: "RUB",
            message: se.message ?? null,
            source: "donation_alerts",
            status: "applied",
            createdAt,
          });
        }
      }
    }
  }
}
