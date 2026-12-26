import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import {
  ArrowLeft,
  Bell,
  DatabaseBackup,
  KeyRound,
  Link2,
  MonitorPlay,
  Radio,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Webhook,
} from "lucide-react";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { toSettingsDTO } from "@/lib/server";
import SettingsForm from "@/components/SettingsForm";
import WebhookTester from "@/components/WebhookTester";
import ObsSources from "@/components/ObsSources";
import ProviderAppCard from "@/components/integrations/ProviderAppCard";
import TwitchCard from "@/components/integrations/TwitchCard";
import DonationsCard from "@/components/integrations/DonationsCard";
import ChannelRewardsCard from "@/components/integrations/ChannelRewardsCard";
import BackupCard from "@/components/BackupCard";
import ConnectionDoctor from "@/components/ConnectionDoctor";
import TelegramCard from "@/components/integrations/TelegramCard";
import { CopyButton } from "@/components/controls";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";
import { daStatus } from "@/lib/donationalerts";
import { donationPollerState, ensureDonationPoller } from "@/lib/donation-poller";
import { ensureRewardPoller } from "@/lib/reward-poller";
import { twitchStatus } from "@/lib/integrations/twitch";
import { getDonationWebhookToken } from "@/lib/integrations/donations";
import { normalizeOrigin } from "@/lib/integrations/apps";
import { getSetupStatus } from "@/lib/setup";
import { telegramStatus } from "@/lib/telegram";

export const metadata: Metadata = { title: "Интеграции" };
export const dynamic = "force-dynamic";

const DA_EXAMPLE = `{
  "id": 30530030,
  "name": "donation",
  "username": "Ivan",
  "message": "Бабуле на сахар!",
  "message_type": "text",
  "amount": 500,
  "currency": "RUB",
  "is_shown": 1,
  "created_at": "2026-01-15 18:42:00"
}`;

const TWITCH_EXAMPLE = `POST /api/integrations/twitch/event
EventSub: channel.channel_points_custom_reward_redemption.add
{
  "subscription": { "type": "channel.channel_points_custom_reward_redemption.add" },
  "event": {
    "user_name": "scoby_fan",
    "reward": { "title": "Гриб.TV: подкормить гриб" },
    "status": "UNFULFILLED"
  }
}`;

