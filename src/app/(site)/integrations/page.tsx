import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, KeyRound, Link2, Radio, ShieldCheck, Webhook } from "lucide-react";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { toSettingsDTO } from "@/lib/server";
import SettingsForm from "@/components/SettingsForm";
import WebhookTester from "@/components/WebhookTester";
import ObsSources from "@/components/ObsSources";
import LiveIntegrationPanel from "@/components/LiveIntegrationPanel";
import { CopyButton } from "@/components/controls";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";
import { daStatus } from "@/lib/donationalerts";
import { relayStatus } from "@/lib/twitch-relay";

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
EventSub: channel.chat.message
{
  "subscription": { "type": "channel.chat.message" },
  "event": {
    "chatter_user_name": "scoby_fan",
    "message": { "text": "!чай" }
  }
}`;

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ da?: string }>;
}) {
  await ensureSeed();
  const session = await getSession();
  const settings = await (await import("@/lib/server")).getSettingsRow();
  const settingsDTO = toSettingsDTO(settings);
  const da = await daStatus();
  const relay = relayStatus();
  const sp = await searchParams;

  const DA_NOTICE: Record<string, { tone: "ok" | "err"; text: string }> = {
    connected: { tone: "ok", text: "DonationAlerts успешно подключён! Нажмите «Синхронизировать донаты», чтобы подтянуть последние алерты." },
    denied: { tone: "err", text: "Вы отклонили доступ в DonationAlerts — интеграция не подключена." },
    bad_state: { tone: "err", text: "Проверка state не пройдена. Попробуйте подключить DonationAlerts заново." },
    no_code: { tone: "err", text: "DonationAlerts не вернул код авторизации." },
    not_configured: { tone: "err", text: "Не заданы DONATIONALERTS_CLIENT_ID и DONATIONALERTS_CLIENT_SECRET — OAuth-подключение недоступно." },
    error: { tone: "err", text: "Не удалось обменять код на токен. Проверьте CLIENT_ID/SECRET и Redirect URI." },
  };
  const daNotice = sp.da ? DA_NOTICE[sp.da] : null;

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const base = `${proto}://${host}`;
  const daUrl = `${base}/api/webhooks/donationalerts`;
  const twitchUrl = `${base}/api/integrations/twitch/event`;

  const userRow = session ? await db.query.users.findFirst({ where: eq(users.id, session.id) }) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>
      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Twitch · DonationAlerts · Webhooks</p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">Интеграции стрима</h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Симулятор полностью играет без внешних ключей: чат и донаты можно тестировать прямо на главной. Для настоящего эфира
        подключи Twitch EventSub и DonationAlerts через вебхуки — они уже принимают официальные форматы.
      </p>

      {daNotice && (
        <div
          className={
            daNotice.tone === "ok"
              ? "pop-in mt-5 rounded-2xl border border-leaf/30 bg-leaf/10 px-4 py-3 text-[0.85rem] font-bold text-[#3f6b28]"
              : "pop-in mt-5 rounded-2xl border border-berry/30 bg-berry/10 px-4 py-3 text-[0.85rem] font-bold text-berry"
          }
        >
          {daNotice.text}
        </div>
      )}

      {/* live connections */}
      <section className="mt-8">
        <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Live connect</p>
        <h2 className="mt-2 font-display text-2xl font-black text-tea-950 sm:text-3xl">Живое подключение к эфиру</h2>
        <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/60">
          Настоящий чат Twitch и ваши донаты DonationAlerts — без ручного ввода. Релей чата работает анонимно, для донатов
          нужен OAuth-доступ вашего приложения DonationAlerts.
        </p>
        <div className="mt-5">
          <LiveIntegrationPanel
            da={{
              configured: da.configured,
              connected: da.connected,
              scope: da.scope,
              expiresAt: da.expiresAt,
              lastSyncAt: da.lastSyncAt,
              redirectUri: da.redirectUri,
            }}
            relay={relay}
            authed={Boolean(session)}
          />
        </div>
      </section>

      {/* status cards */}
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-[1.8rem] bg-gradient-to-br from-[#5b21b6] via-twitch-deep to-[#2a1065] p-6 text-white shadow-soft">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/12 ring-1 ring-white/20">
              <TwitchIcon size={24} />
            </span>
            <div>
              <h2 className="font-display text-lg font-black">Twitch Chat / EventSub</h2>
              <p className="text-[0.74rem] font-bold text-white/70">
                Канал <span className="font-mono text-[#d9c8ff]">{settings.twitchChannel}</span> ·{" "}
                {settings.twitchBotEnabled ? "обработка команд включена" : "бот выключен"}
              </p>
            </div>
            <span
              className={`ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider ring-1 ${
                userRow?.twitchConnected ? "bg-[#9bd15f]/20 text-[#c9f59a] ring-[#9bd15f]/40" : "bg-amber-300/15 text-amber-200 ring-amber-200/30"
              }`}
            >
              {userRow?.twitchConnected ? "connected" : "demo mode"}
            </span>
          </div>
          <p className="mt-4 text-[0.84rem] font-semibold leading-relaxed text-white/75">
            Подпишись на <span className="font-mono text-[0.86em]">channel.chat.message</span> в EventSub и укажи колбэк:
          </p>
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 ring-1 ring-white/15">
            <Link2 size={15} className="shrink-0 text-[#c9b2ff]" />
            <code className="min-w-0 flex-1 truncate font-mono text-[0.74rem] text-[#ece4ff]">{twitchUrl}</code>
            <CopyButton text={twitchUrl} tone="onDark" />
          </div>
          <WebhookTester kind="twitch" endpoint="/api/integrations/twitch/event" />
        </div>

        <div className="relative overflow-hidden rounded-[1.8rem] bg-gradient-to-br from-[#ff7a4d] via-donate to-[#c22e08] p-6 text-white shadow-soft">
          <div className="pointer-events-none absolute -left-14 -bottom-14 h-48 w-48 rounded-full bg-yellow-200/20 blur-2xl" />
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <DonationAlertsMark size={26} />
            </span>
            <div>
              <h2 className="font-display text-lg font-black">DonationAlerts</h2>
              <p className="text-[0.74rem] font-bold text-white/80">
                Валюта {settings.daCurrency} · порог мутации {settings.mutateThreshold} ₽
              </p>
            </div>
            <span
              className={`ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider ring-1 ${
                userRow?.daConnected ? "bg-white/25 text-white ring-white/40" : "bg-black/20 text-orange-100 ring-white/25"
              }`}
            >
              {userRow?.daConnected ? "connected" : "webhook ready"}
            </span>
          </div>
          <p className="mt-4 text-[0.84rem] font-semibold leading-relaxed text-white/85">
            В DonationAlerts реальные алеты приходят через OAuth + Centrifugo; для интеграций и ретрансляторов доступен
            принимающий вебхук с дедупликацией по <span className="font-mono text-[0.86em]">id</span>:
          </p>
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 ring-1 ring-white/15">
            <Webhook size={15} className="shrink-0 text-[#ffd9c9]" />
            <code className="min-w-0 flex-1 truncate font-mono text-[0.74rem] text-[#ffe9e1]">{daUrl}</code>
            <CopyButton text={daUrl} tone="onDark" />
          </div>
          <WebhookTester kind="da" endpoint="/api/webhooks/donationalerts" />
        </div>
      </div>

      {/* OBS overlays */}
      <section id="obs" className="mt-10 scroll-mt-24">
        <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">OBS · Browser Source</p>
        <h2 className="mt-2 font-display text-2xl font-black text-tea-950 sm:text-3xl">Оверлеи для эфира</h2>
        <p className="mt-2 max-w-2xl text-[0.9rem] font-semibold leading-relaxed text-tea-900/60">
          Прозрачные виджеты для OBS: банка с грибом, полосы характеристик, чат-тикер и всплывающие алерты донатов. Ссылки
          работают и в облаке, и в десктоп-приложении (локальный адрес).
        </p>
        <div className="mt-6">
          <ObsSources />
        </div>
      </section>

      {/* settings + payload docs */}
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
              <Link href="/login?next=/integrations" className="rounded-2xl bg-tea-950 px-6 py-3 font-display text-[0.8rem] font-black uppercase text-cream-50 transition hover:bg-tea-800">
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
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.68rem] leading-relaxed text-[#ffe3d8]">{DA_EXAMPLE}</pre>
            <p className="mt-3 text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
              Также принимается Centrifugo-обёртка <code className="rounded bg-tea-950/8 px-1.5 py-0.5 font-mono text-[0.72em]">{"{ result: { data: { data: donation } } }"}</code>.
              Неизвестные поля сохраняются в сырой donation-записи.
            </p>
          </div>
          <div className="grib-card p-6 sm:p-7">
            <h2 className="flex items-center gap-2.5 font-display text-lg font-black text-tea-950">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-twitch/12 text-twitch-deep">
                <Radio size={19} />
              </span>
              Twitch EventSub
            </h2>
            <pre className="mt-4 overflow-auto rounded-2xl bg-tea-950 p-4 font-mono text-[0.68rem] leading-relaxed text-[#d9c8ff]">{TWITCH_EXAMPLE}</pre>
            <p className="mt-3 text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
              Endpoint отвечает на <span className="font-mono">webhook_callback_verification</span> challenge и превращает
              сообщения чата в команды движка. В проде добавь проверку подписи <span className="font-mono">Twitch-Eventsub-Message-Signature</span> с секретом.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
