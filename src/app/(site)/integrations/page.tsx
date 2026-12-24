/* eslint-disable @next/next/no-html-link-for-pages -- OAuth starts with a full-page redirect to a route handler, not a Next page */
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
import { CopyButton } from "@/components/controls";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";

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
  searchParams: Promise<{ twitch?: string; da?: string }>;
}) {
  await ensureSeed();
  const session = await getSession();
  const sp = await searchParams;
  const settings = await (await import("@/lib/server")).getSettingsRow();
  const settingsDTO = toSettingsDTO(settings);

  const twitchConfigured = Boolean(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET && process.env.TWITCH_REDIRECT_URI);
  const daConfigured = Boolean(
    process.env.DONATIONALERTS_CLIENT_ID && process.env.DONATIONALERTS_CLIENT_SECRET && process.env.DONATIONALERTS_REDIRECT_URI,
  );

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

      {/* feedback banners */}
      {(sp.twitch === "connected" || sp.da === "connected" || sp.twitch === "error" || sp.da === "error") && (
        <div
          className={`mt-6 rounded-2xl border px-5 py-3.5 text-sm font-bold ${
            sp.twitch === "connected" || sp.da === "connected"
              ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]"
              : "border-berry/25 bg-berry/10 text-berry"
          }`}
        >
          {sp.twitch === "connected" && "Twitch подключён: чат канала теперь связан с вашим аккаунтом."}
          {sp.da === "connected" && "DonationAlerts подключён: токен сохранён, можно синхронизировать донаты кнопкой ниже."}
          {sp.twitch === "error" && "Не удалось подключить Twitch. Проверьте ключи TWITCH_CLIENT_ID / SECRET и redirect URI."}
          {sp.da === "error" && "Не удалось подключить DonationAlerts. Проверьте ключи и redirect URI."}
        </div>
      )}

      {/* status cards */}
      <div className="mt-8 grid gap-4 md:grid-cols-2">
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
          {twitchConfigured ? (
            <a
              href="/api/auth/twitch"
              className="relative mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[0.8rem] font-black text-twitch-deep transition hover:bg-[#f1eaff] active:scale-95"
            >
              <TwitchIcon size={16} /> {userRow?.twitchConnected ? "Переподключить Twitch" : "Подключить Twitch"}
            </a>
          ) : (
            <p className="relative mt-4 rounded-xl bg-black/25 px-3.5 py-2.5 text-[0.74rem] font-bold leading-relaxed text-amber-200/90 ring-1 ring-white/15">
              OAuth не настроен на сервере — добавьте TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET и TWITCH_REDIRECT_URI в окружение.
              Без ключей работает демо-чат и EventSub вебхук.
            </p>
          )}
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
          {daConfigured ? (
            <div className="relative mt-4 flex flex-wrap gap-2">
              <a
                href="/api/auth/donationalerts"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[0.8rem] font-black text-donate-deep transition hover:bg-[#fff1eb] active:scale-95"
              >
                <DonationAlertsMark size={16} /> {userRow?.daConnected ? "Переподключить DonationAlerts" : "Подключить DonationAlerts"}
              </a>
              {userRow?.daConnected && (
                <form action="/api/integrations/donationalerts/sync" method="post">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-donate-deep/80 px-4 py-2.5 text-[0.8rem] font-black text-white ring-1 ring-white/25 transition hover:bg-donate-deep active:scale-95"
                  >
                    Синхронизировать донаты
                  </button>
                </form>
              )}
            </div>
          ) : (
            <p className="relative mt-4 rounded-xl bg-black/25 px-3.5 py-2.5 text-[0.74rem] font-bold leading-relaxed text-orange-100/90 ring-1 ring-white/15">
              OAuth не настроен на сервере — добавьте DONATIONALERTS_CLIENT_ID, DONATIONALERTS_CLIENT_SECRET и
              DONATIONALERTS_REDIRECT_URI. Без ключей работает вебхук и демо-донаты.
            </p>
          )}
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

      {/* settings + payload docs */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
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
