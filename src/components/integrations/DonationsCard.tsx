"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Link2, Loader2, PlugZap, RefreshCw, Unplug, Webhook } from "lucide-react";
import { cn, timeAgo } from "@/lib/game";
import { CopyButton } from "@/components/controls";
import WebhookTester from "@/components/WebhookTester";
import { DonationAlertsMark } from "@/components/BrandIcons";
import type { DaStatus } from "@/lib/donationalerts";
import type { DonationPollerState } from "@/lib/donation-poller";
import type { ProviderAppView } from "@/lib/integrations/apps";

const AUTO_OFF: DonationPollerState = { enabled: false, lastRun: null, lastApplied: 0, lastError: null };

export default function DonationsCard({
  status: initialStatus,
  auto = AUTO_OFF,
  app,
  authed,
  webhook: initialWebhook,
  webhookBase,
  nextPath = "/integrations",
}: {
  status: DaStatus;
  auto?: DonationPollerState;
  app: ProviderAppView;
  authed: boolean;
  webhook: { url: string; token: string } | null;
  webhookBase: string;
  nextPath?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [webhook, setWebhook] = useState(initialWebhook);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const syncDa = async () => {
    setBusy("da-sync");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/donationalerts/sync", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      const s = j.sync as { fetched: number; applied: number; duplicates: number };
      setMessage({
        tone: "ok",
        text: `Донатов получено: ${s.fetched}, применено: ${s.applied}, дублей пропущено: ${s.duplicates}.`,
      });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Синхронизация не удалась" });
    } finally {
      setBusy(null);
    }
  };

  const disconnectDa = async () => {
    setBusy("da-disconnect");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/donationalerts/sync", { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setStatus((p) => ({ ...p, connected: false, scope: null, lastSyncAt: null, accountName: null }));
      setMessage({ tone: "ok", text: "DonationAlerts отключён, токен удалён." });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Не удалось отключить" });
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    setBusy("webhook-token");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/setup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateWebhook: true }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Не удалось перегенерировать токен");
      if (j.webhook) setWebhook(j.webhook as { url: string; token: string });
      setMessage({ tone: "ok", text: "Новая ссылка готова. Старая больше не работает — обновите её в сервисе донатов." });
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Ошибка" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-donate to-donate-deep text-white">
          <DonationAlertsMark size={22} />
        </span>
        <div className="min-w-0">
          <p className="text-[0.9rem] font-extrabold text-tea-950">Донаты в эфире</p>
          <p className="text-[0.72rem] font-semibold text-tea-900/55">
            DonationAlerts через OAuth или универсальный вебхук — подойдёт любой сервис донатов.
          </p>
        </div>
        <span
          className={cn(
            "ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider",
            status.connected ? "bg-leaf/15 text-[#3f6b28]" : status.configured ? "bg-amber-400/20 text-[#9a6a08]" : "bg-black/10 text-tea-800",
          )}
        >
          {status.connected ? (status.accountName ? `как ${status.accountName}` : "подключено") : status.configured ? "не подключено" : "нет ключей"}
        </span>
      </div>

      {message && (
        <div
          className={cn(
            "pop-in mt-3 rounded-xl border px-3.5 py-2.5 text-[0.78rem] font-bold",
            message.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
          )}
        >
          {message.text}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!authed ? (
          <span className="text-[0.78rem] font-bold text-tea-900/60">Войдите, чтобы подключить DonationAlerts.</span>
        ) : status.connected ? (
          <>
            <button
              type="button"
              onClick={syncDa}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-donate to-donate-deep px-4 py-2.5 text-[0.8rem] font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(255,90,44,0.9)] transition hover:brightness-110 active:scale-95 disabled:opacity-60"
            >
              {busy === "da-sync" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Синхронизировать донаты
            </button>
            <button
              type="button"
              onClick={disconnectDa}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-xl border border-berry/30 bg-berry/[0.07] px-4 py-2.5 text-[0.8rem] font-extrabold text-berry transition hover:bg-berry hover:text-white active:scale-95 disabled:opacity-60"
            >
              {busy === "da-disconnect" ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
              Отключить
            </button>
            {status.lastSyncAt && (
              <span className="text-[0.72rem] font-semibold text-tea-900/55">Последняя синхронизация: {timeAgo(status.lastSyncAt)}</span>
            )}
          </>
        ) : (
          <a
            href={`/api/integrations/donationalerts/oauth/start?next=${encodeURIComponent(nextPath)}`}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-donate to-donate-deep px-4 py-2.5 text-[0.8rem] font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(255,90,44,0.9)] transition hover:brightness-110 active:scale-95",
              !app.configured && "pointer-events-none opacity-50",
            )}
            aria-disabled={!app.configured}
          >
            <PlugZap size={15} /> Подключить DonationAlerts
          </a>
        )}
        {status.expired && <span className="rounded-lg bg-berry/10 px-2.5 py-1.5 text-[0.7rem] font-bold text-berry">Токен истёк — переподключите</span>}
      </div>

      {!app.configured && authed && !status.connected && (
        <p className="mt-2 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
          Для OAuth нужны Client ID и Secret приложения DonationAlerts (карточка «Своё приложение» выше). Без них работает
          универсальный вебхук ниже.
        </p>
      )}

      {status.connected && (
        <p className="mt-2 flex items-center gap-1.5 text-[0.72rem] font-bold text-leaf">
          <Check size={14} /> Доступ к API донатов подтверждён. Токен обновляется автоматически.
        </p>
      )}

      {status.connected && auto.enabled && (
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[0.72rem] font-semibold text-tea-900/60">
          <RefreshCw size={12} className={auto.lastError ? "text-berry" : "text-tea-600"} />
          {auto.lastError ? (
            <span className="text-berry">Автосинхронизация: {auto.lastError}</span>
          ) : auto.lastRun ? (
            <>
              Автосинхронизация включена — опрос каждые 30 секунд, последний {timeAgo(auto.lastRun)}
              {auto.lastApplied > 0 ? ` (+${auto.lastApplied} донатов)` : ""}.
            </>
          ) : (
            <>Автосинхронизация включена — опрос каждые 30 секунд, ждём первый ответ DonationAlerts.</>
          )}
        </p>
      )}

      {/* ------------------------- universal webhook ------------------------- */}
      <div className="mt-4 rounded-xl border border-tea-700/12 bg-cream-50/70 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-tea-950 text-cream-50">
            <Webhook size={15} />
          </span>
          <div className="min-w-0">
            <p className="text-[0.8rem] font-extrabold text-tea-950">Универсальный вебхук донатов</p>
            <p className="text-[0.68rem] font-semibold text-tea-900/55">
              Любой сервис, который умеет POST JSON: DonatePay, StreamElements, свой бот. Авторизация — токен в ссылке.
            </p>
          </div>
        </div>

        {webhook ? (
          <>
            <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-tea-950/[0.05] px-3 py-2">
              <Link2 size={14} className="shrink-0 text-tea-600" />
              <code className="min-w-0 flex-1 truncate font-mono text-[0.68rem] text-tea-800">{webhook.url}</code>
              <CopyButton text={webhook.url} />
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-[0.7rem] font-extrabold text-tea-600 hover:text-tea-500">Пример запроса</summary>
              <pre className="mt-1.5 overflow-auto rounded-lg bg-tea-950 p-3 font-mono text-[0.66rem] leading-relaxed text-[#ffe3d8]">{`POST ${webhookBase}/api/webhooks/donations?token=${webhook.token}
Content-Type: application/json

{ "username": "Вася", "amount": 300,
  "currency": "RUB", "message": "На сахар!",
  "id": "order-42" }`}</pre>
            </details>
            {authed && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={regenerate}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-tea-700/20 bg-white px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-60"
                >
                  {busy === "webhook-token" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  Перегенерировать ссылку
                </button>
                <span className="text-[0.66rem] font-semibold text-tea-900/45">Токен — это пароль вебхука. Не публикуйте ссылку.</span>
              </div>
            )}
            <WebhookTester kind="generic" endpoint="/api/webhooks/donations" token={webhook.token} tone="light" />
          </>
        ) : (
          webhookBase && (
            <p className="mt-2 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
              Войдите в аккаунт, чтобы получить персональную ссылку вебхука.
            </p>
          )
        )}
      </div>

      <p className="mt-2 text-[0.72rem] font-semibold text-tea-900/50">
        Официальный вебхук DonationAlerts: <span className="font-mono">/api/webhooks/donationalerts</span> — работает и без OAuth.
      </p>
    </div>
  );
}
