import { NextResponse } from "next/server";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  donations,
  effects,
  influenceEvents,
  mushrooms,
  type AppSettingsRow,
  type EffectRow,
  type InfluenceEventRow,
  type MushroomRow,
} from "@/db/schema";
import { ensureSeed } from "./seed";
import { donationStats } from "./donations-stats";
import { refreshGoals } from "./goals";
import { memoryOf, rememberActor } from "./memory";
import { notifyTelegram } from "./telegram";
import { normalizeSoundSettings } from "./sound";
import {
  AILMENT_META,
  CARE_CODES,
  COMMAND_ALIASES,
  ailmentsOf,
  DEFAULT_EFFECTS,
  buildHelpText,
  applyDeltas,
  applyTick,
  clamp,
  effectForAmount,
  moodOf,
  mutateAppearance,
  neglectHours,
  parseChat,
  parseGrowthLog,
  parseRenameAnywhere,
  petVitalsOf,
  reactionFor,
  isSpore,
  stageMeta,
  isLiveNow,
  withGrowthPoint,
  type EffectDTO,
  type EventDTO,
  type MushroomDTO,
  type SettingsDTO,
} from "./game";

// ===========================================================================
// HTTP helpers
// ===========================================================================
export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function apiError(status: number, error: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...extra }, { status });
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function str(v: unknown, fallback = ""): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return fallback;
}

export function intClamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export { donationStats, refreshGoals };

// ===========================================================================
// DTO mappers
// ===========================================================================
export function toMushroomDTO(m: MushroomRow): MushroomDTO {
  const vitals = petVitalsOf(m);
  return {
    id: m.id,
    ownerId: m.ownerId,
    name: m.name,
    teaType: m.teaType,
    liquidColor: m.liquidColor,
    volumeMl: m.volumeMl,
    sugarGrams: m.sugarGrams,
    ageDays: Math.round(vitals.ageDays),
    health: m.health,
    growth: m.growth,
    happiness: m.happiness,
    fermentation: m.fermentation,
    toxicity: m.toxicity ?? 0,
    mood: moodOf(m),
    neglected: neglectHours(m.lastCareAt) > 6,
    stage: vitals.stage,
    cleanliness: vitals.cleanliness,
    energy: vitals.energy,
    sleeping: vitals.sleeping,
    hatchedAt: m.hatchedAt ? m.hatchedAt.toISOString() : null,
    hatchAt: m.hatchAt ? m.hatchAt.toISOString() : null,
    hatchProgress: Math.round(vitals.hatchProgress * 100) / 100,
    ageHours: Math.round(vitals.ageDays * 24 * 10) / 10,
    lifePhase: vitals.phase,
    satiety: vitals.satiety,
    ailments: vitals.ailments,
    mutation: m.mutation,
    isActive: m.isActive,
    isPublic: m.isPublic,
    tagline: m.tagline ?? "",
    jarShape: m.jarShape ?? "classic",
    scobyTone: m.scobyTone ?? "cream",
    eyeStyle: m.eyeStyle ?? "dot",
    accessory: m.accessory ?? "none",
    pattern: m.pattern ?? "plain",
    fizz: m.fizz ?? 5,
    art: m.art ?? "real",
    neonAccent: m.neonAccent ?? "cyan",
    neonScan: m.neonScan ?? true,
    pixelPalette: m.pixelPalette ?? "modern",
    growthLog: parseGrowthLog(m.growthLog),
    lastCareAt: (m.lastCareAt ?? m.updatedAt).toISOString(),
    notes: m.notes,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export function toEffectDTO(e: EffectRow): EffectDTO {
  return {
    id: e.id,
    code: e.code,
    label: e.label,
    description: e.description,
    icon: e.icon,
    source: e.source,
    minAmount: e.minAmount,
    cooldownSeconds: e.cooldownSeconds,
    globalCooldownSeconds: e.globalCooldownSeconds ?? 0,
    sortOrder: e.sortOrder,
    deltas: (e.deltas ?? {}) as Record<string, number>,
    special: e.special,
    enabled: e.enabled,
  };
}

export function toEventDTO(e: InfluenceEventRow): EventDTO {
  return {
    id: e.id,
    mushroomId: e.mushroomId,
    userId: e.userId,
    effectId: e.effectId,
    source: e.source,
    actorName: e.actorName,
    effectCode: e.effectCode,
    effectLabel: e.effectLabel,
    message: e.message,
    amount: e.amount,
    currency: e.currency,
    deltas: (e.deltas ?? {}) as Record<string, number>,
    reaction: e.reaction,
    createdAt: e.createdAt.toISOString(),
  };
}

export function toSettingsDTO(s: AppSettingsRow): SettingsDTO {
  return {
    twitchChannel: s.twitchChannel,
    chatRateLimit: s.chatRateLimit ?? 6,
    donationGoalAmount: s.donationGoalAmount ?? 0,
    donationGoalTitle: s.donationGoalTitle ?? "",
    donationGoalStartedAt: (s.donationGoalStartedAt ?? s.updatedAt ?? new Date()).toISOString(),
    channelRewardsEnabled: Boolean(s.channelRewardsEnabled),
    twitchBotEnabled: s.twitchBotEnabled,
    twitchRelayEnabled: s.twitchRelayEnabled,
    daCurrency: s.daCurrency,
    mutateThreshold: s.mutateThreshold,
    superFeedThreshold: s.superFeedThreshold,
    hasSecret: Boolean(s.daWebhookSecret),
    setupStep: s.setupStep ?? 0,
    setupDone: Boolean(s.setupCompletedAt),
    setupOverlayDone: Boolean(s.setupOverlayDone),
    sound: normalizeSoundSettings((s as { sound?: unknown }).sound),
  };
}

// ===========================================================================
// Queries
// ===========================================================================
export async function getSettingsRow(): Promise<AppSettingsRow> {
  await ensureSeed();
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.id, 1) });
  if (row) return row;
  return {
    id: 1,
    twitchChannel: "grib_lab_tv",
    twitchBotEnabled: true,
    twitchRelayEnabled: false,
    daWebhookSecret: "",
    daCurrency: "RUB",
    mutateThreshold: 1000,
    superFeedThreshold: 300,
    setupStep: 0,
    setupCompletedAt: null,
    setupOverlayDone: false,
    donationWebhookToken: "",
    chatRateLimit: 6,
    donationGoalAmount: 0,
    donationGoalTitle: "",
    donationGoalStartedAt: new Date(),
    channelRewardsEnabled: false,
    channelRewardsLastSyncAt: null,
    sound: {},
    updatedAt: new Date(),
  };
}

