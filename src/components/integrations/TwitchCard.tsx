"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, KeyRound, Loader2, PlugZap, Radio, RefreshCw, Smartphone, Unplug } from "lucide-react";
import { cn, timeAgo } from "@/lib/game";
import { TwitchIcon } from "@/components/BrandIcons";
import type { TwitchStatus } from "@/lib/integrations/twitch";
import type { ProviderAppView } from "@/lib/integrations/apps";
import { CopyButton } from "@/components/controls";

type DeviceSession = { id: string; userCode: string; verificationUri: string; expiresIn: number; interval: number };

type RelayView = {
  status: string;
  channel: string | null;
  connectedAt: string | null;
  lastMessageAt: string | null;
  messagesSeen: number;
  effectsApplied: number;
  lastError: string | null;
  authMode: "anonymous" | "token";
  login: string | null;
};

const RELAY_LABEL: Record<string, { text: string; tone: string }> = {
  idle: { text: "не запущен", tone: "bg-black/10 text-tea-800" },
  stopped: { text: "остановлен", tone: "bg-black/10 text-tea-800" },
  connecting: { text: "подключается…", tone: "bg-amber-400/20 text-[#9a6a08]" },
  connected: { text: "в эфире", tone: "bg-leaf/15 text-[#3f6b28]" },
  error: { text: "ошибка", tone: "bg-berry/15 text-berry" },
};

