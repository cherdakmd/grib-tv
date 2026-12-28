import { desc, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, channelRewards, donations, mushrooms } from "@/db/schema";
import { ensureSeed } from "./seed";
import { getSettingsRow } from "./server";
import { twitchStatus, type TwitchStatus } from "./integrations/twitch";
import { daStatus, type DaStatus } from "./donationalerts";
import { normalizeOrigin } from "./integrations/apps";
import { getDonationWebhookToken } from "./integrations/donations";
import type { SessionUser } from "./auth";

// ===========================================================================
// setup.ts — the step-by-step installer for the site (/setup).
// Every step is derived from real state, so the wizard always tells the truth:
// «аккаунт есть», «канал подключён», «донаты доходят», «источник в OBS добавлен».
// ===========================================================================

export type SetupStepId = "account" | "mushroom" | "points" | "donations" | "obs";

export type SetupStepView = {
  id: SetupStepId;
  index: number;
  title: string;
  subtitle: string;
  done: boolean;
  optional: boolean;
  action: { href: string; label: string };
};

export type SetupStatus = {
  steps: SetupStepView[];
  completed: boolean;
  currentStep: number;
  completedCount: number;
  percent: number;
  settings: {
    twitchChannel: string;
    setupStep: number;
    setupOverlayDone: boolean;
  };
};

export type SetupSnapshot = {
  status: SetupStatus;
  twitch: TwitchStatus;
  donationalerts: DaStatus;
  webhook: { url: string; token: string } | null;
  mushrooms: Array<{ id: string; name: string; isActive: boolean }>;
  session: SessionUser | null;
};

export function resolveOrigin(origin?: string): string {
  return normalizeOrigin(origin ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export async function getSetupStatus(session: SessionUser | null, origin?: string): Promise<SetupStatus> {
  await ensureSeed();
  const [settings, twitch, da] = await Promise.all([getSettingsRow(), twitchStatus(origin), daStatus(origin)]);

  const [activeMushroom, anyMushroom, genericDonation, rewardRow] = await Promise.all([
    db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) }),
    db.query.mushrooms.findFirst({ orderBy: desc(mushrooms.createdAt) }),
    db.query.donations.findFirst({ where: like(donations.externalId, "gen-%") }),
    db.query.channelRewards.findFirst({ where: eq(channelRewards.enabled, true) }),
  ]);

  const steps: SetupStepView[] = [
    {
      id: "account",
      index: 0,
      title: "Аккаунт стримера",
      subtitle: "Вход или регистрация — настройки, грибы и журнал привязаны к аккаунту.",
      done: Boolean(session),
      optional: false,
      action: { href: session ? "/mushrooms" : "/register?next=/setup", label: session ? "Аккаунт готов" : "Создать аккаунт" },
    },
    {
      id: "mushroom",
      index: 1,
      title: "Живой гриб в эфире",
      subtitle: "Создайте SCOBY в студии и нажмите «В эфир» — его увидит чат и оверлей.",
      done: Boolean(activeMushroom),
      optional: false,
      action: { href: activeMushroom ? `/mushrooms/${activeMushroom.id}/edit` : "/mushrooms/new", label: activeMushroom ? "Открыть редактор" : "Создать гриб" },
    },
    {
      id: "points",
      index: 2,
      title: "Баллы канала",
      subtitle: "Twitch + награды за баллы: зритель выкупает «подкормить гриб» и эффект срабатывает сам.",
      done: Boolean(twitch.connected && settings.channelRewardsEnabled && rewardRow),
      optional: false,
      action: { href: "#step-twitch", label: twitch.connected ? "Настроить награды" : "Подключить Twitch" },
    },
    {
      id: "donations",
      index: 3,
      title: "Донаты",
      subtitle: "DonationAlerts через OAuth или универсальный вебхук — любой донат двигает гриб.",
      done: da.connected || Boolean(genericDonation),
      optional: true,
      action: { href: "#step-donations", label: "Настроить донаты" },
    },
    {
      id: "obs",
      index: 4,
      title: "OBS-оверлей",
      subtitle: "Скопируйте ссылку в Browser Source — банка и алерты лягут поверх игры.",
      done: Boolean(settings.setupOverlayDone),
      optional: false,
      action: { href: "/integrations#obs", label: "Ссылки для OBS" },
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const firstOpen = steps.find((s) => !s.done && !s.optional);
  const currentStep = settings.setupCompletedAt
    ? steps.length - 1
    : Math.min(firstOpen?.index ?? settings.setupStep ?? 0, steps.length - 1);

  return {
    steps,
    completed: Boolean(settings.setupCompletedAt),
    currentStep,
    completedCount,
    percent: Math.round((completedCount / steps.length) * 100),
    settings: {
      twitchChannel: settings.twitchChannel,
      setupStep: settings.setupStep,
      setupOverlayDone: settings.setupOverlayDone,
    },
  };
}

/** Everything the wizard needs in one payload (session required for the token). */
export async function getSetupSnapshot(session: SessionUser | null, origin?: string): Promise<SetupSnapshot> {
  const base = resolveOrigin(origin);
  const [status, twitch, donationalerts, token, rows] = await Promise.all([
    getSetupStatus(session, base),
    twitchStatus(base),
    daStatus(base),
    getDonationWebhookToken(),
    db.query.mushrooms.findMany({ orderBy: desc(mushrooms.isActive), limit: 12 }),
  ]);

  return {
    status,
    twitch,
    donationalerts,
    // The token is a password: it must never be embedded into the HTML of an
    // anonymous visitor, so the snapshot carries it only for the streamer.
    webhook: session ? { url: `${base}/api/webhooks/donations?token=${token}`, token } : null,
    mushrooms: rows.map((m) => ({ id: m.id, name: m.name, isActive: m.isActive })),
    session,
  };
}

export async function markSetup(
  patch: { step?: number; completed?: boolean; overlayDone?: boolean; reset?: boolean },
): Promise<void> {
  await ensureSeed();
  const values: Partial<typeof appSettings.$inferInsert> = { updatedAt: new Date() };

  if (patch.reset) {
    values.setupStep = 0;
    values.setupCompletedAt = null;
    values.setupOverlayDone = false;
  } else {
    // Number("abc") → NaN, а NaN в integer-колонку не влезает: раньше такой
    // запрос падал 500. Некорректный шаг просто игнорируем.
    if (patch.step !== undefined && Number.isFinite(patch.step)) {
      values.setupStep = Math.min(4, Math.max(0, Math.round(patch.step)));
    }
    if (patch.overlayDone !== undefined) values.setupOverlayDone = Boolean(patch.overlayDone);
    if (patch.completed !== undefined) values.setupCompletedAt = patch.completed ? new Date() : null;
  }

  await db.update(appSettings).set(values).where(eq(appSettings.id, 1));
}