export async function getActiveMushroomRow(): Promise<MushroomRow | null> {
  await ensureSeed();
  const active = await db.query.mushrooms.findFirst({
    where: eq(mushrooms.isActive, true),
    orderBy: desc(mushrooms.updatedAt),
  });
  if (active) return active;
  return (await db.query.mushrooms.findFirst({ orderBy: asc(mushrooms.createdAt) })) ?? null;
}

/** Apply elapsed-time fermentation drift and persist it. Mutates the row. */
/** Системная запись в журнал: вылупление, новая стадия, сон. */
async function logSystemEvent(
  mushroomId: string,
  code: string,
  label: string,
  reaction: string,
  deltas: Record<string, number> = {},
  source: InfluenceSource = "system",
): Promise<void> {
  try {
    await db.insert(influenceEvents).values({
      mushroomId,
      source,
      actorName: "Гриб",
      effectCode: code,
      effectLabel: label,
      message: null,
      deltas,
      reaction,
    });
  } catch {
    /* журнал не должен ломать тик */
  }
}

/** Болезни: сравнить с прошлым состоянием и отметить изменения в журнале. */
async function syncAilments(m: MushroomRow): Promise<void> {
  const current = ailmentsOf(m)
    .map((a) => a.id)
    .sort()
    .join(",");
  const previous = m.ailment ?? "";
  if (current === previous) return;
  m.ailment = current;
  await db.update(mushrooms).set({ ailment: current, updatedAt: new Date() }).where(eq(mushrooms.id, m.id));

  if (current && !previous) {
    const first = ailmentsOf(m)[0];
    await logSystemEvent(m.id, "illness", `Заболевание: ${first.label}`, `${first.emoji} ${first.label}: ${first.hint} Лечение: ${AILMENT_META[first.id].cure}`, {
      health: -1,
    });
  } else if (!current && previous) {
    await logSystemEvent(m.id, "recovered", "Гриб вылечился", "✨ Питомец снова здоров: болезни отступили, можно жить дальше.", {
      health: 1,
    });
  } else if (current && previous) {
    const ids = current.split(",");
    const oldIds = previous.split(",");
    const added = ids.filter((id) => !oldIds.includes(id));
    if (added.length > 0) {
      const meta = AILMENT_META[added[0] as keyof typeof AILMENT_META];
      if (meta) {
        await logSystemEvent(m.id, "illness", `Новое заболевание: ${meta.label}`, `${meta.emoji} ${meta.label}: ${meta.hint}`, { health: -1 });
        void notifyTelegram("illness", `${meta.emoji} ${m.name}: ${meta.label}.\n${meta.hint}\nЛечение: ${meta.cure}`);
      }
    }
  }
}

