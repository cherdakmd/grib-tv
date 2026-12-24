"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Candy, CupSoda, Dna, Heart, Sparkles } from "lucide-react";
import {
  cn,
  formatAmount,
  formatNumber,
  stageMeta,
  TEA_TYPES,
  type EventDTO,
  type MushroomDTO,
} from "@/lib/game";
import MushroomTank from "./MushroomTank";
import StatMeter from "./StatMeter";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";

export type OverlayMode = "full" | "alert" | "chat" | "widget";

type Bundle = { mushroom: MushroomDTO; events: EventDTO[] };

const DELTA_SHORT: Record<string, string> = {
  health: "ЗДР",
  growth: "РОСТ",
  happiness: "НАСТР",
  fermentation: "БРОЖ",
  sugarGrams: "САХАР",
  volumeMl: "ОБЪЁМ",
};

function MiniBar({ label, value, bar }: { label: string; value: number; bar: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[0.6rem] font-black uppercase tracking-wider text-white/70">
        <span>{label}</span>
        <span className="tabular-nums">{Math.round(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-black/40">
        <div className={cn("meter-fill h-full rounded-full", bar)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function OverlayFeed({ events }: { events: EventDTO[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {events.map((e) => {
        const isDonation = e.source === "donation_alerts" && typeof e.amount === "number" && e.amount > 0;
        const isTwitch = e.source === "twitch_chat" || e.source === "twitch_pubsub";
        return (
          <li
            key={e.id}
            className={cn(
              "pop-in rounded-2xl border px-3 py-2.5 backdrop-blur-md",
              isDonation
                ? "border-donate/50 bg-[#2a1206]/85 shadow-[0_16px_44px_-16px_rgba(255,90,44,0.7)]"
                : isTwitch
                  ? "border-twitch/40 bg-[#1b0f38]/80"
                  : "border-white/15 bg-black/55",
            )}
          >
            <div className="flex items-center gap-2">
              <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg", isDonation ? "bg-donate/25 text-[#ffb59c]" : isTwitch ? "bg-twitch/25 text-[#d9c8ff]" : "bg-white/10 text-white/80")}>
                {isDonation ? <DonationAlertsMark size={16} /> : isTwitch ? <TwitchIcon size={14} /> : <Sparkles size={14} />}
              </span>
              <span className="truncate text-[0.8rem] font-extrabold text-white">{e.actorName}</span>
              <span className="text-[0.62rem] font-black uppercase tracking-wider text-white/50">{e.effectLabel}</span>
              {isDonation && (
                <span className="ml-auto shrink-0 rounded-md bg-donate px-1.5 py-0.5 font-display text-[0.68rem] font-black text-white">
                  {formatAmount(e.amount as number, e.currency)}
                </span>
              )}
            </div>
            {e.message && (
              <p className="mt-1.5 break-words rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-[0.84rem] font-semibold leading-snug text-white/90">
                {e.message}
              </p>
            )}
            {e.reaction && <p className="mt-1 px-0.5 text-[0.76rem] font-semibold italic leading-snug text-amber-200/90">🍄 {e.reaction}</p>}
            <div className="mt-1.5 flex flex-wrap gap-1">
              {Object.entries(e.deltas ?? {})
                .filter(([, v]) => Number(v) !== 0)
                .map(([k, v]) => (
                  <span
                    key={k}
                    className={cn(
                      "rounded-md px-1.5 py-0.5 font-mono text-[0.6rem] font-extrabold tabular-nums",
                      Number(v) >= 0 ? "bg-[#9bd15f]/20 text-[#c9f59a]" : "bg-[#ff8fa8]/20 text-[#ffc2d0]",
                    )}
                  >
                    {DELTA_SHORT[k] ?? k} {Number(v) > 0 ? "+" : ""}
                    {v}
                  </span>
                ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function OverlayClient({ mode }: { mode: OverlayMode }) {
  const [data, setData] = useState<Bundle | null>(null);
  const [banner, setBanner] = useState<EventDTO | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const mushroomIdRef = useRef<string | null>(null);
  const seenRef = useRef<Set<string> | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    mushroomIdRef.current = q.get("mushroom") || null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync with the browser URL (?theme=light) on mount
    if (q.get("theme") === "light") setTheme("light");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const url = mushroomIdRef.current ? `/api/mushrooms/${mushroomIdRef.current}` : "/api/mushrooms/active";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as Bundle;
      if (!j.mushroom) return;

      const events: EventDTO[] = j.events ?? [];
      if (seenRef.current === null) {
        seenRef.current = new Set(events.map((e) => e.id));
      } else {
        const freshDonation = events.find((e) => e.source === "donation_alerts" && !seenRef.current!.has(e.id));
        if (freshDonation) {
          setBanner(freshDonation);
          if (bannerTimer.current) clearTimeout(bannerTimer.current);
          bannerTimer.current = setTimeout(() => setBanner(null), 6000);
        }
        events.forEach((e) => seenRef.current!.add(e.id));
      }
      setData(j);
    } catch {
      /* keep last good frame — OBS overlays must never crash the scene */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 3000);
    return () => {
      clearInterval(t);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
  }, [refresh]);

  const m = data?.mushroom ?? null;
  const events = useMemo(() => data?.events ?? [], [data]);
  const stage = m ? stageMeta(m.stage) : null;
  const light = theme === "light";

  if (mode === "alert") {
    if (!banner) return <div aria-hidden className="h-full w-full" />;
    return (
      <div className="pointer-events-none flex h-full items-start justify-center pt-10">
        <div key={banner.id} className="banner-drop w-[min(560px,92vw)] rounded-2xl bg-gradient-to-r from-donate-deep via-donate to-[#ff8a5c] p-[1.5px] shadow-[0_30px_70px_-18px_rgba(255,90,44,0.9)]">
          <div className="flex items-center gap-3 rounded-2xl bg-[#2a1206]/95 px-4 py-3 backdrop-blur">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-donate/20">
              <DonationAlertsMark size={28} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.6rem] font-black uppercase tracking-[0.22em] text-[#ffb59c]">DonationAlerts · {banner.effectLabel}</p>
              <p className="truncate text-base font-black text-white">
                {banner.actorName}
                {typeof banner.amount === "number" && (
                  <span className="ml-2 font-display text-[#ffd166]">{formatAmount(banner.amount, banner.currency)}</span>
                )}
              </p>
              {banner.message && <p className="truncate text-[0.74rem] font-semibold text-white/70">«{banner.message}»</p>}
            </div>
            <Sparkles size={20} className="shrink-0 text-[#ffd166]" />
          </div>
        </div>
      </div>
    );
  }

  if (mode === "chat") {
    if (!m) return <div className="p-4 text-sm font-bold text-white/50">Загрузка…</div>;
    return (
      <div className="flex h-full w-full flex-col p-4">
        <p className="mb-3 text-[0.62rem] font-black uppercase tracking-[0.28em] text-white/50">
          Чат канала · <span className="text-white/80">{m.name}</span>
        </p>
        <div className="chat-scroll flex-1 overflow-hidden">
          <OverlayFeed events={events.slice(0, 12)} />
        </div>
      </div>
    );
  }

  if (mode === "widget") {
    if (!m) return <div className="p-4 text-sm font-bold text-white/50">Загрузка…</div>;
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3">
        <div className="w-full max-w-[190px]">
          <MushroomTank
            name={m.name}
            teaType={m.teaType}
            liquidColor={m.liquidColor}
            growth={m.growth}
            happiness={m.happiness}
            stage={m.stage}
            mutation={m.mutation}
            className="h-auto w-full drop-shadow-[0_16px_28px_rgba(0,0,0,0.45)]"
          />
        </div>
        <div className="w-full max-w-[240px] rounded-2xl border border-white/15 bg-black/45 px-3.5 py-3 backdrop-blur-md">
          <p className="text-center font-display text-sm font-black text-white">
            {m.name} <span className="text-[0.62rem] font-bold uppercase tracking-wider text-white/55">{stage?.label}</span>
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <MiniBar label="Здоровье" value={m.health} bar="bg-gradient-to-r from-[#4e7d33] to-[#9bd15f]" />
            <MiniBar label="Рост" value={m.growth} bar="bg-gradient-to-r from-tea-700 to-tea-300" />
            <MiniBar label="Настр." value={m.happiness} bar="bg-gradient-to-r from-[#e8890c] to-[#ffd166]" />
            <MiniBar label="Брож." value={m.fermentation} bar="bg-gradient-to-r from-twitch-deep to-[#bda0ff]" />
          </div>
        </div>
      </div>
    );
  }

  // Full overlay
  if (!m) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <p className="rounded-2xl bg-black/55 px-5 py-3 text-sm font-bold text-white/70 backdrop-blur">Подключаемся к грибу…</p>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center gap-6 p-6 lg:p-10">
      {/* left: tank */}
      <div className="relative mx-auto w-full max-w-[420px] shrink-0">
        <div className="absolute -inset-10 -z-10 rounded-full bg-tea-500/15 blur-3xl" />
        <MushroomTank
          name={m.name}
          teaType={m.teaType}
          liquidColor={m.liquidColor}
          growth={m.growth}
          happiness={m.happiness}
          stage={m.stage}
          mutation={m.mutation}
          className="h-auto w-full drop-shadow-[0_30px_50px_rgba(0,0,0,0.5)]"
        />
      </div>

      {/* right: vitals + chat */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-black leading-tight text-white drop-shadow sm:text-4xl">{m.name}</h2>
            <p className="mt-1 text-[0.66rem] font-black uppercase tracking-[0.22em] text-white/60">
              {stage?.emoji} {stage?.label} · {TEA_TYPES[m.teaType]?.label ?? "Чай"} · {m.ageDays} дн
              {m.mutation > 0 && <span className="ml-2 text-[#e6c8ff]">мутаций: {m.mutation}</span>}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[0.68rem] font-black text-white/80 ring-1 ring-white/15 backdrop-blur">
            <span className="live-dot h-2 w-2 rounded-full bg-red-500" /> LIVE
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <StatMeter icon={Heart} label="Здоровье" value={m.health} tone="health" />
          <StatMeter icon={Dna} label="Рост SCOBY" value={m.growth} tone="growth" display={`${Math.round(m.growth)}%`} />
          <StatMeter icon={Sparkles} label="Настроение" value={m.happiness} tone="happy" />
          <StatMeter icon={Candy} label="Брожение" value={m.fermentation} tone="ferment" />
        </div>

        <div className="mt-3 flex gap-2 text-[0.68rem] font-extrabold text-white/70">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/10 backdrop-blur">
            <Candy size={12} /> Сахар: {m.sugarGrams} г
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/10 backdrop-blur">
            <CupSoda size={12} /> Объём: {m.volumeMl} мл
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 tabular-nums ring-1 ring-white/10 backdrop-blur">
            <TwitchIcon size={12} /> просмотров: {formatNumber(1284 + (m.growth % 97))}
          </span>
        </div>

        <div className="chat-scroll mt-4 max-h-[46vh] overflow-hidden pr-1">
          <OverlayFeed events={events.slice(0, 6)} />
        </div>
      </div>

      {/* donation banner */}
      {banner && (
        <div key={banner.id} className="banner-drop pointer-events-none absolute left-1/2 top-6 z-10 w-[min(560px,92vw)] -translate-x-1/2 rounded-2xl bg-gradient-to-r from-donate-deep via-donate to-[#ff8a5c] p-[1.5px] shadow-[0_30px_70px_-18px_rgba(255,90,44,0.9)]">
          <div className="flex items-center gap-3 rounded-2xl bg-[#2a1206]/95 px-4 py-3 backdrop-blur">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-donate/20">
              <DonationAlertsMark size={28} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.6rem] font-black uppercase tracking-[0.22em] text-[#ffb59c]">DonationAlerts · {banner.effectLabel}</p>
              <p className="truncate text-base font-black text-white">
                {banner.actorName}
                {typeof banner.amount === "number" && (
                  <span className="ml-2 font-display text-[#ffd166]">{formatAmount(banner.amount, banner.currency)}</span>
                )}
              </p>
              {banner.message && <p className="truncate text-[0.74rem] font-semibold text-white/70">«{banner.message}»</p>}
            </div>
            <Sparkles size={20} className="shrink-0 text-[#ffd166]" />
          </div>
        </div>
      )}
      {light && <span className="sr-only">light</span>}
    </div>
  );
}
