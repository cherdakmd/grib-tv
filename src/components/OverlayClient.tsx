"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  cn,
  formatNumber,
  stageMeta,
  TEA_TYPES,
  type BundleDTO,
  type EventDTO,
} from "@/lib/game";
import MushroomTank from "./MushroomTank";
import { useTankFx } from "./tank/useTankFx";
import GoalBar from "./GoalBar";
import { Sparkles } from "lucide-react";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";

const DELTA_SHORT: Record<string, string> = {
  health: "ЗДР",
  growth: "РОСТ",
  happiness: "НАСТР",
  fermentation: "БРОЖ",
  sugarGrams: "САХАР",
  volumeMl: "ОБЪЁМ",
};

export type OverlayConfig = {
  jar: boolean;
  stats: boolean;
  chat: boolean;
  name: boolean;
  badge: boolean;
  alerts: boolean;
  goals: boolean;
  pos: "bl" | "bc" | "br";
  scale: number;
};

type Floater = { id: number; text: string; tone: "good" | "bad"; left: number };

function mergeEvents(prev: EventDTO[], incoming: EventDTO[]): EventDTO[] {
  const map = new Map<string, EventDTO>();
  for (const e of prev) map.set(e.id, e);
  for (const e of incoming) map.set(e.id, e);
  return Array.from(map.values())
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, 40);
}