/** Спора вылупляется, когда истекает её таймер (забота его ускоряет). */
async function hatchIfReady(m: MushroomRow): Promise<boolean> {
  if (!m.hatchAt || m.hatchedAt) return false;
  if (Date.now() < new Date(m.hatchAt).getTime()) return false;
  m.hatchAt = null;
  m.hatchedAt = new Date();
  m.stage = "hatchling";
  m.growth = Math.max(m.growth, 0.5);
  await db
    .update(mushrooms)
    .set({ hatchAt: null, hatchedAt: m.hatchedAt, stage: m.stage, growth: m.growth, updatedAt: new Date() })
    .where(eq(mushrooms.id, m.id));
  await logSystemEvent(
    m.id,
    "hatch",
    "Вылупление из споры",
    "Спора треснула — гриб вылупился! Теперь ему нужны чай, сахар и забота. 🐣",
    { growth: 1 },
  );
  void notifyTelegram("hatch", `🐣 ${m.name} вылупился из споры! Пора налить чай и дать сахар.`);
  return true;
}

/** Новая стадия: запись в журнал и уведомление в Telegram (один раз на переход). */
async function announceStageChange(m: MushroomRow, prevStage: string): Promise<void> {
  if (m.stage === prevStage || prevStage === "spore" || m.stage === "spore") return;
  const meta = stageMeta(m.stage);
  await logSystemEvent(m.id, "stage_up", `Новая стадия: ${meta.label}`, `${meta.emoji} Гриб вырос: ${meta.label}. ${meta.hint}`, {
    growth: 1,
  });
  void notifyTelegram("stage", `${meta.emoji} ${m.name}: новая стадия — ${meta.label} (${Math.round(m.growth)}%).\n${meta.hint}`);
}

export async function tickAndPersist(m: MushroomRow): Promise<MushroomRow> {
  const dtSeconds = (Date.now() - new Date(m.lastTickAt).getTime()) / 1000;
  const prevStage = m.stage;
  if (dtSeconds >= 1) {
    // «Эфир» = свежая активность в банке (команды, донаты, эффекты). Вне эфира
    // гриб продолжает расти, но медленнее — чтобы ночью питомец не «убегал».
    const lastActivity = await db
      .select({ createdAt: influenceEvents.createdAt })
      .from(influenceEvents)
      .where(eq(influenceEvents.mushroomId, m.id))
      .orderBy(desc(influenceEvents.createdAt))
      .limit(1);
    const live = isLiveNow(lastActivity[0]?.createdAt ?? null);
    applyTick(m, dtSeconds, { live });
    m.growthLog = JSON.stringify(withGrowthPoint(m.growthLog, m.growth)) as never;
    m.lastTickAt = new Date();
    await db
      .update(mushrooms)
      .set({
        health: m.health,
        growth: m.growth,
        happiness: m.happiness,
        fermentation: m.fermentation,
        sugarGrams: m.sugarGrams,
        volumeMl: m.volumeMl,
        toxicity: m.toxicity ?? 0,
        cleanliness: Math.round(Number(m.cleanliness ?? 80)),
        energy: Math.round(Number(m.energy ?? 80)),
        sleeping: Boolean(m.sleeping),
        stage: m.stage,
        growthLog: String(m.growthLog ?? "[]"),
        lastTickAt: m.lastTickAt,
      })
      .where(eq(mushrooms.id, m.id));
  }
  await hatchIfReady(m);
  await syncAilments(m);
  await announceStageChange(m, prevStage);
  return m;
}

