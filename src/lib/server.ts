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
import {
  DEFAULT_EFFECTS,
  applyDeltas,
  applyTick,
  effectForAmount,
  mutateAppearance,
  parseChat,
  parseRenameAnywhere,
  reactionFor,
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

// ===========================================================================
// DTO mappers
// ===========================================================================
export function toMushroomDTO(m: MushroomRow): MushroomDTO {
  return {
    id: m.id,
    ownerId: m.ownerId,
    name: m.name,
    teaType: m.teaType,
    liquidColor: m.liquidColor,
    volumeMl: m.volumeMl,
    sugarGrams: m.sugarGrams,
    ageDays: m.ageDays,
    health: m.health,
    growth: m.growth,
    happiness: m.happiness,
    fermentation: m.fermentation,
    stage: m.stage,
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
    twitchBotEnabled: s.twitchBotEnabled,
    twitchRelayEnabled: s.twitchRelayEnabled,
    daCurrency: s.daCurrency,
    mutateThreshold: s.mutateThreshold,
    superFeedThreshold: s.superFeedThreshold,
    hasSecret: Boolean(s.daWebhookSecret),
    setupStep: s.setupStep ?? 0,
    setupDone: Boolean(s.setupCompletedAt),
    setupOverlayDone: Boolean(s.setupOverlayDone),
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
export async function tickAndPersist(m: MushroomRow): Promise<MushroomRow> {
  const dtSeconds = (Date.now() - new Date(m.lastTickAt).getTime()) / 1000;
  if (dtSeconds >= 1) {
    applyTick(m, dtSeconds);
    m.lastTickAt = new Date();
    await db
      .update(mushrooms)
      .set({
        health: m.health,
        growth: m.growth,
        happiness: m.happiness,
        fermentation: m.fermentation,
        sugarGrams: m.sugarGrams,
        stage: m.stage,
        lastTickAt: m.lastTickAt,
      })
      .where(eq(mushrooms.id, m.id));
  }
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
export type InfluenceSource = "web" | "twitch_chat" | "donation_alerts" | "twitch_pubsub" | "system";

export type InfluenceInput = {
  mushroomId?: string | null;
  source: InfluenceSource;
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

  // Idempotency for DonationAlerts redeliveries.
  if (input.externalId) {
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
    code = effectForAmount(amount, {
      mutate: settings.mutateThreshold,
      superFeed: settings.superFeedThreshold,
    });
  } else {
    const parsed = parseChat(message);
    if (parsed.kind === "effect") code = parsed.code;
    else if (parsed.kind === "rename") {
      code = "rename";
      pendingRename = parsed.name;
    } else if (parsed.kind === "help") code = "help";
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
  const deltas: Record<string, number> =
    code === "chat" || code === "help" || code === "rename"
      ? {}
      : ((effectRow?.deltas ?? effectDef?.deltas ?? {}) as Record<string, number>);
  const label =
    code === "chat"
      ? input.source === "twitch_chat" || input.source === "twitch_pubsub"
        ? "Сообщение Twitch-чата"
        : "Сообщение в лаборатории"
      : code === "help"
        ? "Список команд"
        : code === "rename"
          ? "Переименование гриба"
          : (effectRow?.label ?? effectDef?.label ?? code);
  const special = effectRow?.special ?? effectDef?.special ?? null;
  const cooldown = effectRow?.cooldownSeconds ?? effectDef?.cooldownSeconds ?? 0;

  // --- Server-side cooldown for free chat/web actions ----------------------
  const isPaid = input.source === "donation_alerts" && amount !== null;
  if (!isPaid && cooldown > 0 && code !== "chat" && code !== "help" && code !== "rename") {
    const since = new Date(Date.now() - cooldown * 1000);
    const recent = await db
      .select({ createdAt: influenceEvents.createdAt })
      .from(influenceEvents)
      .where(
        and(
          eq(influenceEvents.mushroomId, mushroom.id),
          eq(influenceEvents.actorName, actorName),
          eq(influenceEvents.effectCode, code),
          gt(influenceEvents.createdAt, since),
        ),
      )
      .limit(1);
    if (recent.length > 0) {
      return {
        status: 429,
        body: { error: "cooldown", retryAfter: cooldown, message: `Гриб ещё переваривает предыдущий эффект: подожди ${cooldown} c.` },
      };
    }
  }

  // --- Apply state changes -------------------------------------------------
  applyDeltas(mushroom, deltas);
  if (special === "mutate") {
    mutateAppearance(mushroom);
  }
  if (pendingRename) {
    mushroom.name = pendingRename.slice(0, 60);
  }

  let reaction = reactionFor(code, { name: mushroom.name });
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
      stage: mushroom.stage,
      mutation: mushroom.mutation,
      updatedAt: new Date(),
    })
    .where(eq(mushrooms.id, mushroom.id));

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
    })
    .returning();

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
