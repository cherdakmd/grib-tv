import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import {
  appSettings,
  channelRewards,
  donations,
  effects,
  influenceEvents,
  mushrooms,
  streamGoals,
} from "@/db/schema";
import { normalizeLook, parseGrowthLog } from "./game";
import { normalizeSoundSettings } from "./sound";
import { normalizeSpeechSettings, publicSpeechSettings } from "./speech";
import { ensureSeed } from "./seed";

// ===========================================================================
// backup.ts — резервная копия локальной базы.
//
// Десктопная версия хранит всё на компьютере стримера (PGlite), поэтому
// экспорт/импорт — не «фича для галочки», а страховка от переустановки.
// Секреты (пароли приложений, токены интеграций) в файл НЕ попадают.
// ===========================================================================

export const BACKUP_FORMAT = 1;
export const BACKUP_APP = "grib-tv";
const MAX_EVENTS = 20_000;

export type BackupPayload = {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  counts: Record<string, number>;
  settings: Record<string, unknown> | null;
  effects: unknown[];
  mushrooms: unknown[];
  events: unknown[];
  donations: unknown[];
  goals: unknown[];
  channelRewards: unknown[];
};

export async function createBackup(): Promise<BackupPayload> {
  await ensureSchema();
  const [settingsRow, effectRows, mushroomRows, eventRows, donationRows, goalRows, rewardRows] = await Promise.all([
    db.query.appSettings.findFirst(),
    db.select().from(effects),
    db.select().from(mushrooms),
    db.select().from(influenceEvents).limit(MAX_EVENTS),
    db.select().from(donations).limit(MAX_EVENTS),
    db.select().from(streamGoals),
    db.select().from(channelRewards),
  ]);

  const settings = settingsRow
    ? {
        twitchChannel: settingsRow.twitchChannel,
        daCurrency: settingsRow.daCurrency,
        mutateThreshold: settingsRow.mutateThreshold,
        superFeedThreshold: settingsRow.superFeedThreshold,
        chatRateLimit: settingsRow.chatRateLimit,
        donationGoalAmount: settingsRow.donationGoalAmount,
        donationGoalTitle: settingsRow.donationGoalTitle,
        donationGoalStartedAt: settingsRow.donationGoalStartedAt,
        // Звук и голос тоже часть настройки: без них после переустановки
        // приходится заново выбирать голос и вписывать ключ ИИ. Ключ в копию
        // не попадает — publicSpeechSettings() его вырезает.
        sound: normalizeSoundSettings((settingsRow as { sound?: unknown }).sound),
        speech: publicSpeechSettings(normalizeSpeechSettings((settingsRow as { speech?: unknown }).speech)),
      }
    : null;

  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    counts: {
      effects: effectRows.length,
      mushrooms: mushroomRows.length,
      events: eventRows.length,
      donations: donationRows.length,
      goals: goalRows.length,
      channelRewards: rewardRows.length,
    },
    settings,
    effects: effectRows,
    mushrooms: mushroomRows,
    events: eventRows,
    donations: donationRows,
    goals: goalRows,
    channelRewards: rewardRows,
  };
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value.filter((v) => v && typeof v === "object") as Record<string, unknown>[]) : [];
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d : null;
}

export type RestoreResult = {
  ok: boolean;
  error?: string;
  restored?: Record<string, number>;
};