const DEFAULT_EXAMPLE = `POST /api/webhooks/donations?token=<ваш_токен>
Content-Type: application/json

{
  "username": "Вася",
  "amount": 300,
  "currency": "RUB",
  "message": "На сахар!",
  "id": "order-42"
}`;

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ da?: string; tw?: string }>;
}) {
  await ensureSeed();
  ensureDonationPoller();
  ensureRewardPoller();
  const session = await getSession();
  const { getSettingsRow } = await import("@/lib/server");
  const settings = await getSettingsRow();
  const settingsDTO = toSettingsDTO(settings);
  const sp = await searchParams;

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const base = normalizeOrigin(`${proto}://${host}`);

  const daAuto = donationPollerState();
  const [twitch, da, setup, webhookToken] = await Promise.all([
    twitchStatus(base),
    daStatus(base),
    getSetupStatus(session, base),
    getDonationWebhookToken(),
  ]);
  const telegram = await telegramStatus();

  const webhook = session ? { url: `${base}/api/webhooks/donations?token=${webhookToken}`, token: webhookToken } : null;
  const daUrl = `${base}/api/webhooks/donationalerts`;
  const twitchUrl = `${base}/api/integrations/twitch/event`;

  const NOTICES: Record<string, { tone: "ok" | "err"; text: string }> = {
    "da:connected": {
      tone: "ok",
      text: "DonationAlerts подключён! Нажмите «Синхронизировать донаты», чтобы подтянуть последние алерты.",
    },
    "da:denied": { tone: "err", text: "Вы отклонили доступ в DonationAlerts — интеграция не подключена." },
    "da:bad_state": { tone: "err", text: "Проверка state не пройдена. Попробуйте подключить DonationAlerts заново." },
    "da:no_code": { tone: "err", text: "DonationAlerts не вернул код авторизации." },
    "da:not_configured": {
      tone: "err",
      text: "Не заданы Client ID и Secret приложения DonationAlerts — заполните карточку «Своё приложение».",
    },
    "da:error": { tone: "err", text: "Не удалось обменять код на токен. Проверьте Client ID/Secret и Redirect URI." },
    "tw:connected": {
      tone: "ok",
      text: "Twitch подключён! Токен обновляется сам — можно создавать награды за баллы.",
    },
    "tw:denied": { tone: "err", text: "Вы отклонили доступ Twitch — подключение не завершено." },
    "tw:bad_state": { tone: "err", text: "Проверка state Twitch не пройдена. Попробуйте подключиться ещё раз." },
    "tw:no_code": { tone: "err", text: "Twitch не вернул код авторизации." },
    "tw:not_configured": { tone: "err", text: "Сначала сохраните Client ID и Secret приложения Twitch." },
    "tw:error": {
      tone: "err",
      text: "Twitch отклонил обмен кода на токен. Проверьте Client ID/Secret и Redirect URI.",
    },
  };
  const notice = (sp.da && NOTICES[`da:${sp.da}`]) || (sp.tw && NOTICES[`tw:${sp.tw}`]) || null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600"
      >
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>
      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
        Twitch · Донаты · OBS
      </p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        Интеграции стрима
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Создайте приложение в консоли Twitch и кабинете DonationAlerts, вставьте Client ID и Secret прямо сюда — без
        редактирования <span className="font-mono text-[0.9em]">.env</span> и перезапуска. Или подключитесь по токену /
        универсальному вебхуку, если своё приложение заводить не хочется.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-tea-700/12 bg-white/70 px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-tea-500/12 text-tea-700">
          <Sparkles size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.82rem] font-extrabold text-tea-950">
            Мастер настройки: {setup.completedCount} из {setup.steps.length} шагов
          </p>
          <div className="mt-1.5 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-tea-700/12">
            <div
              className="h-full rounded-full bg-gradient-to-r from-tea-500 to-leaf"
              style={{ width: `${setup.percent}%` }}
            />
          </div>
        </div>
        <Link
          href="/setup"
          className="rounded-xl bg-tea-950 px-4 py-2 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
        >
          {setup.completed ? "Открыть мастер" : `Продолжить: шаг ${setup.currentStep + 1}`}
        </Link>
      </div>

      {notice && (
        <div
          className={
            notice.tone === "ok"
              ? "pop-in mt-5 rounded-2xl border border-leaf/30 bg-leaf/10 px-4 py-3 text-[0.85rem] font-bold text-[#3f6b28]"
              : "pop-in mt-5 rounded-2xl border border-berry/30 bg-berry/10 px-4 py-3 text-[0.85rem] font-bold text-berry"
          }
        >
          {notice.text}
        </div>
      )}

      {/* ---------------------------------- TWITCH ---------------------------------- */}
      <section id="twitch" className="mt-9 scroll-mt-24">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-twitch to-twitch-deep text-white">
            <TwitchIcon size={20} />
          </span>
          <div>
            <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
              Шаг 1 · Twitch
            </p>
            <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Twitch и баллы канала</h2>
          </div>
          <span
            className={`ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider ${
              twitch.connected ? "bg-leaf/15 text-[#3f6b28]" : "bg-amber-400/20 text-[#9a6a08]"
            }`}
          >
            {twitch.connected ? `токен · @${twitch.login ?? "аккаунт"}` : "нужен токен канала"}
          </span>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <TwitchCard status={twitch} app={twitch.app} authed={Boolean(session)} />
          <ProviderAppCard app={twitch.app} authed={Boolean(session)} />
        </div>
        <div className="mt-4" id="rewards">
          <ChannelRewardsCard authed={Boolean(session)} />
        </div>
      </section>

      {/* --------------------------------- DONATIONS -------------------------------- */}
      <section id="donations" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-donate to-donate-deep text-white">
            <DonationAlertsMark size={22} />
          </span>
          <div>
            <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
              Шаг 2 · Донаты
            </p>
            <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Донаты, которые видно в банке</h2>
          </div>
          <span
            className={`ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider ${
              da.connected ? "bg-leaf/15 text-[#3f6b28]" : "bg-black/10 text-tea-800"
            }`}
          >
            {da.connected ? "OAuth подключён" : "OAuth + вебхук"}
          </span>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <DonationsCard
            status={da}
            auto={daAuto}
            app={da.app}
            authed={Boolean(session)}
            webhook={webhook}
            webhookBase={base}
          />
          <ProviderAppCard app={da.app} authed={Boolean(session)} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="relative overflow-hidden rounded-[1.8rem] bg-gradient-to-br from-[#ff7a4d] via-donate to-[#c22e08] p-5 text-white shadow-soft">
            <div className="flex items-center gap-2.5">
              <Webhook size={18} />
              <h3 className="font-display text-base font-black">Официальный вебхук DonationAlerts</h3>
            </div>
            <p className="mt-2 text-[0.78rem] font-semibold leading-relaxed text-white/85">
              Работает без OAuth и без ключей: вставьте адрес в DonationAlerts (или ретранслятор). Дедупликация по{" "}
              <span className="font-mono">id</span>, секрет — в настройках канала ниже.
            </p>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 ring-1 ring-white/15">
              <Link2 size={14} className="shrink-0 text-[#ffd9c9]" />
              <code className="min-w-0 flex-1 truncate font-mono text-[0.72rem] text-[#ffe9e1]">{daUrl}</code>
              <CopyButton text={daUrl} tone="onDark" />
            </div>
            <WebhookTester kind="da" endpoint="/api/webhooks/donationalerts" />
          </div>

          <div className="relative overflow-hidden rounded-[1.8rem] bg-gradient-to-br from-[#5b21b6] via-twitch-deep to-[#2a1065] p-5 text-white shadow-soft">
            <div className="flex items-center gap-2.5">
              <Radio size={18} />
              <h3 className="font-display text-base font-black">EventSub-колбэк Twitch</h3>
            </div>
            <p className="mt-2 text-[0.78rem] font-semibold leading-relaxed text-white/80">
              Для продакшн-развёртываний: подпишитесь на{" "}
              <span className="font-mono text-[0.86em]">channel.channel_points_custom_reward_redemption.add</span> и укажите
              этот колбэк. Отвечает на challenge; награды за баллы применяются и опросом, так что колбэк не обязателен.
            </p>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 ring-1 ring-white/15">
              <Link2 size={14} className="shrink-0 text-[#c9b2ff]" />
              <code className="min-w-0 flex-1 truncate font-mono text-[0.72rem] text-[#ece4ff]">{twitchUrl}</code>
              <CopyButton text={twitchUrl} tone="onDark" />
            </div>
            <WebhookTester kind="twitch" endpoint="/api/integrations/twitch/event" />
          </div>
        </div>
      </section>

      {/* -------------------------------- DOCTOR ---------------------------------- */}
      <section id="doctor" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-leaf/80 to-tea-600 text-white">
            <Stethoscope size={19} />
          </span>
          <div>
            <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
              Диагностика
            </p>
            <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Дошло ли до гриба?</h2>
          </div>
        </div>
        <div className="mt-4">
          <ConnectionDoctor authed={Boolean(session)} />
        </div>
      </section>

      {/* ------------------------------- уведомления ------------------------------- */}
      <section id="telegram" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[#37aee2] to-[#1e96c8] text-white">
            <Bell size={19} />
          </span>
          <div>
            <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
              Пинг в телефон
            </p>
            <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Уведомления в Telegram</h2>
          </div>
        </div>
        <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/60">
          Не нужно дежурить в дашборде: бот напишет, когда питомец вылупился, сменил стадию или заболел. Настройка — два
          поля и одна кнопка проверки.
        </p>
        <div className="mt-4">
          <TelegramCard initial={telegram} authed={Boolean(session)} />
        </div>
      </section>

      {/* ----------------------------------- OBS ----------------------------------- */}
      <section id="backup" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-tea-700 to-tea-500 text-white">
            <DatabaseBackup size={19} />
          </span>
          <div>
            <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Данные</p>
            <h2 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Резервная копия базы</h2>
          </div>
        </div>
        <div className="mt-4">
          <BackupCard authed={Boolean(session)} />
        </div>
      </section>

      <section id="obs" className="mt-10 scroll-mt-24">
        <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
          Шаг 3 · OBS · Browser Source
        </p>
        <h2 className="mt-2 font-display text-2xl font-black text-tea-950 sm:text-3xl">Оверлеи для эфира</h2>
        <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/60">
          Прозрачные виджеты для OBS: банка с грибом, полосы характеристик, чат-тикер и всплывающие алерты донатов.
          Готовые пресеты, предпросмотр и копирование ссылки — ниже.
        </p>
        <Link
          href="/overlay-studio"
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
        >
          <MonitorPlay size={15} /> Открыть студию оверлея — настроить каждый элемент
        </Link>
        <div className="mt-6">
          <ObsSources />
        </div>
      </section>

      {/* ---------------------------- settings + payloads --------------------------- */}
      <div className="mt-10 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="grib-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2.5 font-display text-xl font-black text-tea-950">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">
              <KeyRound size={19} />
            </span>
            Настройки канала и порогов
          </h2>
          {session ? (
            <div className="mt-6">
              <SettingsForm initial={settingsDTO} />
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-start gap-3 rounded-2xl border border-dashed border-tea-700/25 bg-cream-50/70 p-6">
              <p className="flex items-center gap-2 text-[0.9rem] font-bold text-tea-900/70">
                <ShieldCheck size={18} className="text-tea-600" /> Сохранение настроек доступно после входа.
              </p>
              <Link
                href="/login?next=/integrations"
                className="rounded-2xl bg-tea-950 px-6 py-3 font-display text-[0.8rem] font-black uppercase text-cream-50 transition hover:bg-tea-800"
              >
                Войти демо-аккаунтом
              </Link>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4">
          <div className="grib-card p-6 sm:p-7">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-donate/12 text-donate-deep">
                <Webhook size={19} />
              </span>
              Формат DonationAlerts
            </h2>
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.68rem] leading-relaxed text-[#ffe3d8]">
              {DA_EXAMPLE}
            </pre>
            <p className="mt-3 text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
              Также принимается Centrifugo-обёртка{" "}
              <code className="rounded bg-tea-950/8 px-1.5 py-0.5 font-mono text-[0.72em]">
                {"{ result: { data: { data: donation } } }"}
              </code>
              . Неизвестные поля сохраняются в сырой donation-записи.
            </p>
          </div>
          <div className="grib-card p-6 sm:p-7">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-twitch/12 text-twitch-deep">
                <Radio size={19} />
              </span>
              Twitch EventSub
            </h2>
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.68rem] leading-relaxed text-[#d9c8ff]">
              {TWITCH_EXAMPLE}
            </pre>
            <p className="mt-3 text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
              Endpoint отвечает на <span className="font-mono">webhook_callback_verification</span> challenge. Команды
              чата отключены: гриб реагирует только на донаты и награды за баллы канала.
            </p>
          </div>
          <div className="grib-card p-6 sm:p-7">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-leaf/15 text-[#3f6b28]">
                <Webhook size={19} />
              </span>
              Универсальный вебхук донатов
            </h2>
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.66rem] leading-relaxed text-[#ffe3d8]">
              {DEFAULT_EXAMPLE}
            </pre>
            <p className="mt-3 text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
              Подходит DonatePay, StreamElements и своим ботам. Поля-синонимы:{" "}
              <span className="font-mono">name/donor</span>, <span className="font-mono">sum/value</span>,{" "}
              <span className="font-mono">comment/text</span>. Токен — в ссылке из карточки «Донаты в эфире».
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
