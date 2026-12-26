"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, KeyRound, Loader2, PlugZap, RefreshCw, Smartphone, Unplug } from "lucide-react";
import { cn } from "@/lib/game";
import { TwitchIcon } from "@/components/BrandIcons";
import type { TwitchStatus } from "@/lib/integrations/twitch";
import type { ProviderAppView } from "@/lib/integrations/apps";
import { CopyButton } from "@/components/controls";

type DeviceSession = { id: string; userCode: string; verificationUri: string; expiresIn: number; interval: number };

export default function TwitchCard({
  status: initialStatus,
  app,
  authed,
  nextPath = "/integrations",
}: {
  status: TwitchStatus;
  app: ProviderAppView;
  authed: boolean;
  nextPath?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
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
      setMessage({ tone: "ok", text: `Токен принят: аккаунт ${j.login ?? "подключён"}. Можно создавать награды за баллы.` });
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
      setStatus((s) => ({ ...s, connected: false, login: null, mode: null, expiresAt: null, expired: false }));
      setMessage({ tone: "ok", text: "Токен Twitch удалён. Награды за баллы и донаты продолжат работать после повторного подключения." });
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
  const account = status.login ? `@${status.login}` : null;

  return (
    <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-twitch to-twitch-deep text-white">
          <TwitchIcon size={19} />
        </span>
        <div className="min-w-0">
          <p className="text-[0.9rem] font-extrabold text-tea-950">Twitch и баллы канала</p>
          <p className="text-[0.72rem] font-semibold text-tea-900/55">
            {status.connected ? `подключено от ${account ?? "токена"}` : "токен не подключён"}
          </p>
        </div>
        <span
          className={cn(
            "ml-auto rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider",
            status.connected ? "bg-leaf/15 text-[#3f6b28]" : "bg-amber-400/20 text-[#9a6a08]",
          )}
        >
          {status.connected ? "готово" : "не подключено"}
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
        {authed ? (
          <>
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
          <span className="text-[0.78rem] font-bold text-tea-900/60">Войдите, чтобы управлять токеном Twitch.</span>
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
            подтверждение и подключит канал — страницу можно не закрывать. Redirect URI и https для этого способа не нужны.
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
            OAuth-токен Twitch (права: баллы канала)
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
            Токен проверяется через id.twitch.tv/oauth2/validate и хранится в локальной базе. Нужен user-токен канала с
            правом channel:manage:redemptions — без него награды за баллы не создать. Чат приложение не читает и не пишет.
          </p>
        </form>
      )}

      <p className="mt-2 text-[0.72rem] font-semibold text-tea-900/50">
        Команды чата отключены с версии 1.15.0: гриб реагирует только на донаты и награды за баллы канала. Twitch нужен
        ради баллов — чат приложение даже не подключает.
      </p>
    </div>
  );
}
