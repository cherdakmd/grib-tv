"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Heart, Loader2, SendHorizontal, User, Wand2 } from "lucide-react";
import {
  cn,
  effectForAmount,
  formatAmount,
  type BundleDTO,
  type EffectDTO,
  type EventDTO,
} from "@/lib/game";
import EventFeed from "./EventFeed";
import DonationGoalCard from "./DonationGoalCard";
import TamagotchiPanel, { type CareAction } from "./TamagotchiPanel";
import GoalBar from "./GoalBar";
import ToxicityMeter from "./ToxicityMeter";
import EffectIcon from "./EffectIcon";
import TankStage, { type Floater } from "./TankStage";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";
import { DEFAULT_SOUND, type SoundSettings } from "@/lib/sound";
import { useSoundCues, useSoundSettings } from "@/lib/use-sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import { useChatterSpeech, useEventSpeech } from "@/lib/use-speech";

const DELTA_SHORT: Record<string, string> = {
  health: "ЗДР",
  growth: "РОСТ",
  happiness: "НАСТР",
  fermentation: "БРОЖ",
  sugarGrams: "САХАР",
  volumeMl: "ОБЪЁМ",
};

const DONATION_PRESETS = [99, 300, 1000, 5000];

type Tab = "donate" | "points" | "actions";

function mergeEvents(prev: EventDTO[], incoming: EventDTO[]): EventDTO[] {
  const map = new Map<string, EventDTO>();
  for (const e of prev) map.set(e.id, e);
  for (const e of incoming) map.set(e.id, e);
  return Array.from(map.values())
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, 40);
}