export async function listEventRows(mushroomId?: string | null, limit = 30): Promise<InfluenceEventRow[]> {
  return db
    .select()
    .from(influenceEvents)
    .where(mushroomId ? eq(influenceEvents.mushroomId, mushroomId) : undefined)
    .orderBy(desc(influenceEvents.createdAt))
    .limit(limit);
}

// ===========================================================================
// The influence pipeline — one service for every way viewers touch the mushroom
// ===========================================================================
export type InfluenceSource = "web" | "twitch_chat" | "donation_alerts" | "twitch_pubsub" | "channel_points" | "system";

export type InfluenceInput = {
  mushroomId?: string | null;
  source: InfluenceSource;
  /** Действие самого стримера из пульта: без кулдаунов и антиспама. */
  ownerControl?: boolean;
  actorName?: string | null;
  message?: string | null;
  effectCode?: string | null;
  amount?: number | null;
  currency?: string | null;
  externalId?: string | null;
  userId?: string | null;
};

export type InfluenceResult =
  | { status: number; body: Record<string, unknown> };

export async function applyInfluence(input: InfluenceInput): Promise<InfluenceResult> {
  await ensureSeed();

  // Idempotency: channel-points redemptions and donations both carry an
  // external id, so a redelivery never pokes the mushroom twice.
  if (input.externalId) {
    const seenEvent = await db.query.influenceEvents.findFirst({
      where: eq(influenceEvents.externalId, input.externalId),
    });
    if (seenEvent) {
      return { status: 200, body: { duplicate: true, event: toEventDTO(seenEvent) } };
    }
    const existingDonation = await db.query.donations.findFirst({
      where: eq(donations.externalId, input.externalId),
    });
    if (existingDonation) {
      const ev = existingDonation.eventId
        ? await db.query.influenceEvents.findFirst({ where: eq(influenceEvents.id, existingDonation.eventId) })
        : null;
      return {
        status: 200,
        body: { duplicate: true, event: ev ? toEventDTO(ev) : null, donationId: existingDonation.id },
      };
    }
  }

  // Resolve target mushroom.
  let mushroom: MushroomRow | null = null;
  if (input.mushroomId) {
    mushroom = (await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, input.mushroomId) })) ?? null;
  }
  if (!mushroom) mushroom = await getActiveMushroomRow();
  if (!mushroom) return { status: 404, body: { error: "Гриб ещё не выращен — создайте первого гриба." } };

  await tickAndPersist(mushroom);
  const settings = await getSettingsRow();

  const actorName =
    (input.actorName ?? "").trim().slice(0, 40) ||
    (input.source === "donation_alerts"
      ? "Анонимный донатер"
      : input.source === "channel_points"
        ? "Зритель с баллами"
        : input.source === "twitch_chat" || input.source === "twitch_pubsub"
          ? "Зритель Twitch"
          : "Гость лаборатории");
  const message = (input.message ?? "").trim().slice(0, 500);
  const amount = input.amount && Number.isFinite(input.amount) && input.amount > 0 ? input.amount : null;
  const currency = (input.currency ?? settings.daCurrency ?? "RUB").slice(0, 8);

  // --- Resolve which effect this interaction triggers ----------------------
  let code: string;
  let pendingRename: string | null = null;

  if (input.effectCode) {
    code = input.effectCode;
  } else if (input.source === "donation_alerts" && amount !== null) {
    code = effectForAmount(
      amount,
      { mutate: settings.mutateThreshold, superFeed: settings.superFeedThreshold },
      { toxic: moodOf(mushroom) === "toxic" },
    );
  } else {
    const parsed = parseChat(message);
    if (parsed.kind === "effect") code = parsed.code;
    else if (parsed.kind === "rename") {
      code = "rename";
      pendingRename = parsed.name;
    } else if (parsed.kind === "help") code = "help";
    else if (parsed.kind === "cooldowns") code = "cooldowns";
    else code = "chat";
  }

  // Donation messages may also contain !имя NewName.
  if (input.source === "donation_alerts") {
    const renamed = parseRenameAnywhere(message);
    if (renamed) pendingRename = renamed;
  }

  const effectRow: EffectRow | null =
    (await db.query.effects.findFirst({ where: eq(effects.code, code) })) ?? null;
  const effectDef = DEFAULT_EFFECTS.find((d) => d.code === code);
  const passive = code === "chat" || code === "help" || code === "rename" || code === "cooldowns";
  const deltas: Record<string, number> = passive
    ? {}
    : { ...((effectRow?.deltas ?? effectDef?.deltas ?? {}) as Record<string, number>) };
  const label =
    code === "chat"
      ? input.source === "twitch_chat" || input.source === "twitch_pubsub"
        ? "Сообщение Twitch-чата"
        : "Сообщение в лаборатории"
      : code === "help"
        ? "Список команд"
        : code === "cooldowns"
          ? "Проверка кулдаунов"
          : code === "rename"
            ? "Переименование гриба"
            : (effectRow?.label ?? effectDef?.label ?? code);
  const special = effectRow?.special ?? effectDef?.special ?? null;
  const cooldown = effectRow?.cooldownSeconds ?? effectDef?.cooldownSeconds ?? 0;
  const globalCooldown = effectRow?.globalCooldownSeconds ?? 0;

  const isPaid =
    (input.source === "donation_alerts" && amount !== null) ||
    input.source === "channel_points" ||
    input.source === "twitch_pubsub";

  // --- Command cooldowns: per viewer + shared across the channel -----------
  if (!isPaid && !passive && !input.ownerControl) {
    const now = Date.now();
    const rows = await db
      .select({ createdAt: influenceEvents.createdAt, actorName: influenceEvents.actorName })
      .from(influenceEvents)
      .where(
        and(
          eq(influenceEvents.mushroomId, mushroom.id),
          eq(influenceEvents.effectCode, code),
          gt(influenceEvents.createdAt, new Date(now - Math.max(cooldown, globalCooldown) * 1000)),
        ),
      );

    if (cooldown > 0) {
      const mine = rows
        .filter((r) => r.actorName === actorName)
        .map((r) => new Date(r.createdAt).getTime())
        .sort((a, b) => b - a)[0];
      if (mine) {
        const left = Math.max(1, Math.ceil((mine + cooldown * 1000 - now) / 1000));
        return {
          status: 429,
          body: {
            error: "cooldown",
            scope: "user",
            retryAfter: left,
            message: `Кулдаун команды: подожди ещё ${left} с.`,
          },
        };
      }
    }

    if (globalCooldown > 0 && rows.length > 0) {
      const last = Math.max(...rows.map((r) => new Date(r.createdAt).getTime()));
      const left = Math.max(1, Math.ceil((last + globalCooldown * 1000 - now) / 1000));
      return {
        status: 429,
        body: {
          error: "cooldown",
          scope: "channel",
          retryAfter: left,
          message: `Команда на общем кулдауне: ${left} с.`,
        },
      };
    }

    // Anti-spam: at most N commands per minute from one viewer.
    const limit = settings.chatRateLimit ?? 0;
    if (limit > 0) {
      const minuteAgo = new Date(now - 60_000);
      const recent = await db
        .select({ id: influenceEvents.id })
        .from(influenceEvents)
        .where(
          and(
            eq(influenceEvents.mushroomId, mushroom.id),
            eq(influenceEvents.actorName, actorName),
            gt(influenceEvents.createdAt, minuteAgo),
          ),
        );
      if (recent.length >= limit) {
        return {
          status: 429,
          body: {
            error: "rate_limited",
            retryAfter: 60,
            message: `Лимит ${limit} команд в минуту. Гриб остывает, попробуй чуть позже.`,
          },
        };
      }
    }
  }

  // --- Streak bonus: the third action in a minute hits harder --------------
  let streakNote = "";
  if (!passive) {
    const recentMine = await db
      .select({ id: influenceEvents.id })
      .from(influenceEvents)
      .where(
        and(
          eq(influenceEvents.mushroomId, mushroom.id),
          eq(influenceEvents.actorName, actorName),
          gt(influenceEvents.createdAt, new Date(Date.now() - 60_000)),
        ),
      );
    if (recentMine.length >= 2) {
      deltas.happiness = (deltas.happiness ?? 0) + 2;
      deltas.growth = (deltas.growth ?? 0) + 1;
      streakNote = ` Серия x${recentMine.length + 1} — гриб в восторге от внимания!`;
    }
  }

  // `!кд` — tell the viewer exactly what is on cooldown right now.
  if (code === "cooldowns") {
    const now = Date.now();
    const rows = await db
      .select({ effectCode: influenceEvents.effectCode, actorName: influenceEvents.actorName, createdAt: influenceEvents.createdAt })
      .from(influenceEvents)
      .where(
        and(
          eq(influenceEvents.mushroomId, mushroom.id),
          eq(influenceEvents.actorName, actorName),
          gt(influenceEvents.createdAt, new Date(now - 120_000)),
        ),
      );
    const active = (await db.query.effects.findMany({ where: eq(effects.enabled, true) }))
      .filter((e) => e.cooldownSeconds > 0)
      .map((e) => {
        const last = rows
          .filter((r) => r.effectCode === e.code)
          .map((r) => new Date(r.createdAt).getTime())
          .sort((a, b) => b - a)[0];
        if (!last) return null;
        const left = Math.ceil((last + e.cooldownSeconds * 1000 - now) / 1000);
        return left > 0 ? `${COMMAND_ALIASES[e.code]?.[0] ?? `!${e.code}`}: ${left} с` : null;
      })
      .filter(Boolean);

    const line =
      active.length > 0
        ? `Кулдауны сейчас: ${active.join(", ")}. Напоминаю: ${buildHelpText(await db.query.effects.findMany({ where: eq(effects.enabled, true) }))}`
        : "Все команды готовы — гриб заждался внимания!";

    return {
      status: 200,
      body: { reaction: line, command: "cooldowns" },
    };
  }

  // --- Apply state changes -------------------------------------------------
  // Скачок от эффекта может перевести гриба на новую стадию — запомним, с чего начали,
  // чтобы объявить переход так же, как это делает тик.
  const stageBeforeDeltas = mushroom.stage;
  applyDeltas(mushroom, deltas);
  if (special === "mutate") {
    mutateAppearance(mushroom);
  }
  // Мытьё снимает грязь даже у эффектов, сохранённых до появления чистоты.
  if (code === "wash") {
    mushroom.cleanliness = Math.round(clamp(Number(mushroom.cleanliness ?? 80) + 40, 0, 100));
  }
  if (special === "sleep") {
    mushroom.sleeping = true;
  }
  if (special === "wake") {
    mushroom.sleeping = false;
  }

  // Забота греет спору: каждое действие срезает часть таймера вылупления.
  if (isSpore(mushroom) && (CARE_CODES.includes(code) || isPaid)) {
    const left = Math.max(0, new Date(mushroom.hatchAt as Date).getTime() - Date.now());
    const next = Date.now() + Math.max(8_000, left * 0.4);
    mushroom.hatchAt = new Date(next);
  }

  // Combo donations: big tips chain a few free effects on top of the main one.
  let comboNote = "";
  if (special === "combo") {
    const catalog = await db.query.effects.findMany({ where: eq(effects.enabled, true) });
    const pool = catalog.filter((e) => e.source === "free");
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    for (const extra of picks) {
      applyDeltas(mushroom, extra.deltas as Record<string, number>);
    }
    if (picks.length) comboNote = ` Комбо-бонус: ${picks.map((p) => p.label.toLowerCase()).join(", ")}.`;
  }

  if (pendingRename) {
    mushroom.name = pendingRename.slice(0, 60);
  }

  // Care actions reset the neglect clock and calm the culture down.
  const cares = CARE_CODES.includes(code) || isPaid;
  if (cares) mushroom.lastCareAt = new Date();

  // Память о зрителе: питомец помнит, кто его лечил, а кто травил.
  const memory =
    input.source === "system" || input.ownerControl ? null : await memoryOf(mushroom.id, actorName);

  const helpCatalog = code === "help" ? await db.query.effects.findMany({ where: eq(effects.enabled, true) }) : null;
  let reaction =
    code === "help" && helpCatalog
      ? buildHelpText(helpCatalog)
      : reactionFor(code, {
          name: mushroom.name,
          mood: moodOf(mushroom),
          stage: mushroom.stage,
          actor: actorName,
          memory,
        });
  reaction += comboNote + streakNote;
  if (pendingRename && code !== "rename") {
    reaction += ` Кстати, новое имя — «${mushroom.name}».`;
  }

  await db
    .update(mushrooms)
    .set({
      name: mushroom.name,
      liquidColor: mushroom.liquidColor,
      health: mushroom.health,
      growth: mushroom.growth,
      happiness: mushroom.happiness,
      fermentation: mushroom.fermentation,
      sugarGrams: mushroom.sugarGrams,
      volumeMl: mushroom.volumeMl,
      toxicity: mushroom.toxicity ?? 0,
      cleanliness: Math.round(Number(mushroom.cleanliness ?? 80)),
      energy: Math.round(Number(mushroom.energy ?? 80)),
      sleeping: Boolean(mushroom.sleeping),
      hatchAt: mushroom.hatchAt ?? null,
      hatchedAt: mushroom.hatchedAt ?? null,
      stage: mushroom.stage,
      mutation: mushroom.mutation,
      lastCareAt: mushroom.lastCareAt,
      updatedAt: new Date(),
    })
    .where(eq(mushrooms.id, mushroom.id));

  await hatchIfReady(mushroom);
  await syncAilments(mushroom);
  await announceStageChange(mushroom, stageBeforeDeltas);

  const [eventRow] = await db
    .insert(influenceEvents)
    .values({
      mushroomId: mushroom.id,
      userId: input.userId ?? null,
      effectId: effectRow?.id ?? null,
      source: input.source,
      actorName,
      effectCode: code,
      effectLabel: label,
      message: message || null,
      amount,
      currency,
      deltas,
      reaction,
      externalId: input.externalId ?? null,
    })
    .returning();

  // Долгая память: забота и пакости зрителей записываются на конкретное имя.
  if (input.source !== "system" && !input.ownerControl) {
    const kindness = code === "heal" ? 2 : CARE_CODES.includes(code) ? 1 : 0;
    const harm = code === "toxin" ? 2 : code === "shake" ? 1 : 0;
    if (kindness > 0 || harm > 0) void rememberActor(mushroom.id, actorName, { kindness, harm });
  }

  // Цели эфира пересчитываются из журнала — счётчики не разъезжаются.
  void refreshGoals();

  // --- Persist the normalized donation ------------------------------------
  let donationId: string | null = null;
  if (isPaid && eventRow) {
    try {
      const [donationRow] = await db
        .insert(donations)
        .values({
          eventId: eventRow.id,
          externalId: input.externalId ?? null,
          ownerId: mushroom.ownerId,
          donorName: actorName,
          amount: amount as number,
          currency,
          message: message || null,
          source: input.source === "twitch_pubsub" ? "twitch_bits" : "donation_alerts",
          status: "applied",
        })
        .returning();
      donationId = donationRow?.id ?? null;
    } catch (err) {
      // Unique violation on externalId — redelivery raced us; the pre-check handles normal retries.
      console.warn("[applyInfluence] donation insert skipped:", (err as { code?: string })?.code);
    }
  }

  return {
    status: 200,
    body: {
      mushroom: toMushroomDTO(mushroom),
      event: eventRow ? toEventDTO(eventRow) : null,
      donationId,
      reaction,
    },
  };
}