/** Полная замена данных из файла бэкапа. Опасная операция — вызывается с подтверждением. */
export async function restoreBackup(raw: unknown): Promise<RestoreResult> {
  const payload = raw as Partial<BackupPayload> | null;
  if (!payload || payload.app !== BACKUP_APP || Number(payload.format) !== BACKUP_FORMAT) {
    return { ok: false, error: "Это не файл резервной копии Гриб.TV (или версия формата не совпадает)." };
  }

  const effectRows = asArray(payload.effects);
  const mushroomRows = asArray(payload.mushrooms);
  const eventRows = asArray(payload.events);
  const donationRows = asArray(payload.donations);
  const goalRows = asArray(payload.goals);
  const rewardRows = asArray(payload.channelRewards);

  if (mushroomRows.length === 0 || effectRows.length === 0) {
    return { ok: false, error: "В копии нет грибов или эффектов — восстанавливать нечего." };
  }

  await ensureSchema();

  // Порядок важен: сначала события и донаты (FK на грибы/эффекты), потом сами грибы.
  await db.delete(donations);
  await db.delete(influenceEvents);
  await db.delete(channelRewards);
  await db.delete(streamGoals);
  await db.delete(mushrooms);
  await db.delete(effects);

  for (const row of effectRows) {
    const [inserted] = await db
      .insert(effects)
      .values({
        id: String(row.id),
        code: String(row.code ?? "").slice(0, 40),
        label: String(row.label ?? "Эффект").slice(0, 60),
        description: String(row.description ?? "").slice(0, 220),
        icon: String(row.icon ?? "Sparkles"),
        source: row.source === "donation" ? "donation" : "free",
        minAmount: Number(row.minAmount ?? 0),
        cooldownSeconds: Number(row.cooldownSeconds ?? 3),
        globalCooldownSeconds: Number(row.globalCooldownSeconds ?? 0),
        sortOrder: Number(row.sortOrder ?? 100),
        deltas: (row.deltas as Record<string, number>) ?? {},
        special: row.special ? String(row.special) : null,
        enabled: row.enabled === undefined ? true : Boolean(row.enabled),
        createdAt: toDate(row.createdAt) ?? new Date(),
        updatedAt: toDate(row.updatedAt) ?? new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: effects.id });
    if (!inserted) {
      // Конфликт по коду эффекта — пропускаем дубль, но не роняем восстановление.
      continue;
    }
  }

  let mushroomsRestored = 0;
  for (const row of mushroomRows) {
    const [inserted] = await db
      .insert(mushrooms)
      .values({
        id: String(row.id),
        ownerId: null,
        name: String(row.name ?? "Гриб").slice(0, 60),
        teaType: String(row.teaType ?? "black"),
        liquidColor: String(row.liquidColor ?? "#c07a2c"),
        volumeMl: Number(row.volumeMl ?? 1200),
        sugarGrams: Number(row.sugarGrams ?? 90),
        ageDays: Number(row.ageDays ?? 0),
        health: Number(row.health ?? 80),
        growth: Number(row.growth ?? 40),
        happiness: Number(row.happiness ?? 60),
        fermentation: Number(row.fermentation ?? 40),
        toxicity: Number(row.toxicity ?? 0),
        stage: String(row.stage ?? "jar"),
        mutation: Number(row.mutation ?? 0),
        isActive: Boolean(row.isActive),
        isPublic: row.isPublic === undefined ? true : Boolean(row.isPublic),
        tagline: String(row.tagline ?? ""),
        jarShape: String(row.jarShape ?? "classic"),
        scobyTone: String(row.scobyTone ?? "cream"),
        eyeStyle: String(row.eyeStyle ?? "dot"),
        accessory: String(row.accessory ?? "none"),
        pattern: String(row.pattern ?? "plain"),
        fizz: Number(row.fizz ?? 5),
        // любое известное оформление переживает бэкап; мусор сводим к "real"
        art: normalizeLook({ art: typeof row.art === "string" ? row.art : undefined }).art,
        neonAccent: normalizeLook({ neonAccent: typeof row.neonAccent === "string" ? row.neonAccent : undefined }).neonAccent,
        neonScan: typeof row.neonScan === "boolean" ? row.neonScan : true,
        pixelPalette: normalizeLook({ pixelPalette: typeof row.pixelPalette === "string" ? row.pixelPalette : undefined }).pixelPalette,
        growthLog: JSON.stringify(parseGrowthLog(row.growthLog)),
        notes: row.notes ? String(row.notes).slice(0, 500) : null,
        lastTickAt: toDate(row.lastTickAt) ?? new Date(),
        lastCareAt: toDate(row.lastCareAt) ?? new Date(),
        createdAt: toDate(row.createdAt) ?? new Date(),
        updatedAt: toDate(row.updatedAt) ?? new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: mushrooms.id });
    if (inserted) mushroomsRestored += 1;
  }

  const validMushroomIds = new Set((await db.select({ id: mushrooms.id }).from(mushrooms)).map((r) => r.id));
  const validEffectIds = new Set((await db.select({ id: effects.id }).from(effects)).map((r) => r.id));

  let eventsRestored = 0;
  for (const row of eventRows) {
    if (!validMushroomIds.has(String(row.mushroomId))) continue;
    await db
      .insert(influenceEvents)
      .values({
        id: String(row.id),
        mushroomId: String(row.mushroomId),
        userId: null,
        effectId: validEffectIds.has(String(row.effectId)) ? String(row.effectId) : null,
        source: String(row.source ?? "web"),
        actorName: String(row.actorName ?? "Зритель").slice(0, 40),
        effectCode: String(row.effectCode ?? "chat"),
        effectLabel: String(row.effectLabel ?? "Событие").slice(0, 80),
        message: row.message ? String(row.message).slice(0, 500) : null,
        amount: row.amount === null || row.amount === undefined ? null : Number(row.amount),
        currency: String(row.currency ?? "RUB").slice(0, 8),
        deltas: (row.deltas as Record<string, number>) ?? {},
        reaction: row.reaction ? String(row.reaction).slice(0, 600) : null,
        externalId: row.externalId ? String(row.externalId) : null,
        createdAt: toDate(row.createdAt) ?? new Date(),
      })
      .onConflictDoNothing();
    eventsRestored += 1;
  }

  let donationsRestored = 0;
  for (const row of donationRows) {
    await db
      .insert(donations)
      .values({
        externalId: row.externalId ? String(row.externalId) : null,
        donorName: String(row.donorName ?? "Аноним").slice(0, 40),
        amount: Number(row.amount ?? 0),
        currency: String(row.currency ?? "RUB").slice(0, 8),
        message: row.message ? String(row.message).slice(0, 500) : null,
        source: String(row.source ?? "donation_alerts"),
        status: String(row.status ?? "applied"),
        createdAt: toDate(row.createdAt) ?? new Date(),
      })
      .onConflictDoNothing();
    donationsRestored += 1;
  }

  for (const row of goalRows) {
    await db.insert(streamGoals).values({
      title: String(row.title ?? "Цель").slice(0, 120),
      metric: String(row.metric ?? "commands"),
      target: Number(row.target ?? 100),
      rewardText: String(row.rewardText ?? "").slice(0, 160),
      status: ["active", "done", "archived"].includes(String(row.status)) ? String(row.status) : "active",
      startedAt: toDate(row.startedAt) ?? new Date(),
      completedAt: toDate(row.completedAt),
    });
  }

  for (const row of rewardRows) {
    await db
      .insert(channelRewards)
      .values({
        effectCode: String(row.effectCode ?? ""),
        twitchRewardId: "",
        title: String(row.title ?? "Награда").slice(0, 45),
        cost: Number(row.cost ?? 500),
        enabled: row.enabled === undefined ? true : Boolean(row.enabled),
        managed: true,
      })
      .onConflictDoNothing();
  }

  const settings = payload.settings as Record<string, unknown> | undefined;
  if (settings) {
    // Ключ ИИ в копии не лежит (его вырезали при экспорте), поэтому при
    // восстановлении оставляем тот, что уже введён на этом компьютере.
    const current = await db.query.appSettings.findFirst();
    const storedSpeech = normalizeSpeechSettings((current as { speech?: unknown } | undefined)?.speech);
    const incomingSpeech = settings.speech && typeof settings.speech === "object" ? normalizeSpeechSettings(settings.speech) : null;
    const keepKey = incomingSpeech ? { ...incomingSpeech, ai: { ...incomingSpeech.ai, key: incomingSpeech.ai.key || storedSpeech.ai.key } } : null;
    const incomingSound = settings.sound && typeof settings.sound === "object" ? normalizeSoundSettings(settings.sound) : null;
    await db
      .update(appSettings)
      .set({
        twitchChannel: String(settings.twitchChannel ?? "grib_lab_tv"),
        daCurrency: String(settings.daCurrency ?? "RUB").slice(0, 8),
        mutateThreshold: Number(settings.mutateThreshold ?? 1000),
        superFeedThreshold: Number(settings.superFeedThreshold ?? 300),
        chatRateLimit: Number(settings.chatRateLimit ?? 6),
        donationGoalAmount: Number(settings.donationGoalAmount ?? 0),
        donationGoalTitle: String(settings.donationGoalTitle ?? "").slice(0, 120),
        donationGoalStartedAt: toDate(settings.donationGoalStartedAt) ?? new Date(),
        ...(incomingSound ? { sound: incomingSound as never } : {}),
        ...(keepKey ? { speech: keepKey as never } : {}),
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1));
  }

  // После импорта добиваем каталог дефолтными эффектами, если их не хватает.
  const globalForSeed = globalThis as typeof globalThis & { __gribSeed?: Promise<void> | null };
  globalForSeed.__gribSeed = null;
  await ensureSeed();

  return {
    ok: true,
    restored: {
      effects: effectRows.length,
      mushrooms: mushroomsRestored,
      events: eventsRestored,
      donations: donationsRestored,
      goals: goalRows.length,
    },
  };
}
