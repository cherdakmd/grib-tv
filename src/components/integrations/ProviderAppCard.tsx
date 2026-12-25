"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, KeyRound, Loader2, Save, ShieldCheck, Trash2 } from "lucide-react";
import { cn } from "@/lib/game";
import type { ProviderAppView } from "@/lib/integrations/apps";
import { CopyButton } from "@/components/controls";

// ===========================================================================
// ProviderAppCard — «создайте приложение и вставьте два значения».
// The card that replaces editing .env: Client ID / Secret / Redirect URI for
// Twitch and DonationAlerts, saved straight into the database.
// ===========================================================================

const SOURCE_LABEL: Record<ProviderAppView["source"], string> = {
  db: "сохранено в интерфейсе",
  env: "из переменных окружения",
  mixed: "часть из интерфейса, часть из окружения",
  none: "не настроено",
};

export default function ProviderAppCard({
  app,
  authed,
  compact = false,
  nextPath = "/integrations",
}: {
  app: ProviderAppView;
  authed: boolean;
  compact?: boolean;
  nextPath?: string;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState(app.clientId);
  const [clientSecret, setClientSecret] = useState("");
  const [redirectUri, setRedirectUri] = useState(app.redirectUri);
  const [pending, setPending] = useState<null | "save" | "clear">(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending("save");
    setNotice(null);
    try {
      const res = await fetch("/api/integrations/apps", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: app.provider, clientId, clientSecret: clientSecret || undefined, redirectUri }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось сохранить (${res.status})`);
      setClientSecret("");
      setNotice({ tone: "ok", text: "Приложение сохранено — теперь можно подключаться." });
      router.refresh();
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Ошибка сохранения" });
    } finally {
      setPending(null);
    }
  };

  const clear = async () => {
    setPending("clear");
    setNotice(null);
    try {
      const res = await fetch(`/api/integrations/apps?provider=${app.provider}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setClientId("");
      setClientSecret("");
      setNotice({ tone: "ok", text: "Ключи удалены из приложения." });
      router.refresh();
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Ошибка удаления" });
    } finally {
      setPending(null);
    }
  };

  // Twitch can be saved with Client ID alone: Device Code Flow (type «Public»)
  // does not use the secret at all. The secret is only needed for OAuth+redirect.
  const configured = Boolean(clientId && (clientSecret || app.hasSecret || app.provider === "twitch"));
  const currentOrigin = (() => {
    try {
      return new URL(redirectUri || app.redirectUri).origin;
    } catch {
      return "http://localhost:3789";
    }
  })();

  return (
    <div className={cn("rounded-2xl border bg-white/75 p-4", app.configured ? "border-leaf/30" : "border-tea-700/12")}>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-tea-950 text-cream-50">
          <KeyRound size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-[0.86rem] font-extrabold text-tea-950">Своё приложение {app.label}</p>
          <p className="text-[0.7rem] font-semibold text-tea-900/55">
            Client ID и Secret из кабинета разработчика — без правки .env
          </p>
        </div>
        <span
          className={cn(
            "ml-auto rounded-full px-2.5 py-1 text-[0.6rem] font-black uppercase tracking-wider",
            app.configured ? "bg-leaf/15 text-[#3f6b28]" : "bg-amber-400/20 text-[#9a6a08]",
          )}
        >
          {app.configured ? SOURCE_LABEL[app.source] : app.provider === "twitch" ? "нужен Client ID" : "нужны ключи"}
        </span>
      </div>

      {!compact && (
        <ol className="mt-3 flex flex-col gap-1 text-[0.76rem] font-semibold text-tea-900/70">
          {app.hints.map((hint, i) => (
            <li key={hint} className="flex gap-2">
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-tea-500/15 text-[0.6rem] font-black text-tea-700">
                {i + 1}
              </span>
              {hint}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href={app.consoleUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-tea-700/20 bg-cream-50 px-2.5 py-1.5 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400 hover:text-tea-700"
        >
          <ExternalLink size={13} /> {app.consoleLabel}
        </a>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-tea-950/[0.05] px-2.5 py-1.5">
          <code className="min-w-0 flex-1 truncate font-mono text-[0.66rem] text-tea-800">{redirectUri || app.redirectUri}</code>
          <CopyButton text={redirectUri || app.redirectUri}>Redirect URI</CopyButton>
        </div>
      </div>

      {app.provider === "twitch" && !/^https:\/\/|^http:\/\/localhost(?::\d+)?\//.test(redirectUri || app.redirectUri) && (
        <p className="mt-2 rounded-lg bg-amber-400/10 px-2.5 py-2 text-[0.7rem] font-bold leading-relaxed text-[#8a6208]">
          Twitch принимает только <span className="font-mono">https://</span>, а для локального ПК — строго{" "}
          <span className="font-mono">http://localhost</span>. Адрес со <span className="font-mono">127.0.0.1</span> консоль
          отклонит: откройте пульт по <span className="font-mono">{currentOrigin}</span> (в приложении это уже так) и
          скопируйте адрес заново.
        </p>
      )}

      {!compact && (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-semibold text-tea-900/45">
          <ShieldCheck size={13} className="text-leaf" /> Права: {app.scopes.join(", ")}
        </p>
      )}

      {authed ? (
        <form onSubmit={save} className="mt-3 flex flex-col gap-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="field-label !text-[0.64rem]" htmlFor={`${app.provider}-id`}>
                Client ID
              </label>
              <input
                id={`${app.provider}-id`}
                className="field-input font-mono text-[0.78rem]"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={app.envFallback.clientId || "например, 1a2b3c4d5e…"}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label className="field-label !text-[0.64rem]" htmlFor={`${app.provider}-secret`}>
                Client Secret{" "}
                {app.hasSecret && <span className="normal-case text-leaf">· сохранён ({app.secretMasked})</span>}
              </label>
              <input
                id={`${app.provider}-secret`}
                type="password"
                className="field-input font-mono text-[0.78rem]"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={app.hasSecret ? "оставьте пустым, чтобы не менять" : "вставьте секрет"}
                autoComplete="off"
                spellCheck={false}
              />
              {app.provider === "twitch" && (
                <p className="mt-1 text-[0.66rem] font-semibold leading-snug text-tea-900/50">
                  Для подключения по коду секрет не нужен: подойдёт приложение любого типа (<b>Public</b> и <b>Confidential</b>), сохраните
                  только Client ID и нажмите «Подключить по коду». Secret понадобится лишь для OAuth с redirect URI.
                </p>
              )}
            </div>
          </div>
          <details className="group">
            <summary className="cursor-pointer text-[0.7rem] font-extrabold text-tea-600 hover:text-tea-500">
              Redirect URI вручную
            </summary>
            <input
              className="field-input mt-2 font-mono text-[0.74rem]"
              value={redirectUri}
              onChange={(e) => setRedirectUri(e.target.value)}
              placeholder={app.redirectUri}
              spellCheck={false}
              aria-label="Redirect URI"
            />
          </details>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={pending !== null || !configured}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-3.5 py-2 text-[0.74rem] font-extrabold text-cream-50 transition hover:bg-tea-800 active:scale-95 disabled:opacity-50"
            >
              {pending === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Сохранить приложение
            </button>
            {(app.source === "db" || app.source === "mixed") && (
              <button
                type="button"
                onClick={clear}
                disabled={pending !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-berry/25 bg-berry/[0.07] px-3 py-2 text-[0.72rem] font-extrabold text-berry transition hover:bg-berry hover:text-white active:scale-95 disabled:opacity-50"
              >
                {pending === "clear" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Удалить ключи
              </button>
            )}
            {app.envFallback.hasSecret && app.source !== "db" && (
              <span className="text-[0.68rem] font-semibold text-tea-900/50">
                В окружении уже задан клиент {app.envFallback.clientId} — можно пользоваться им.
              </span>
            )}
          </div>
        </form>
      ) : (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
          Войдите в аккаунт, чтобы сохранить ключи приложения.{" "}
          <a href={`/login?next=${encodeURIComponent(nextPath)}`} className="underline underline-offset-2">
            Войти
          </a>
        </p>
      )}

      {notice && (
        <p
          className={cn(
            "mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.72rem] font-bold",
            notice.tone === "ok" ? "bg-leaf/10 text-[#3f6b28]" : "bg-berry/10 text-berry",
          )}
        >
          {notice.tone === "ok" && <Check size={13} />}
          {notice.text}
        </p>
      )}
    </div>
  );
}
