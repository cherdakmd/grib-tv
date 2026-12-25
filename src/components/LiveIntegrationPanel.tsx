"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, PlugZap, RefreshCw, Unplug, Radio } from "lucide-react";
import { cn, timeAgo } from "@/lib/game";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";

export type DaStatusView = {
  configured: boolean;
  connected: boolean;
  scope: string | null;
  expiresAt: string | null;
  lastSyncAt: string | null;
  redirectUri: string;
};

export type RelayView = {
  status: string;
  channel: string | null;
  connectedAt: string | null;
  lastMessageAt: string | null;
  messagesSeen: number;
  effectsApplied: number;
  lastError: string | null;
};

const RELAY_LABEL: Record<string, { text: string; tone: string }> = {
  idle: { text: "не запущен", tone: "bg-black/10 text-tea-800" },
  stopped: { text: "остановлен", tone: "bg-black/10 text-tea-800" },
  connecting: { text: "подключается…", tone: "bg-amber-400/20 text-[#9a6a08]" },
  connected: { text: "в эфире", tone: "bg-leaf/15 text-[#3f6b28]" },
  error: { text: "ошибка", tone: "bg-berry/15 text-berry" },
};

export default function LiveIntegrationPanel({
  da,
  relay: relayInitial,
  authed,
}: {
  da: DaStatusView;
  relay: RelayView;
  authed: boolean;
}) {
  const router = useRouter();
  const [relay, setRelay] = useState<RelayView>(relayInitial);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [daState, setDaState] = useState(da);

  // Live status polling for the relay.
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const res = await fetch("/api/integrations/donationalerts", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (j?.donationalerts) {
          setDaState((prev) => ({
            ...prev,
            connected: j.donationalerts.connected,
            scope: j.donationalerts.scope,
            lastSyncAt: j.donationalerts.lastSyncAt,
          }));
        }
      } catch {
        /* ignore */
      }
      try {
        const r = await fetch("/api/integrations/twitch/relay", { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (j?.relay) setRelay(j.relay as RelayView);
      } catch {
        /* ignore */
      }
    }, 5000);
    return () => clearInterval(t);
  }, []);

  const startRelay = async () => {
    setBusy("relay-start");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setRelay(j.relay as RelayView);
      setMessage({ tone: "ok", text: `Релей подключился к каналу ${j.channel}. Команды из чата теперь работают в реальном времени.` });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Не удалось запустить релей" });
    } finally {
      setBusy(null);
    }
  };

  const stopRelay = async () => {
    setBusy("relay-stop");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setRelay(j.relay as RelayView);
      setMessage({ tone: "ok", text: "Релей остановлен." });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Не удалось остановить релей" });
    } finally {
      setBusy(null);
    }
  };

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
      setDaState((p) => ({ ...p, connected: false, scope: null, lastSyncAt: null }));
      setMessage({ tone: "ok", text: "DonationAlerts отключён, токен удалён." });
      router.refresh();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Не удалось отключить" });
    } finally {
      setBusy(null);
    }
  };

  const relayMeta = RELAY_LABEL[relay.status] ?? RELAY_LABEL.idle;
  const active = relay.status === "connected" || relay.status === "connecting";

  return (
    <div className="flex flex-col gap-4">
      {message && (
        <div
          className={cn(
            "pop-in rounded-xl border px-4 py-3 text-[0.82rem] font-bold",
            message.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
          )}
        >
          {message.text}
        </div>
      )}

      {/* ------------------------- TWITCH RELAY ------------------------- */}
      <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-twitch to-twitch-deep text-white">
            <TwitchIcon size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-[0.9rem] font-extrabold text-tea-950">Живой чат Twitch (IRC-релей)</p>
            <p className="text-[0.72rem] font-semibold text-tea-900/55">
              Анонимное подключение к чату канала {relay.channel ?? "—"} — без API-ключей и токенов.
            </p>
          </div>
          <span className={cn("ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider", relayMeta.tone)}>
            {relayMeta.text}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: "Сообщений в чате", value: relay.messagesSeen },
            { label: "Команд выполнено", value: relay.effectsApplied },
            { label: "Последнее сообщение", value: relay.lastMessageAt ? timeAgo(relay.lastMessageAt) : "—" },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-cream-50/80 px-2 py-2 ring-1 ring-tea-700/10">
              <p className="font-display text-[0.8rem] font-black text-tea-950">{s.value}</p>
              <p className="text-[0.58rem] font-extrabold uppercase tracking-wide text-tea-800/55">{s.label}</p>
            </div>
          ))}
        </div>

        {relay.lastError && (
          <p className="mt-2 rounded-lg bg-berry/10 px-3 py-1.5 text-[0.72rem] font-bold text-berry">Ошибка: {relay.lastError}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {authed ? (
            active ? (
              <button
                type="button"
                onClick={stopRelay}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-berry/30 bg-berry/[0.07] px-4 py-2.5 text-[0.8rem] font-extrabold text-berry transition hover:bg-berry hover:text-white active:scale-95 disabled:opacity-60"
              >
                {busy === "relay-stop" ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                Остановить релей
              </button>
            ) : (
              <button
                type="button"
                onClick={startRelay}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-twitch to-twitch-deep px-4 py-2.5 text-[0.8rem] font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(145,70,255,0.9)] transition hover:brightness-110 active:scale-95 disabled:opacity-60"
              >
                {busy === "relay-start" ? <Loader2 size={15} className="animate-spin" /> : <Radio size={15} />}
                Подключиться к чату
              </button>
            )
          ) : (
            <span className="text-[0.78rem] font-bold text-tea-900/60">Войдите, чтобы управлять релеем.</span>
          )}
          <p className="text-[0.72rem] font-semibold text-tea-900/50">
            Слушает команды: !чай, !сахар, !гладить, !поговорить, !спой, !трясти, !имя.
          </p>
        </div>
      </div>

      {/* ----------------------- DONATIONALERTS OAUTH ----------------------- */}
      <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-donate to-donate-deep text-white">
            <DonationAlertsMark size={22} />
          </span>
          <div className="min-w-0">
            <p className="text-[0.9rem] font-extrabold text-tea-950">DonationAlerts API (OAuth 2.0)</p>
            <p className="text-[0.72rem] font-semibold text-tea-900/55">
              Доступ к вашим донатам через официальный API: синхронизация алертов и применение эффектов.
            </p>
          </div>
          <span
            className={cn(
              "ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider",
              daState.connected ? "bg-leaf/15 text-[#3f6b28]" : daState.configured ? "bg-amber-400/20 text-[#9a6a08]" : "bg-black/10 text-tea-800",
            )}
          >
            {daState.connected ? "подключено" : daState.configured ? "не подключено" : "нет ключей"}
          </span>
        </div>

        {!daState.configured && (
          <div className="mt-3 rounded-xl bg-cream-50/80 px-3.5 py-3 ring-1 ring-tea-700/10">
            <p className="text-[0.76rem] font-bold leading-relaxed text-tea-900/75">
              Создайте приложение в DonationAlerts и укажите переменные окружения:
            </p>
            <pre className="mt-2 overflow-auto rounded-lg bg-tea-950 p-3 font-mono text-[0.68rem] leading-relaxed text-[#ffe3d8]">{`DONATIONALERTS_CLIENT_ID=ваш_client_id
DONATIONALERTS_CLIENT_SECRET=ваш_client_secret
# Redirect URI в кабинете DonationAlerts:
${daState.redirectUri}`}</pre>
          </div>
        )}

        {daState.connected && (
          <p className="mt-3 text-[0.76rem] font-semibold text-tea-900/65">
            Токен активен{daState.scope ? `, права: ${daState.scope}` : ""}. Последняя синхронизация:{" "}
            {daState.lastSyncAt ? timeAgo(daState.lastSyncAt) : "ещё не было"}.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!authed ? (
            <span className="text-[0.78rem] font-bold text-tea-900/60">Войдите, чтобы подключить DonationAlerts.</span>
          ) : daState.connected ? (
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
            </>
          ) : (
            <a
              href="/api/integrations/donationalerts/oauth/start"
              className={cn(
                "inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-donate to-donate-deep px-4 py-2.5 text-[0.8rem] font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(255,90,44,0.9)] transition hover:brightness-110 active:scale-95",
                !daState.configured && "pointer-events-none opacity-50",
              )}
              aria-disabled={!daState.configured}
            >
              <PlugZap size={15} /> Подключить DonationAlerts
            </a>
          )}
          <p className="text-[0.72rem] font-semibold text-tea-900/50">
            Вебхук <span className="font-mono">/api/webhooks/donationalerts</span> работает и без OAuth.
          </p>
        </div>
      </div>

      {daState.connected && (
        <p className="flex items-center gap-1.5 text-[0.72rem] font-bold text-leaf">
          <Check size={14} /> Доступ к API донатов подтверждён.
        </p>
      )}
    </div>
  );
}
