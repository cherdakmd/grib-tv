"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Circle,
  FlaskConical,
  Loader2,
  MonitorPlay,
  PartyPopper,
  RefreshCw,
  Rocket,
  Save,
  Sparkles,
  UserRound,
} from "lucide-react";
import { cn, LOOK_PRESETS, TEA_OPTIONS } from "@/lib/game";
import type { SetupSnapshot } from "@/lib/setup";
import TwitchCard from "@/components/integrations/TwitchCard";
import ChannelRewardsCard from "@/components/integrations/ChannelRewardsCard";
import DonationsCard from "@/components/integrations/DonationsCard";
import ProviderAppCard from "@/components/integrations/ProviderAppCard";
import ObsSources from "@/components/ObsSources";

// ===========================================================================
// SetupWizard — поэтапный установщик для сайта (/setup).
//   1. Аккаунт → 2. Гриб → 3. Twitch → 4. Донаты → 5. OBS
// Прогресс сохраняется в app_settings, шаги загораются по реальному состоянию.
// ===========================================================================

const STEP_ICONS = [<UserRound size={16} key="u" />, <FlaskConical size={16} key="f" />, <Sparkles size={16} key="s" />, <Rocket size={16} key="r" />, <MonitorPlay size={16} key="m" />];

export default function SetupWizard({ initial, base }: { initial: SetupSnapshot; base: string }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<SetupSnapshot>(initial);
  const [step, setStep] = useState(initial.status.completed ? initial.status.steps.length - 1 : initial.status.currentStep);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [channel, setChannel] = useState(initial.status.settings.twitchChannel);
  const [quickName, setQuickName] = useState("Бабуля");
  const [quickTea, setQuickTea] = useState("black");
  const [overlayAck, setOverlayAck] = useState(initial.status.settings.setupOverlayDone);

  const authed = Boolean(snapshot.session);
  const steps = snapshot.status.steps;
  const current = steps[step];

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/setup", { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (j?.status) setSnapshot(j as SetupSnapshot);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void reload(), 8000);
    return () => clearInterval(t);
  }, [authed, reload]);

  const patchSetup = async (body: Record<string, unknown>, quiet = true) => {
    if (!authed) return;
    try {
      const res = await fetch("/api/integrations/setup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!quiet) setNotice({ tone: "err", text: j.error || `Ошибка (${res.status})` });
        return;
      }
      if (j.snapshot) setSnapshot(j.snapshot as SetupSnapshot);
    } catch {
      /* ignore */
    }
  };

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, next));
    setStep(clamped);
    setNotice(null);
    void patchSetup({ step: clamped });
  };

  const saveChannel = async () => {
    setBusy("channel");
    setNotice(null);
    try {
      const res = await fetch("/api/integrations/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ twitchChannel: channel }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setNotice({ tone: "ok", text: `Канал ${channel} сохранён. Теперь подключите чат кнопкой ниже.` });
      router.refresh();
      await reload();
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Не удалось сохранить канал" });
    } finally {
      setBusy(null);
    }
  };

  const quickCreate = async () => {
    setBusy("mushroom");
    setNotice(null);
    try {
      const preset = LOOK_PRESETS[Math.floor(Math.random() * LOOK_PRESETS.length)];
      const res = await fetch("/api/mushrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: quickName.trim() || "Новый гриб",
          teaType: quickTea,
          isActive: true,
          isPublic: true,
          growth: 38,
          health: 82,
          happiness: 74,
          fermentation: 45,
          sugarGrams: 90,
          volumeMl: 1200,
          ageDays: 10,
          ...preset.look,
          notes: "Быстрый старт из мастера настройки — доработайте внешность в студии.",
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось создать гриб (${res.status})`);
      setNotice({ tone: "ok", text: `Гриб «${j.mushroom?.name ?? quickName}» создан и выведен в эфир.` });
      await reload();
      router.refresh();
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Ошибка создания" });
    } finally {
      setBusy(null);
    }
  };

  const setActive = async (id: string) => {
    setBusy(`activate-${id}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/mushrooms/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка (${res.status})`);
      setNotice({ tone: "ok", text: `Гриб «${j.mushroom?.name ?? ""}» теперь в эфире.` });
      await reload();
      router.refresh();
    } catch (err) {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : "Ошибка" });
    } finally {
      setBusy(null);
    }
  };

  const markOverlay = async (done: boolean) => {
    setOverlayAck(done);
    await patchSetup({ overlayDone: done });
  };

  const finish = async () => {
    setBusy("finish");
    setNotice(null);
    try {
      await patchSetup({ completed: true, step: steps.length - 1, overlayDone: overlayAck });
      setNotice({ tone: "ok", text: "Настройка завершена! Гриб готов к эфиру." });
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const restart = async () => {
    setBusy("restart");
    try {
      await patchSetup({ reset: true });
      setStep(0);
      setNotice({ tone: "ok", text: "Мастер сброшен — можно пройти заново." });
    } finally {
      setBusy(null);
    }
  };

  const done = snapshot.status.completed;
  const activeMushroom = snapshot.mushrooms.find((m) => m.isActive);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Мастер настройки · 5 шагов</p>
          <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">Поэтапная установка</h1>
          <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
            От чистого аккаунта до живого эфира: гриб, Twitch-чат, донаты и оверлей в OBS. Каждый шаг отмечается сам, когда
            всё действительно работает.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-tea-950 px-3.5 py-1.5 font-display text-[0.72rem] font-black text-cream-50">
            {snapshot.status.completedCount} / {steps.length}
          </span>
          {authed && (
            <button
              type="button"
              onClick={restart}
              disabled={busy !== null}
              className="rounded-full border border-tea-700/20 bg-white/70 px-3 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-60"
            >
              {busy === "restart" ? "Сброс…" : "Пройти заново"}
            </button>
          )}
        </div>
      </div>

      {/* progress rail */}
      <ol className="mt-6 grid grid-cols-5 gap-1.5 sm:gap-2">
        {steps.map((s) => {
          const active = s.index === step;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => goTo(s.index)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center transition sm:flex-row sm:gap-2 sm:px-3",
                  active ? "border-tea-500/50 bg-tea-500/10 ring-2 ring-tea-500/20" : "border-tea-700/12 bg-white/60 hover:border-tea-400/50",
                )}
              >
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.7rem] font-black",
                    s.done ? "bg-leaf text-white" : active ? "bg-tea-950 text-cream-50" : "bg-tea-950/[0.07] text-tea-800/60",
                  )}
                >
                  {s.done ? <Check size={14} /> : STEP_ICONS[s.index]}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.64rem] font-extrabold text-tea-900 sm:text-[0.72rem]">{s.title}</span>
                  <span className="hidden text-[0.58rem] font-semibold text-tea-900/45 sm:block">
                    {s.done ? "готово" : s.optional ? "по желанию" : "шаг " + (s.index + 1)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-tea-700/12">
        <div className="h-full rounded-full bg-gradient-to-r from-tea-500 via-leaf to-leaf transition-all" style={{ width: `${snapshot.status.percent}%` }} />
      </div>

      {notice && (
        <div
          className={cn(
            "pop-in mt-4 rounded-2xl border px-4 py-3 text-[0.82rem] font-bold",
            notice.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
          )}
          role="status"
        >
          {notice.text}
        </div>
      )}

      {done && step === steps.length - 1 && (
        <div className="pop-in mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-leaf/30 bg-leaf/10 px-4 py-3">
          <PartyPopper size={20} className="text-[#3f6b28]" />
          <p className="min-w-0 flex-1 text-[0.84rem] font-extrabold text-[#3f6b28]">
            Мастер пройден. Гриб «{activeMushroom?.name ?? "—"}» в эфире, интеграции настроены.
          </p>
          <Link href="/" className="rounded-xl bg-leaf px-4 py-2 text-[0.74rem] font-extrabold text-white transition hover:brightness-110">
            Открыть симулятор
          </Link>
        </div>
      )}

      {/* ------------------------------- STEP BODY ------------------------------ */}
      <section className="grib-card mt-5 p-5 sm:p-7">
        <header className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-tea-500/12 text-tea-700">
            {STEP_ICONS[current.index]}
          </span>
          <div className="min-w-0">
            <p className="text-[0.62rem] font-black uppercase tracking-[0.22em] text-tea-500">
              Шаг {current.index + 1} из {steps.length}
            </p>
            <h2 className="font-display text-xl font-black text-tea-950 sm:text-2xl">{current.title}</h2>
          </div>
          <span
            className={cn(
              "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider",
              current.done ? "bg-leaf/15 text-[#3f6b28]" : "bg-amber-400/20 text-[#9a6a08]",
            )}
          >
            {current.done ? <CircleCheck size={13} /> : <Circle size={13} />}
            {current.done ? "готово" : "к настройке"}
          </span>
        </header>
        <p className="mt-2 max-w-2xl text-[0.84rem] font-semibold leading-relaxed text-tea-900/60">{current.subtitle}</p>

        <div className="mt-5">
          {/* ------------------------------ 1. ACCOUNT ----------------------------- */}
          {current.id === "account" && (
            <div className="flex flex-col gap-4">
              {authed ? (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-leaf/25 bg-leaf/[0.06] px-4 py-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-leaf text-white">
                    <Check size={18} />
                  </span>
                  <div>
                    <p className="text-[0.9rem] font-extrabold text-tea-950">{snapshot.session?.displayName || snapshot.session?.username}</p>
                    <p className="text-[0.72rem] font-semibold text-tea-900/55">{snapshot.session?.email}</p>
                  </div>
                  <p className="ml-auto text-[0.72rem] font-semibold text-tea-900/50">Настройки и грибы привязаны к этому аккаунту.</p>
                </div>
              ) : (
                <>
                  <div className="rounded-2xl border border-dashed border-tea-700/25 bg-cream-50/70 p-4">
                    <p className="text-[0.86rem] font-extrabold text-tea-950">Войдите или зарегистрируйтесь</p>
                    <p className="mt-1 text-[0.78rem] font-semibold text-tea-900/60">
                      Аккаунт нужен, чтобы сохранять ключи приложений, токены и прогресс мастера. Демо-доступ:{" "}
                      <span className="font-mono">demo@grib.lab</span> / <span className="font-mono">demo1234</span>.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href="/register?next=/setup" className="rounded-xl bg-tea-950 px-4 py-2.5 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800">
                        Создать аккаунт
                      </Link>
                      <Link href="/login?next=/setup" className="rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.78rem] font-extrabold text-tea-800 transition hover:border-tea-400">
                        Войти
                      </Link>
                      <button
                        type="button"
                        onClick={() => void reload()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.78rem] font-extrabold text-tea-800 transition hover:border-tea-400"
                      >
                        <RefreshCw size={14} /> Я уже вошёл
                      </button>
                    </div>
                  </div>
                  <p className="text-[0.74rem] font-semibold text-tea-900/50">
                    В десктоп-приложении всё работает локально: аккаунт и база живут на вашем ПК.
                  </p>
                </>
              )}
            </div>
          )}

          {/* ------------------------------ 2. MUSHROOM ---------------------------- */}
          {current.id === "mushroom" && (
            <div className="flex flex-col gap-4">
              {snapshot.mushrooms.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {snapshot.mushrooms.map((m) => (
                    <div
                      key={m.id}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5",
                        m.isActive ? "border-leaf/40 bg-leaf/[0.07]" : "border-tea-700/12 bg-white/70",
                      )}
                    >
                      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", m.isActive ? "bg-leaf" : "bg-tea-950/15")} />
                      <span className="min-w-0 flex-1 truncate text-[0.8rem] font-extrabold text-tea-950">{m.name}</span>
                      {m.isActive ? (
                        <span className="shrink-0 text-[0.66rem] font-black uppercase tracking-wide text-[#3f6b28]">в эфире</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void setActive(m.id)}
                          disabled={busy !== null}
                          className="shrink-0 rounded-lg bg-tea-950 px-2.5 py-1 text-[0.68rem] font-extrabold text-cream-50 transition hover:bg-tea-800 disabled:opacity-60"
                        >
                          {busy === `activate-${m.id}` ? "…" : "В эфир"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-2xl border border-dashed border-tea-700/25 bg-cream-50/70 p-4">
                <p className="flex items-center gap-1.5 text-[0.82rem] font-extrabold text-tea-950">
                  <Sparkles size={15} className="text-tea-600" /> Быстрый старт: один клик
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_180px]">
                  <input className="field-input" value={quickName} onChange={(e) => setQuickName(e.target.value)} maxLength={60} placeholder="Имя гриба" aria-label="Имя нового гриба" />
                  <select className="field-input" value={quickTea} onChange={(e) => setQuickTea(e.target.value)} aria-label="Сорт чая">
                    {TEA_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={quickCreate}
                    disabled={busy !== null || !authed}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-tea-600 to-tea-400 px-4 py-2.5 text-[0.78rem] font-extrabold text-white transition hover:brightness-105 disabled:opacity-60"
                  >
                    {busy === "mushroom" ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
                    Создать и вывести в эфир
                  </button>
                  <Link href={authed ? "/mushrooms/new" : "/login?next=/mushrooms/new"} className="text-[0.74rem] font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-4">
                    Полный редактор SCOBY
                  </Link>
                </div>
                {!authed && <p className="mt-2 text-[0.72rem] font-semibold text-berry">Сначала войдите на шаге 1.</p>}
              </div>
            </div>
          )}

          {/* ------------------------------- 3. БАЛЛЫ ------------------------------ */}
          {current.id === "points" && (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-tea-700/12 bg-cream-50/70 p-4">
                <label className="field-label !text-[0.68rem]" htmlFor="setup-channel">
                  Имя вашего Twitch-канала
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="setup-channel"
                    className="field-input min-w-0 flex-1"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value.replace(/^@/, "").trim())}
                    maxLength={40}
                    placeholder="grib_lab_tv"
                  />
                  <button
                    type="button"
                    onClick={saveChannel}
                    disabled={busy !== null || !authed || channel.trim().length < 2}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800 disabled:opacity-60"
                  >
                    {busy === "channel" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Сохранить канал
                  </button>
                </div>
                <p className="mt-1.5 text-[0.7rem] font-semibold text-tea-900/50">
                  Токен нужен ради наград за баллы: без права на управление наградами зритель не сможет потратить баллы.
                  Команды чата не используются — гриб слушает только донаты и баллы.
                </p>
                <p className="mt-2 rounded-lg bg-amber-400/10 px-2.5 py-2 text-[0.7rem] font-bold leading-relaxed text-[#8a6208]">
                  OAuth в Twitch требует <span className="font-mono">https://</span>, а для ПК — строго{" "}
                  <span className="font-mono">http://localhost</span>. Адрес с{" "}
                  <span className="font-mono">127.0.0.1</span> консоль отклонит. Скопируйте Redirect URI из карточки
                  «Своё приложение Twitch» ниже; если redirect не проходит — подключитесь по токену, он работает без него.
                </p>
              </div>

              <TwitchCard
                status={snapshot.twitch}
                app={snapshot.twitch.app}
                authed={authed}
                nextPath="/setup"
              />

              <div id="rewards" className="scroll-mt-24">
                <ChannelRewardsCard authed={authed} />
              </div>

              <details className="rounded-2xl border border-tea-700/12 bg-white/70 p-4">
                <summary className="cursor-pointer text-[0.8rem] font-extrabold text-tea-950">
                  Своё приложение Twitch (Client ID / Secret)
                </summary>
                <div className="mt-3">
                  <ProviderAppCard app={snapshot.twitch.app} authed={authed} compact nextPath="/setup" />
                </div>
              </details>
            </div>
          )}

          {/* ------------------------------ 4. DONATIONS --------------------------- */}
          {current.id === "donations" && (
            <div className="flex flex-col gap-4">
              <DonationsCard
                status={snapshot.donationalerts}
                app={snapshot.donationalerts.app}
                authed={authed}
                webhook={snapshot.webhook}
                webhookBase={base}
                nextPath="/setup"
              />
              <details className="rounded-2xl border border-tea-700/12 bg-white/70 p-4">
                <summary className="cursor-pointer text-[0.8rem] font-extrabold text-tea-950">
                  Своё приложение DonationAlerts (Client ID / Secret)
                </summary>
                <div className="mt-3">
                  <ProviderAppCard app={snapshot.donationalerts.app} authed={authed} compact nextPath="/setup" />
                </div>
              </details>
              <p className="rounded-xl bg-cream-50/80 px-3.5 py-2.5 text-[0.74rem] font-semibold leading-relaxed text-tea-900/60">
                Шаг необязательный: без донатов гриб живёт на наградах за баллы. Но именно донаты включают крупные эффекты и
                мифические мутации.
              </p>
            </div>
          )}

          {/* -------------------------------- 5. OBS ------------------------------ */}
          {current.id === "obs" && (
            <div className="flex flex-col gap-4">
              <ObsSources />
              <div className="rounded-2xl border border-tea-700/12 bg-cream-50/70 p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={overlayAck}
                    onChange={(e) => void markOverlay(e.target.checked)}
                    className="mt-0.5 h-5 w-5 accent-tea-600"
                  />
                  <span>
                    <span className="block text-[0.84rem] font-extrabold text-tea-950">Я добавил источник в OBS и вижу банку</span>
                    <span className="block text-[0.72rem] font-semibold text-tea-900/55">
                      Отметьте, чтобы мастер запомнил шаг. Оверлей можно проверить и в десктоп-приложении — поверх всех окон.
                    </span>
                  </span>
                </label>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={finish}
                    disabled={busy !== null || !authed}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-leaf to-[#7bb252] px-4 py-2.5 text-[0.78rem] font-extrabold text-white transition hover:brightness-105 disabled:opacity-60"
                  >
                    {busy === "finish" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    Завершить настройку
                  </button>
                  <Link href="/download" className="text-[0.74rem] font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-4">
                    Скачать приложение для ПК
                  </Link>
                </div>
                {!authed && <p className="mt-2 text-[0.72rem] font-semibold text-berry">Войдите, чтобы сохранить прогресс.</p>}
              </div>
            </div>
          )}
        </div>

        {/* nav */}
        <footer className="mt-6 flex items-center justify-between gap-2 border-t border-tea-700/10 pt-4">
          <button
            type="button"
            onClick={() => goTo(step - 1)}
            disabled={step === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.76rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-40"
          >
            <ArrowLeft size={14} /> Назад
          </button>
          <p className="hidden text-[0.7rem] font-semibold text-tea-900/45 sm:block">
            {current.done ? "Шаг выполнен — можно идти дальше." : "Выполните действие выше или пропустите шаг."}
          </p>
          {step < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => goTo(step + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
            >
              Дальше <ArrowRight size={14} />
            </button>
          ) : (
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-800">
              К симулятору <ArrowRight size={14} />
            </Link>
          )}
        </footer>
      </section>
    </div>
  );
}