export default function TwitchCard({
  status: initialStatus,
  relay: initialRelay,
  app,
  authed,
  nextPath = "/integrations",
}: {
  status: TwitchStatus;
  relay: RelayView;
  app: ProviderAppView;
  authed: boolean;
  nextPath?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [relay, setRelay] = useState<RelayView>(initialRelay);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [token, setToken] = useState("");
  const [device, setDevice] = useState<DeviceSession | null>(null);
  const [deviceLeft, setDeviceLeft] = useState(0);

  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const res = await fetch("/api/integrations/twitch", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (j?.relay) setRelay(j.relay as RelayView);
        if (j?.twitch) {
          setStatus((prev) => ({
            ...prev,
            connected: j.twitch.connected,
            expired: j.twitch.expired,
            login: j.twitch.login,
            mode: j.twitch.mode,
          }));
        }
      } catch {
        /* offline — keep last state */
      }
    }, 6000);
    return () => clearInterval(poll);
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
      setMessage({ tone: "ok", text: `Релей подключился к каналу ${j.channel}. Команды из чата работают в реальном времени.` });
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

  const connectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("token");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Twitch отклонил токен (${res.status})`);
      setToken("");
      setManualOpen(false);
      if (j.twitch) setStatus(j.twitch as TwitchStatus);
      if (j.relay) setRelay(j.relay as RelayView);
      setMessage({ tone: "ok", text: `Токен принят: аккаунт ${j.login ?? "подключён"}. Релей сразу переключён на ваш аккаунт.` });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "err", text: err instanceof Error ? err.message : "Не удалось подключить токен" });
    } finally {
      setBusy(null);
    }
  };

  const refreshToken = async () => {
    setBusy("refresh");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Не удалось обновить токен");
      if (j.twitch) setStatus(j.twitch as TwitchStatus);
      setMessage({ tone: "ok", text: "Токен обновлён." });
    } catch (err) {
      setMessage({ tone: "err", text: err instanceof Error ? err.message : "Ошибка обновления" });
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch", { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      if (j.relay) setRelay(j.relay as RelayView);
      setStatus((s) => ({ ...s, connected: false, login: null, mode: null, expiresAt: null, expired: false }));
      setMessage({ tone: "ok", text: "Токен Twitch удалён — чат снова читается анонимно." });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "err", text: err instanceof Error ? err.message : "Ошибка отключения" });
    } finally {
      setBusy(null);
    }
  };

  // --- Device Code Flow: no redirect, no HTTPS, just a code ---------------
  const startDevice = async () => {
    setBusy("device-start");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/twitch/device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Twitch ответил ${res.status}`);
      setDevice({
        id: j.id,
        userCode: j.userCode,
        verificationUri: j.verificationUri,
        expiresIn: Number(j.expiresIn ?? 1800),
        interval: Number(j.interval ?? 5),
      });
      setDeviceLeft(Number(j.expiresIn ?? 1800));
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Не удалось получить код" });
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!device) return;
    const countdown = setInterval(() => setDeviceLeft((v) => Math.max(0, v - 1)), 1000);
    const step = Math.max(3, device.interval) * 1000;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/integrations/twitch/device", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "poll", id: device.id }),
        });
        const j = await res.json().catch(() => ({}));
        if (j.status === "connected") {
          setDevice(null);
          setMessage({ tone: "ok", text: `Twitch подключён по коду: @${j.login ?? "аккаунт"}. Релей уже переключён.` });
          if (j.twitch) {
            setStatus((prev) => ({ ...prev, connected: true, login: j.twitch.login, mode: j.twitch.mode, expired: false }));
          }
          router.refresh();
          return;
        }
        if (j.status === "expired" || j.status === "denied" || j.status === "error") {
          setDevice(null);
          setMessage({ tone: "err", text: j.error ?? "Код больше не действует — начните заново." });
        }
      } catch {
        /* сеть пропала — просто ждём следующий шаг */
      }
    }, step);
    return () => {
      clearInterval(countdown);
      clearInterval(timer);
    };
  }, [device, router]);

  const deviceClock = `${Math.floor(deviceLeft / 60)}:${String(deviceLeft % 60).padStart(2, "0")}`;
  const relayMeta = RELAY_LABEL[relay.status] ?? RELAY_LABEL.idle;
  const active = relay.status === "connected" || relay.status === "connecting";
  const account = status.login ? `@${status.login}` : null;

  return (
    <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-twitch to-twitch-deep text-white">
          <TwitchIcon size={19} />
        </span>
        <div className="min-w-0">
          <p className="text-[0.9rem] font-extrabold text-tea-950">Живой чат Twitch</p>
          <p className="text-[0.72rem] font-semibold text-tea-900/55">
            Канал <span className="font-mono">{relay.channel ?? "—"}</span> ·{" "}
            {relay.authMode === "token" ? `подключение от ${account ?? "токена"}` : "анонимное чтение (без ключей)"}
          </p>
        </div>
        <span className={cn("ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider", relayMeta.tone)}>
          {relayMeta.text}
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

      {relay.lastError && <p className="mt-2 rounded-lg bg-berry/10 px-3 py-1.5 text-[0.72rem] font-bold text-berry">{relay.lastError}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {authed ? (
          <>
            {active ? (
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
            )}

            {status.connected ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-leaf/10 px-3 py-2 text-[0.72rem] font-extrabold text-[#3f6b28]">
                  <Check size={14} /> Токен: {account ?? status.mode}
                </span>
                {status.mode === "oauth" && (
                  <button
                    type="button"
                    onClick={refreshToken}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-cream-50 px-3 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-60"
                  >
                    {busy === "refresh" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    Обновить токен
                  </button>
                )}
                <button
                  type="button"
                  onClick={disconnect}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-berry/25 bg-berry/[0.07] px-3 py-2 text-[0.72rem] font-extrabold text-berry transition hover:bg-berry hover:text-white disabled:opacity-60"
                >
                  {busy === "disconnect" ? <Loader2 size={14} className="animate-spin" /> : <Unplug size={14} />}
                  Отключить токен
                </button>
              </>
            ) : (
              <>
                {app.clientId ? (
                  <button
                    type="button"
                    onClick={() => void startDevice()}
                    disabled={busy !== null || device !== null}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-twitch to-twitch-deep px-4 py-2.5 text-[0.78rem] font-extrabold text-white transition hover:brightness-110 active:scale-95 disabled:opacity-60"
                  >
                    {busy === "device-start" ? <Loader2 size={15} className="animate-spin" /> : <Smartphone size={15} />}
                    Подключить по коду
                  </button>
                ) : (
                  <span className="rounded-xl bg-amber-400/15 px-3 py-2 text-[0.7rem] font-bold text-[#8a6208]">
                    Сохраните Client ID приложения выше — для кода Secret не нужен.
                  </span>
                )}
                {app.configured && (
                  <a
                    href={`/api/integrations/twitch/oauth/start?next=${encodeURIComponent(nextPath)}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-twitch/30 bg-twitch/[0.07] px-3.5 py-2 text-[0.74rem] font-extrabold text-twitch-deep transition hover:border-twitch hover:bg-twitch hover:text-white"
                  >
                    <PlugZap size={14} /> OAuth с redirect
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setManualOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-cream-50 px-3 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400"
                >
                  <KeyRound size={14} /> Вставить токен
                </button>
              </>
            )}
          </>
        ) : (
          <span className="text-[0.78rem] font-bold text-tea-900/60">Войдите, чтобы управлять релеем и токеном.</span>
        )}
      </div>

      {device && authed && (
        <div className="pop-in mt-3 rounded-xl border border-twitch/25 bg-twitch/[0.05] p-3.5">
          <p className="text-[0.7rem] font-black uppercase tracking-[0.16em] text-twitch-deep">Подключение по коду</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-xl bg-white px-4 py-2 font-mono text-xl font-black tracking-[0.2em] text-tea-950 shadow-sm">
              {device.userCode}
            </span>
            <CopyButton text={device.userCode}>Копировать код</CopyButton>
            <a
              href={device.verificationUri}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-twitch px-3 py-2 text-[0.74rem] font-extrabold text-white transition hover:brightness-110"
            >
              <ExternalLink size={13} /> Открыть twitch.tv/activate
            </a>
            <span className="ml-auto inline-flex items-center gap-1.5 text-[0.72rem] font-extrabold tabular-nums text-tea-800/60">
              {deviceLeft > 0 ? (
                <>
                  <Loader2 size={12} className="animate-spin" /> ждём подтверждения · {deviceClock}
                </>
              ) : (
                "код истёк"
              )}
            </span>
          </div>
          <p className="mt-2 text-[0.7rem] font-semibold leading-relaxed text-tea-900/55">
            Введите код на twitch.tv/activate под аккаунтом стримера и нажмите «Authorize». Приложение само заметит
            подтверждение и подключит чат — страницу можно не закрывать. Redirect URI и https для этого способа не нужны.
          </p>
          <button
            type="button"
            onClick={() => setDevice(null)}
            className="mt-2 text-[0.7rem] font-extrabold text-berry underline decoration-berry/40 underline-offset-2"
          >
            Отменить
          </button>
        </div>
      )}

      {manualOpen && authed && (
        <form onSubmit={connectToken} className="mt-3 rounded-xl border border-dashed border-tea-700/20 bg-cream-50/70 p-3">
          <label className="field-label !text-[0.66rem]" htmlFor="tw-token">
            OAuth-токен Twitch с правом chat:read
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="tw-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="oauth:xxxxxxxxxxxxxxxxxxxxxx"
              className="field-input min-w-0 flex-1 font-mono text-[0.76rem]"
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="submit"
              disabled={busy !== null || token.trim().length < 10}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-800 active:scale-95 disabled:opacity-50"
            >
              {busy === "token" ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />}
              Проверить и подключить
            </button>
          </div>
          <p className="mt-1.5 text-[0.68rem] font-semibold leading-relaxed text-tea-900/50">
            Токен проверяется через id.twitch.tv/oauth2/validate и хранится в локальной базе. Подойдёт любой user-токен с
            правом chat:read (chat:edit не обязателен — приложение только читает чат). После проверки релей сразу
            переподключается от вашего имени.
          </p>
        </form>
      )}

      <p className="mt-2 text-[0.72rem] font-semibold text-tea-900/50">
        Слушает команды: !чай, !сахар, !гладить, !поговорить, !спой, !трясти, !помыть, !помириться, !кд, !имя.
        Без токена релей тоже работает — анонимно.
      </p>
    </div>
  );
}