export default function Simulator({
  sound = DEFAULT_SOUND,
  speech = DEFAULT_SPEECH,
  art = null,
}: {
  sound?: SoundSettings;
  /** Синтез речи: гриб говорит вслух (см. lib/speech.ts). */
  speech?: SpeechSettings;
  art?: string | null;
}) {
  // Звук: настройки (серверные + локальная копия) и озвучка новых событий журнала.
  const { settings: soundSettings } = useSoundSettings(sound);
  const [data, setData] = useState<BundleDTO | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("donate");

  const [nick, setNick] = useState("");
  const [donorName, setDonorName] = useState("");
  const [amount, setAmount] = useState(300);
  const [donMsg, setDonMsg] = useState("");

  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [banner, setBanner] = useState<EventDTO | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewers, setViewers] = useState(1284);

  const floaterId = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load persisted nicknames.
  useEffect(() => {
    try {
      setNick(window.localStorage.getItem("grib_nick") || `zritel_${Math.floor(1000 + Math.random() * 9000)}`);
      setDonorName(window.localStorage.getItem("grib_donor") || "");
    } catch {
      setNick(`zritel_${Math.floor(1000 + Math.random() * 9000)}`);
    }
  }, []);

  useEffect(() => {
    try {
      if (nick) window.localStorage.setItem("grib_nick", nick);
    } catch {
      /* storage unavailable */
    }
  }, [nick]);

  useEffect(() => {
    try {
      if (donorName) window.localStorage.setItem("grib_donor", donorName);
    } catch {
      /* storage unavailable */
    }
  }, [donorName]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/mushrooms/active", { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось загрузить гриб (${res.status})`);
      setData((prev) =>
        prev
          ? { ...j, events: mergeEvents(prev.events, j.events ?? []) }
          : (j as BundleDTO),
      );
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Ошибка связи с лабораторией");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), 4000);
    return () => clearInterval(poll);
  }, [refresh]);

  // Каждое новое событие журнала получает свой сигнал (если звук не выключен).
  useSoundCues(data?.events, soundSettings, art);

  // Голос гриба: комментирует события и иногда говорит свою реплику из гардероба.
  const voice = useEventSpeech(data?.events, speech);
  // Интервал болтовни настраивается в «Голос и реплики → Просто».
  useChatterSpeech(speech, data?.mushroom?.mood, data?.mushroom?.replica, Math.max(30, speech.chatterSeconds ?? 90) * 1000);

  // Cooldown countdown.
  useEffect(() => {
    const t = setInterval(() => {
      setCooldowns((c) => {
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(c)) if (v > 1) next[k] = v - 1;
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Simulated live viewer count drift.
  useEffect(() => {
    const t = setInterval(() => {
      setViewers((v) => Math.max(412, v + Math.floor(Math.random() * 23) - 10));
    }, 2600);
    return () => clearInterval(t);
  }, []);

  const pushFeedback = useCallback((ev: EventDTO) => {
    const chips = Object.entries(ev.deltas ?? {}).filter(([, v]) => Number(v) !== 0);
    const made: Floater[] = chips.slice(0, 4).map(([k, v]) => ({
      id: ++floaterId.current,
      text: `${DELTA_SHORT[k] ?? k} ${Number(v) > 0 ? "+" : ""}${v}`,
      tone: Number(v) >= 0 ? "good" : "bad",
      left: 26 + Math.random() * 46,
    }));
    if (made.length === 0) {
      made.push({ id: ++floaterId.current, text: ev.effectLabel.slice(0, 18), tone: "info", left: 34 + Math.random() * 32 });
    }
    setFloaters((f) => [...f, ...made]);
    const ids = new Set(made.map((x) => x.id));
    setTimeout(() => setFloaters((f) => f.filter((x) => !ids.has(x.id))), 1800);

    if (ev.source === "donation_alerts") {
      setBanner(ev);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      bannerTimer.current = setTimeout(() => setBanner(null), 5200);
    }
  }, []);

  const send = useCallback(
    async (
      payload: {
        source: "web" | "donation_alerts";
        actorName?: string;
        message?: string;
        effectCode?: string;
        amount?: number;
        currency?: string;
      },
      opts?: { cooldownCode?: string; cooldownSeconds?: number },
    ) => {
      setFormError(null);
      const key = opts?.cooldownCode ?? payload.effectCode ?? payload.source;
      setBusyCode(key);
      try {
        const res = await fetch("/api/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const j = await res.json().catch(() => ({}));
        if (res.status === 429) {
          setFormError(j.message ?? "Гриб ещё переваривает предыдущий эффект");
          if (opts?.cooldownCode) {
            setCooldowns((c) => ({ ...c, [opts.cooldownCode as string]: j.retryAfter ?? opts.cooldownSeconds ?? 3 }));
          }
          return;
        }
        if (!res.ok) throw new Error(j.error ?? `Ошибка сервера (${res.status})`);
        if (j.mushroom && j.event) {
          const ev = j.event as EventDTO;
          setData((prev) =>
            prev
              ? { ...prev, mushroom: j.mushroom as BundleDTO["mushroom"], events: mergeEvents(prev.events, [ev]) }
              : prev,
          );
          pushFeedback(ev);
          if (opts?.cooldownCode && opts.cooldownSeconds) {
            setCooldowns((c) => ({ ...c, [opts.cooldownCode as string]: opts.cooldownSeconds as number }));
          }
        }
      } catch (e) {
        setFormError(e instanceof Error ? e.message : "Не удалось связаться с грибом");
      } finally {
        setBusyCode(null);
      }
    },
    [pushFeedback],
  );

  const onDonate = (preset?: number) => {
    const value = preset ?? amount;
    if (!value || value < 1) {
      setFormError("Минимальная сумма доната — 1 ₽");
      return;
    }
    if (preset) setAmount(preset);
    void send({
      source: "donation_alerts",
      actorName: donorName.trim() || "Аноним",
      amount: value,
      currency: data?.settings.daCurrency ?? "RUB",
      message: donMsg.trim() || undefined,
    });
    setDonMsg("");
  };

  const freeEffects: EffectDTO[] =
    data?.effects.filter((e) => e.source === "free" && e.enabled).sort((a, b) => a.sortOrder - b.sortOrder) ?? [];

  const donationEvents = (data?.events ?? []).filter((e) => e.source === "donation_alerts");
  const pointsEvents = (data?.events ?? []).filter((e) => e.source === "channel_points");

  // Какой эффект сработает за выбранную сумму — та же формула, что на сервере
  // (effectForAmount): зритель видит последствия доната до отправки.
  const donatePreviewCode =
    data && Number.isFinite(amount) && amount > 0
      ? effectForAmount(
          amount,
          { mutate: data.settings.mutateThreshold, superFeed: data.settings.superFeedThreshold },
          { toxic: data.mushroom.mood === "toxic" },
        )
      : null;
  const donatePreview = donatePreviewCode ? data?.effects.find((e) => e.code === donatePreviewCode) ?? null : null;

  // Забота владельца: без кулдаунов чата, сразу в движок.
  const care = useCallback(
    async (action: CareAction) => {
      setBusyCode(`care:${action}`);
      setFormError(null);
      try {
        const res = await fetch("/api/care", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, mushroomId: data?.mushroom.id }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
        if (j.event) pushFeedback(j.event as EventDTO);
        await refresh();
      } catch (e) {
        setFormError(e instanceof Error ? e.message : "Не удалось позаботиться о грибе");
      } finally {
        setBusyCode(null);
      }
    },
    [data, pushFeedback, refresh],
  );

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: "donate", label: "Донаты", icon: <DonationAlertsMark size={17} /> },
    { id: "points", label: "Баллы канала", icon: <TwitchIcon size={16} /> },
    { id: "actions", label: "Воздействия", icon: <Wand2 size={16} /> },
  ];

  return (
    <section id="sim" className="relative mx-auto mt-12 max-w-7xl scroll-mt-24 px-4 sm:px-6">
      {loadError && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-berry/30 bg-berry/10 px-4 py-3 text-sm font-bold text-berry">
          <span className="min-w-0 flex-1">{loadError}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="shrink-0 rounded-xl border border-berry/30 bg-white/70 px-3 py-1.5 text-[0.76rem] font-extrabold text-berry transition hover:bg-white"
          >
            Повторить
          </button>
          <a
            href="/integrations#doctor"
            className="shrink-0 rounded-xl border border-berry/30 bg-white/70 px-3 py-1.5 text-[0.76rem] font-extrabold text-berry transition hover:bg-white"
          >
            Диагностика
          </a>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)]">
        {data ? (
          <div>
            <TankStage
              mushroom={data.mushroom}
              channel={data.settings.twitchChannel}
              viewers={viewers}
              floaters={floaters}
              banner={banner}
              events={data.events}
            />
            <TamagotchiPanel
              mushroom={data.mushroom}
              onCare={(action) => void care(action)}
              busy={busyCode?.startsWith("care:") ? busyCode.slice(5) : null}
            />
          </div>
        ) : (
          <div className="relative h-[560px] overflow-hidden rounded-[2rem] border border-tea-950/40 bg-gradient-to-b from-[#3a2410] to-[#1c0f05]">
            <div className="skeleton absolute left-1/2 top-10 h-8 w-56 -translate-x-1/2 rounded-full" />
            <div className="skeleton absolute left-1/2 top-28 h-[300px] w-[260px] -translate-x-1/2 rounded-[3rem]" />
            <div className="absolute bottom-6 left-5 right-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-[74px] rounded-2xl" />
              ))}
            </div>
          </div>
        )}

        {/* Control deck */}
        <div className="grib-card overflow-hidden">
          {data && (
            <div className="flex flex-col gap-2 border-b border-tea-700/10 bg-cream-100/60 px-4 py-3">
              <ToxicityMeter value={data.mushroom.toxicity} mood={data.mushroom.mood} />
              {data.goals?.find((g) => g.status === "active") && (
                <GoalBar goal={data.goals.find((g) => g.status === "active")!} compact />
              )}
            </div>
          )}
          <div className="grid grid-cols-3 gap-1 border-b border-tea-700/10 bg-cream-100/80 p-1.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setFormError(null);
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2.5 text-[0.66rem] font-black uppercase tracking-wide transition-all sm:px-2 sm:text-[0.72rem]",
                  tab === t.id ? "bg-white text-tea-950 shadow-card" : "text-tea-800/55 hover:bg-white/60 hover:text-tea-900",
                )}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>

          <div className="p-4 sm:p-5">
            {formError && (
              <div className="pop-in mb-3 rounded-xl border border-berry/25 bg-berry/10 px-3 py-2 text-[0.82rem] font-bold text-berry">
                {formError}
              </div>
            )}

            {/* ИИ-реплика не получилась — говорим причину, а не делаем вид. */}
            {speech.enabled && voice.aiNotice && (
              <div className="mb-3 rounded-xl border border-tea-700/20 bg-tea-950/[0.04] px-3 py-2 text-[0.76rem] font-bold text-tea-800/80">
                {voice.aiNotice} Гриб скажет обычную реплику.{" "}
                <a href="/settings#settings-voice" className="underline decoration-dotted">
                  Настроить ИИ
                </a>
              </div>
            )}

            {/* Голос включён, но молчит — говорим почему, а не подменяем язык. */}
            {speech.enabled && voice.notice && (
              <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-400/10 px-3 py-2 text-[0.78rem] font-bold text-[#8a6208]">
                {voice.notice}{" "}
                <a href="/settings#settings-voice" className="underline decoration-dotted">
                  Настроить голос
                </a>
              </div>
            )}

            {/* ----------------------------- POINTS ----------------------------- */}
            {tab === "points" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2.5 rounded-xl bg-twitch/[0.08] px-3 py-2.5 ring-1 ring-twitch/15">
                  <TwitchIcon size={16} className="mt-0.5 shrink-0 text-twitch" />
                  <p className="text-[0.72rem] font-bold leading-snug text-twitch-deep">
                    Канал <span className="font-black">{data?.settings.twitchChannel ?? "grib_lab_tv"}</span>. Зритель копит баллы
                    канала и выкупает награду «подкормить гриб» — эффект срабатывает сам. Команд чата в этой версии нет: гриб
                    слушает только донаты и баллы.
                  </p>
                </div>

                <div className="rounded-xl border border-tea-700/15 bg-cream-50/90 px-3 py-2.5">
                  <p className="text-[0.74rem] font-extrabold text-tea-950">Как включить награды</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-4 text-[0.72rem] font-semibold leading-snug text-tea-800/70">
                    <li>Откройте «Интеграции» и подключите Twitch (токен с правом баллов канала).</li>
                    <li>В карточке «Награды за баллы» выберите эффекты и цены — нажмите «Создать в Twitch».</li>
                    <li>Держите эту вкладку открытой: награды опрашиваются каждые 10 секунд.</li>
                  </ol>
                  <a
                    href="/integrations#rewards"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-twitch to-twitch-deep px-3 py-2 text-[0.74rem] font-black text-white transition hover:brightness-110"
                  >
                    Настроить награды <SendHorizontal size={13} />
                  </a>
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-tea-700/15 bg-cream-50/90 px-3 py-2 transition focus-within:border-twitch/50 focus-within:ring-4 focus-within:ring-twitch/10">
                  <User size={15} className="shrink-0 text-tea-700/60" />
                  <input
                    value={nick}
                    onChange={(e) => setNick(e.target.value)}
                    maxLength={24}
                    placeholder="Твой ник в Twitch"
                    className="w-full bg-transparent text-sm font-extrabold text-tea-950 outline-none placeholder:font-semibold placeholder:text-tea-800/40"
                  />
                </label>

                <div>
                  <span className="field-label">Последние награды за баллы</span>
                  <div className="chat-scroll flex max-h-[200px] flex-col gap-1.5 overflow-y-auto">
                    {pointsEvents.slice(0, 8).map((e) => (
                      <div key={e.id} className="flex items-center gap-2 rounded-xl bg-twitch/[0.07] px-2.5 py-2 ring-1 ring-twitch/10">
                        <TwitchIcon size={13} className="shrink-0 text-twitch" />
                        <span className="truncate text-[0.78rem] font-extrabold text-twitch-deep">{e.actorName}</span>
                        <span className="ml-auto shrink-0 text-[0.7rem] font-bold text-tea-800/70">{e.effectLabel}</span>
                      </div>
                    ))}
                    {pointsEvents.length === 0 && (
                      <p className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3.5 text-center text-[0.72rem] font-bold text-tea-800/50">
                        Пока никто не тратил баллы. Награды работают автоматически, как только зритель их выкупит.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ----------------------------- DONATE ----------------------------- */}
            {tab === "donate" && (
              <div className="flex flex-col gap-3.5">
                {data?.stats && <DonationGoalCard stats={data.stats} compact className="!p-3.5" />}
                <div className="flex items-start gap-2.5 rounded-xl bg-donate/[0.08] px-3 py-2.5 ring-1 ring-donate/15">
                  <DonationAlertsMark size={20} className="mt-0.5 shrink-0" />
                  <p className="text-[0.72rem] font-bold leading-snug text-donate-deep">
                    Сумма определяет силу эффекта — от тёплой поддержки до мифической мутации. Это тестовый донат из пульта:
                    он работает всегда, даже без подключённого DonationAlerts. В реальном эфире алерты приходят на{" "}
                    <span className="font-mono">/api/webhooks/donationalerts</span>.
                  </p>
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-tea-700/15 bg-cream-50/90 px-3 py-2.5 transition focus-within:border-donate/50 focus-within:ring-4 focus-within:ring-donate/10">
                  <Heart size={15} className="shrink-0 text-donate" />
                  <input
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    maxLength={30}
                    placeholder="Имя донатера (как в DonationAlerts)"
                    className="w-full bg-transparent text-sm font-extrabold text-tea-950 outline-none placeholder:font-semibold placeholder:text-tea-800/40"
                  />
                </label>

                <div>
                  <span className="field-label">Сумма доната</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DONATION_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setAmount(p)}
                        className={cn(
                          "rounded-xl border px-1 py-2 font-display text-[0.72rem] font-extrabold transition active:scale-95",
                          amount === p
                            ? "border-donate bg-donate text-white shadow-[0_10px_24px_-10px_rgba(255,90,44,0.9)]"
                            : "border-tea-700/15 bg-cream-50/90 text-tea-800 hover:border-donate/50 hover:text-donate-deep",
                        )}
                      >
                        {p.toLocaleString("ru-RU")} ₽
                      </button>
                    ))}
                  </div>
                  <div className="relative mt-2">
                    <input
                      type="number"
                      min={1}
                      value={amount}
                      onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                      className="field-input pr-12 font-display"
                      aria-label="Сумма доната"
                    />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-display text-sm font-extrabold text-tea-700/60">
                      ₽
                    </span>
                  </div>
                  {donatePreview && (
                    <div
                      className="pop-in mt-2 flex items-start gap-2 rounded-xl border border-donate/20 bg-donate/[0.06] px-3 py-2"
                      aria-live="polite"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-donate to-donate-deep text-white shadow-sm">
                        <EffectIcon name={donatePreview.icon} size={15} />
                      </span>
                      <p className="min-w-0 text-[0.72rem] font-bold leading-snug text-tea-900/75">
                        За <span className="font-black text-donate-deep">{formatAmount(amount)}</span>{" "}
                        — <span className="font-black text-tea-950">{donatePreview.label}</span>.{" "}
                        <span className="text-tea-900/60">{donatePreview.description}</span>
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <span className="field-label">Сообщение к донату</span>
                  <textarea
                    rows={2}
                    value={donMsg}
                    onChange={(e) => setDonMsg(e.target.value)}
                    maxLength={300}
                    placeholder="Например: Мутируй Бабулю! Спасибо за стрим!"
                    className="field-input resize-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onDonate()}
                  disabled={busyCode === "donation_alerts"}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-donate-deep via-donate to-[#ff8a5c] px-5 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(255,90,44,0.85)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
                >
                  {busyCode === "donation_alerts" ? (
                    <Loader2 size={19} className="animate-spin" />
                  ) : (
                    <DonationAlertsMark size={21} />
                  )}
                  Отправить донат
                </button>

                <div>
                  <span className="field-label">Последние донаты эфира</span>
                  <div className="chat-scroll flex max-h-[168px] flex-col gap-1.5 overflow-y-auto">
                    {donationEvents.slice(0, 6).map((e) => (
                      <div key={e.id} className="flex items-center gap-2 rounded-xl bg-donate/[0.07] px-2.5 py-2 ring-1 ring-donate/10">
                        <Heart size={13} className="shrink-0 fill-donate text-donate" />
                        <span className="truncate text-[0.78rem] font-extrabold text-donate-deep">{e.actorName}</span>
                        <span className="ml-auto shrink-0 font-display text-[0.78rem] font-black text-tea-950">
                          {formatAmount(e.amount ?? 0, e.currency)}
                        </span>
                      </div>
                    ))}
                    {donationEvents.length === 0 && (
                      <p className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3.5 text-center text-[0.72rem] font-bold text-tea-800/50">
                        Донатов пока не было — стань первым!
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ----------------------------- ACTIONS ----------------------------- */}
            {tab === "actions" && (
              <div>
                <div className="grid grid-cols-2 gap-2.5">
                  {freeEffects.map((e) => {
                    const cd = cooldowns[e.code] ?? 0;
                    const busy = busyCode === e.code;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() =>
                          void send(
                            { source: "web", actorName: nick.trim() || "Гость лаборатории", effectCode: e.code },
                            { cooldownCode: e.code, cooldownSeconds: e.cooldownSeconds },
                          )
                        }
                        disabled={cd > 0 || busy}
                        className="group relative flex min-h-[132px] flex-col items-start gap-1.5 overflow-hidden rounded-2xl border border-tea-700/12 bg-gradient-to-br from-cream-50 to-cream-100 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-tea-400/60 hover:shadow-soft active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
                      >
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-tea-400 to-tea-600 text-cream-50 shadow-md transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                          <EffectIcon name={e.icon} size={19} />
                        </span>
                        <span className="text-[0.82rem] font-extrabold leading-tight text-tea-950">{e.label}</span>
                        <span className="line-clamp-2 text-[0.68rem] font-semibold leading-snug text-tea-800/60">
                          {e.description}
                        </span>
                        {cd > 0 && (
                          <span className="absolute right-2 top-2 grid h-7 min-w-7 place-items-center rounded-full bg-tea-950 px-1.5 font-display text-[0.7rem] font-black text-cream-50">
                            {cd}
                          </span>
                        )}
                        {busy && <Loader2 size={16} className="absolute right-3 top-3 animate-spin text-tea-600" />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3.5 text-center text-[0.7rem] font-bold leading-relaxed text-tea-800/55">
                  На бесплатные действия есть персональный кулдаун — гриб должен переварить эффект.{" "}
                  <a href="/effects" className="font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-2 hover:text-tea-600">
                    Настроить каталог эффектов →
                  </a>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