export default function OverlayClient({ config }: { config: OverlayConfig }) {
  const [data, setData] = useState<BundleDTO | null>(null);
  const tankFx = useTankFx(data?.events);
  const [banner, setBanner] = useState<EventDTO | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const floaterId = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const reactToEvent = useCallback((ev: EventDTO) => {
    const chips = Object.entries(ev.deltas ?? {}).filter(([, v]) => Number(v) !== 0).slice(0, 4);
    const made: Floater[] = chips.map(([k, v]) => ({
      id: ++floaterId.current,
      text: `${DELTA_SHORT[k] ?? k} ${Number(v) > 0 ? "+" : ""}${v}`,
      tone: Number(v) >= 0 ? "good" : "bad",
      left: 30 + Math.random() * 40,
    }));
    if (made.length) {
      setFloaters((f) => [...f, ...made].slice(-8));
      const ids = new Set(made.map((m) => m.id));
      setTimeout(() => setFloaters((f) => f.filter((x) => !ids.has(x.id))), 1900);
    }
    if (ev.source === "donation_alerts" && config.alerts) {
      setBanner(ev);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      bannerTimer.current = setTimeout(() => setBanner(null), 7000);
    }
  }, [config.alerts]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/mushrooms/active", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as BundleDTO;
      setData((prev) => (prev ? { ...j, events: mergeEvents(prev.events, j.events ?? []) } : j));

      if (seen.current === null) {
        // First load: remember history without replaying alerts.
        seen.current = new Set((j.events ?? []).map((e) => e.id));
      } else {
        const fresh = (j.events ?? []).filter((e) => !seen.current!.has(e.id));
        for (const e of fresh) seen.current!.add(e.id);
        fresh.sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)).forEach(reactToEvent);
      }
    } catch {
      /* keep last state — overlay must never crash */
    }
  }, [reactToEvent]);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 2500);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [data?.events.length]);

  const posClass =
    config.pos === "bl"
      ? "left-8 bottom-8"
      : config.pos === "br"
        ? "right-8 bottom-8"
        : "left-1/2 -translate-x-1/2 bottom-8";

  const m = data?.mushroom;
  const tankWidth = Math.round(330 * (config.scale / 100));
  const chatEvents = (data?.events ?? []).slice(0, 6).reverse();

  return (
    <div className="pointer-events-none fixed inset-0 select-none overflow-hidden">
      {/* ====================== JAR WIDGET ====================== */}
      {config.jar && m && (
        <div className={cn("absolute flex flex-col items-center", posClass)} style={{ width: tankWidth }}>
          <div className="relative w-full">
            <MushroomTank
              name={m.name}
              teaType={m.teaType}
              liquidColor={m.liquidColor}
              growth={m.growth}
              happiness={m.happiness}
              stage={m.stage}
              mutation={m.mutation}
              look={m}
              volumeMl={m.volumeMl}
              cleanliness={m.cleanliness}
              sleeping={m.sleeping}
              hatchProgress={m.hatchProgress}
              ageDays={m.ageDays}
              ailments={m.ailments.map((a) => a.id)}
              fermentation={m.fermentation}
              fx={tankFx}
              className="h-auto w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.45)]"
            />

            {/* floating deltas */}
            <div className="absolute inset-0">
              {floaters.map((f) => (
                <span
                  key={f.id}
                  className={cn(
                    "floater absolute top-[38%] whitespace-nowrap rounded-full px-2.5 py-1 font-display text-[0.72rem] font-black shadow-lg",
                    f.tone === "good" ? "bg-[#a9e06b] text-[#2c4d12]" : "bg-[#ff8fa8] text-[#5c1226]",
                  )}
                  style={{ left: `${f.left}%` }}
                >
                  {f.text}
                </span>
              ))}
            </div>
          </div>

          {config.name && (
            <div className="-mt-1 flex flex-col items-center">
              <span
                className="font-display text-[1.05rem] font-black leading-none text-cream-50"
                style={{ textShadow: "0 2px 12px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9)" }}
              >
                {m.name}
              </span>
              {config.badge && (
                <span
                  className="mt-1 text-[0.6rem] font-black uppercase tracking-[0.2em] text-tea-200"
                  style={{ textShadow: "0 2px 10px rgba(0,0,0,0.9)" }}
                >
                  {stageMeta(m.stage).label} · {TEA_TYPES[m.teaType]?.label ?? "чай"}
                </span>
              )}
            </div>
          )}

          {config.stats && (
            <div className="mt-2.5 grid w-full grid-cols-2 gap-1.5">
              {[
                { label: "Здоровье", v: m.health, bar: "from-[#4e7d33] to-[#a9e06b]" },
                { label: "Рост", v: m.growth, bar: "from-tea-700 to-tea-300" },
                { label: "Настроение", v: m.happiness, bar: "from-[#e8890c] to-[#ffd166]" },
                { label: "Брожение", v: m.fermentation, bar: "from-twitch-deep to-[#bda0ff]" },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-white/10 bg-black/55 px-2 py-1.5 backdrop-blur-sm">
                  <div className="flex items-center justify-between text-[0.58rem] font-black uppercase tracking-wide text-cream-100/75">
                    <span>{s.label}</span>
                    <span className="tabular-nums text-cream-50">{Math.round(s.v)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15">
                    <div className={cn("meter-fill h-full rounded-full bg-gradient-to-r", s.bar)} style={{ width: `${Math.max(0, Math.min(100, s.v))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================== DONATION ALERT ====================== */}
      {banner && (
        <div key={banner.id} className="banner-drop absolute left-1/2 top-8 w-[min(92vw,620px)] -translate-x-1/2">
          <div className="rounded-[1.6rem] bg-gradient-to-r from-donate-deep via-donate to-[#ff8a5c] p-[2px] shadow-[0_30px_80px_-20px_rgba(255,90,44,0.95)]">
            <div className="flex items-center gap-4 rounded-[1.55rem] bg-[#2a1206]/95 px-6 py-4 backdrop-blur">
              <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-donate/20">
                <DonationAlertsMark size={38} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.62rem] font-black uppercase tracking-[0.24em] text-[#ffb59c]">
                  DonationAlerts · {banner.effectLabel}
                </p>
                <p className="mt-0.5 truncate font-display text-xl font-black text-cream-50">
                  {banner.actorName}
                  {typeof banner.amount === "number" && (
                    <span className="ml-2 text-[#ffd166]">
                      {formatNumber(banner.amount)} {banner.currency === "RUB" ? "₽" : banner.currency}
                    </span>
                  )}
                </p>
                {banner.message && (
                  <p className="mt-0.5 truncate text-[0.86rem] font-semibold text-cream-100/80">«{banner.message}»</p>
                )}
              </div>
              <Sparkles size={30} className="hidden shrink-0 text-[#ffd166] sm:block" />
            </div>
          </div>
        </div>
      )}

      {/* ====================== STREAM GOAL ====================== */}
      {config.goals && data?.goals?.find((g) => g.status === "active") && (
        <div
          className={cn(
            "absolute top-8 w-[min(86vw,420px)]",
            config.pos === "br" ? "left-8" : "right-8",
          )}
        >
          <GoalBar goal={data.goals.find((g) => g.status === "active")!} onDark className="backdrop-blur-sm" />
        </div>
      )}

      {/* ====================== CHAT TICKER ====================== */}
      {config.chat && (
        <div
          className={cn(
            "absolute bottom-8 w-[min(88vw,400px)]",
            config.pos === "bl" ? "right-8" : "left-8",
          )}
        >
          <div className="flex flex-col gap-1.5">
            {chatEvents.map((e) => {
              const isDonation = e.source === "donation_alerts";
              const isTwitch = e.source === "twitch_chat" || e.source === "twitch_pubsub";
              return (
                <div
                  key={e.id}
                  className={cn(
                    "flex items-start gap-2 rounded-xl px-3 py-2 backdrop-blur-sm",
                    isDonation ? "bg-[#2a1206]/85 ring-1 ring-donate/50" : "bg-black/55",
                  )}
                >
                  <span className="mt-0.5 shrink-0">
                    {isDonation ? <DonationAlertsMark size={15} /> : isTwitch ? <TwitchIcon size={13} className="text-[#c9b2ff]" /> : <Sparkles size={13} className="text-tea-200" />}
                  </span>
                  <p className="min-w-0 text-[0.82rem] font-bold leading-snug">
                    <span className={cn("font-black", isDonation ? "text-[#ffd166]" : "text-[#c9b2ff]")}>{e.actorName}</span>
                    {isDonation && typeof e.amount === "number" && (
                      <span className="ml-1.5 rounded-md bg-donate px-1.5 py-px font-display text-[0.68rem] font-black text-white">
                        {formatNumber(e.amount)} ₽
                      </span>
                    )}
                    <span className="ml-1.5 text-cream-100/90">{e.message || e.effectLabel}</span>
                  </p>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
        </div>
      )}

      {/* ====================== WAITING STATE ====================== */}
      {!m && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-black/60 px-5 py-3 text-center text-[0.8rem] font-bold text-cream-100">
          Гриб.TV · подключение к симулятору…
        </div>
      )}
    </div>
  );
}
