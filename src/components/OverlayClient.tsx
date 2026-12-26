"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  chatterFor,
  cn,
  formatNumber,
  MOOD_META,
  stageMeta,
  TEA_TYPES,
  type BundleDTO,
  type EventDTO,
} from "@/lib/game";
import { lookOf } from "@/lib/game";
import { type OverlayConfig, type StatMetricId } from "@/lib/overlay";
import { DEFAULT_SOUND, type SoundSettings } from "@/lib/sound";
import { useSoundCues } from "@/lib/use-sound";
import MushroomTank from "./MushroomTank";
import TankReactions from "./TankReactions";
import { actionClass } from "@/lib/reactions";
import { useTankReaction } from "@/lib/use-tank-reaction";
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
  cleanliness: "ЧИСТ",
  energy: "БОДР",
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

function metricValue(m: BundleDTO["mushroom"], id: StatMetricId): number {
  switch (id) {
    case "satiety":
      return m.satiety;
    case "cleanliness":
      return m.cleanliness;
    case "energy":
      return m.energy;
    default:
      return Number(m[id as "health" | "growth" | "happiness" | "fermentation"] ?? 0);
  }
}

const METRIC_LABEL: Record<StatMetricId, string> = {
  health: "Здоровье",
  growth: "Рост",
  happiness: "Настроение",
  fermentation: "Брожение",
  satiety: "Сытость",
  cleanliness: "Чистота",
  energy: "Бодрость",
};

export default function OverlayClient({
  config,
  soundDefaults = DEFAULT_SOUND,
}: {
  config: OverlayConfig;
  soundDefaults?: SoundSettings;
}) {
  const [data, setData] = useState<BundleDTO | null>(null);
  const [banner, setBanner] = useState<EventDTO | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [speech, setSpeech] = useState<{ text: string; emoji: string } | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const floaterId = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef<BundleDTO | null>(null);
  const alertSeconds = config.alertSeconds;
  const alertsOn = config.alerts;

  // Звук для OBS: включается параметром ?sound=1. Громкость и тембр — из
  // настроек приложения, если не переопределены (?vol=70&pack=pixel).
  const soundSettings: SoundSettings = {
    enabled: config.sound,
    volume: config.soundVolume > 0 ? config.soundVolume : soundDefaults.volume,
    pack: config.soundPack === "auto" ? soundDefaults.pack : (config.soundPack as SoundSettings["pack"]),
    groups: soundDefaults.groups,
    // Своя раскладка сигналов приходит из настроек панели — в OBS звучит ровно то,
    // что стример настроил на странице /sound.
    bindings: soundDefaults.bindings ?? {},
  };
  const artForSound = config.art === "auto" ? (data?.mushroom.art ?? null) : config.art;
  useSoundCues(data?.events, soundSettings, artForSound);

  // Анимации банки в OBS: та же вспышка, что и в пульте, — зритель видит реакцию.
  const overlayReaction = useTankReaction(data?.events);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const reactToEvent = useCallback(
    (ev: EventDTO) => {
      if (config.floaters) {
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
      }
      if (ev.source === "donation_alerts" && alertsOn) {
        setBanner(ev);
        if (bannerTimer.current) clearTimeout(bannerTimer.current);
        bannerTimer.current = setTimeout(() => setBanner(null), alertSeconds * 1000);
      }
    },
    [alertsOn, alertSeconds, config.floaters],
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/mushrooms/active", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as BundleDTO;
      setData((prev) => (prev ? { ...j, events: mergeEvents(prev.events, j.events ?? []) } : j));

      if (seen.current === null) {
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

  // Питомец болтает сам: реплики берутся из настроения, стадии и болезней.
  useEffect(() => {
    if (!config.speech) {
      setSpeech(null);
      return;
    }
    const say = () => {
      const m = dataRef.current?.mushroom;
      if (!m) return;
      const line = chatterFor(m);
      setSpeech({ text: line.text, emoji: line.emoji });
      setTimeout(() => setSpeech(null), Math.min(12_000, config.speechSeconds * 400));
    };
    const first = setTimeout(say, 2500);
    const t = setInterval(say, config.speechSeconds * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [config.speech, config.speechSeconds]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [data?.events.length]);

  const m = data?.mushroom;

  // Стиль сцены: в пресете оверлея можно закрепить оформление (например,
  // «неоновый» для хоррор-сцены), не меняя сохранённый вид питомца.
  const sceneLook = useMemo(() => {
    const base = lookOf(m ?? undefined);
    return {
      ...base,
      art: config.art === "auto" ? base.art : config.art,
      pixelPalette: config.pixelPalette === "auto" ? base.pixelPalette : config.pixelPalette,
      neonAccent: config.neonAccent === "auto" ? base.neonAccent : config.neonAccent,
    };
  }, [m, config.art, config.pixelPalette, config.neonAccent]);
  const scale = config.scale / 100;
  const font = config.fontScale / 100;
  const tankWidth = Math.round(config.width * scale);
  const panelBg = (alpha: number) =>
    config.background === "cream"
      ? `rgba(249, 238, 218, ${alpha})`
      : `rgba(12, 8, 4, ${alpha})`;
  const shadow = config.shadow ? "0 18px 40px rgba(0,0,0,0.45)" : "none";
  const panelStyle = {
    background: panelBg(config.panel / 100),
    borderRadius: config.radius,
    color: config.textColor,
    boxShadow: shadow,
    backdropFilter: "blur(6px)",
  } as const;

  const corner = (() => {
    switch (config.pos) {
      case "tl":
        return "left-8 top-8 items-start";
      case "tc":
        return "left-1/2 top-8 -translate-x-1/2 items-center";
      case "tr":
        return "right-8 top-8 items-end";
      case "bl":
        return "left-8 bottom-8 items-start";
      case "bc":
        return "left-1/2 bottom-8 -translate-x-1/2 items-center";
      default:
        return "right-8 bottom-8 items-end";
    }
  })();

  const oppositeCorner = config.pos.startsWith("t")
    ? config.pos.endsWith("r")
      ? "left-8 top-8"
      : "right-8 top-8"
    : config.pos.endsWith("r")
      ? "left-8 bottom-8"
      : "right-8 bottom-8";

  const chatEvents = (data?.events ?? []).slice(0, config.chatLines).reverse();
  const stageInfo = m ? stageMeta(m.stage) : null;
  const moodInfo = m ? MOOD_META[m.mood] : null;

  return (
    <div
      className="pointer-events-none fixed inset-0 select-none overflow-hidden"
      style={{ background: config.background === "dark" ? "#120a05" : config.background === "cream" ? "#f7ecd7" : "transparent" }}
    >
      {/* ====================== JAR WIDGET ====================== */}
      {config.jar && m && (
        <div className={cn("absolute flex flex-col", corner)} style={{ width: tankWidth }}>
          {config.speech && speech && (
            <div
              className="mb-2 max-w-full px-3 py-2 text-center font-bold leading-snug"
              style={{ ...panelStyle, fontSize: Math.round(13 * font), background: panelBg(Math.min(1, config.panel / 100 + 0.15)) }}
            >
              <span aria-hidden className="mr-1">
                {speech.emoji}
              </span>
              {speech.text}
            </div>
          )}
          <div className="relative w-full">
            <span
              aria-hidden
              className="tank-aura pointer-events-none absolute inset-x-4 bottom-1 top-6 rounded-[50%] blur-2xl"
              style={{ background: overlayReaction ? `${overlayReaction.reaction.color}22` : "rgba(169,224,107,0.10)" }}
            />
            <div
              key={overlayReaction?.id ?? "idle"}
              className={cn("relative", overlayReaction ? actionClass(overlayReaction.reaction.action) : undefined)}
            >
            <MushroomTank
              name={m.name}
              teaType={m.teaType}
              liquidColor={m.liquidColor}
              growth={m.growth}
              happiness={m.happiness}
              stage={m.stage}
              mutation={m.mutation}
              look={sceneLook}
              volumeMl={m.volumeMl}
              cleanliness={m.cleanliness}
              sleeping={m.sleeping}
              hatchProgress={m.hatchProgress}
              ageDays={m.ageDays}
              ailments={m.ailments.map((a) => a.id)}
              className="h-auto w-full"
            />
              {overlayReaction && <TankReactions reaction={overlayReaction.reaction} runId={overlayReaction.id} />}
            </div>

            {config.floaters && (
              <div className="absolute inset-0">
                {floaters.map((f) => (
                  <span
                    key={f.id}
                    className={cn("floater absolute top-[38%] whitespace-nowrap rounded-full px-2.5 py-1 font-display font-black shadow-lg")}
                    style={{
                      left: `${f.left}%`,
                      fontSize: Math.round(11 * font),
                      background: f.tone === "good" ? config.accent : "#ff8fa8",
                      color: f.tone === "good" ? "#20320f" : "#5c1226",
                    }}
                  >
                    {f.text}
                  </span>
                ))}
              </div>
            )}
          </div>

          {config.name && (
            <div className="mt-1 flex w-full flex-col" style={{ alignItems: "inherit" }}>
              <span
                className="font-display font-black leading-none"
                style={{ fontSize: Math.round(17 * font), color: config.textColor, textShadow: "0 2px 12px rgba(0,0,0,0.85)" }}
              >
                {m.name}
              </span>
              <div className="mt-1 flex flex-wrap gap-1.5" style={{ justifyContent: "inherit" }}>
                {config.badge && stageInfo && (
                  <span
                    className="px-2 py-0.5 font-black uppercase tracking-[0.16em]"
                    style={{ ...panelStyle, fontSize: Math.round(9 * font), color: config.accent }}
                  >
                    {stageInfo.label} · {TEA_TYPES[m.teaType]?.label ?? "чай"}
                  </span>
                )}
                {config.age && (
                  <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...panelStyle, fontSize: Math.round(9 * font) }}>
                    {m.ageDays} дн · {m.lifePhase}
                  </span>
                )}
                {config.mood && moodInfo && (
                  <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...panelStyle, fontSize: Math.round(9 * font) }}>
                    {moodInfo.emoji} {moodInfo.label}
                  </span>
                )}
                {config.ailments &&
                  m.ailments.map((a) => (
                    <span key={a.id} className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...panelStyle, fontSize: Math.round(9 * font), color: "#ffb3b3" }}>
                      {a.emoji} {a.label}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {config.stats && m && (
            <div className="mt-2 grid w-full grid-cols-2 gap-1.5">
              {config.statsMetrics.map((id) => {
                const value = metricValue(m, id);
                return (
                  <div key={id} className="px-2 py-1.5" style={panelStyle}>
                    <div className="flex items-center justify-between font-black uppercase tracking-wide" style={{ fontSize: Math.round(9 * font), color: config.textColor }}>
                      <span>{METRIC_LABEL[id]}</span>
                      <span className="tabular-nums">{Math.round(value)}</span>
                    </div>
                    <div className="mt-1 overflow-hidden rounded-full" style={{ height: Math.max(3, 5 * font), background: "rgba(255,255,255,0.18)" }}>
                      <div className="meter-fill h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: config.accent }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================== DONATION ALERT ====================== */}
      {banner && config.alerts && (
        <div key={banner.id} className="banner-drop absolute left-1/2 top-8 -translate-x-1/2" style={{ width: "min(92vw, 620px)" }}>
          <div className="p-[2px]" style={{ borderRadius: config.radius + 8, background: `linear-gradient(90deg, #c22e08, #ff7a4d, ${config.accent})`, boxShadow: shadow }}>
            <div className="flex items-center gap-4 px-6 py-4" style={{ ...panelStyle, background: panelBg(0.94), borderRadius: config.radius + 6 }}>
              <span className="grid shrink-0 place-items-center rounded-2xl" style={{ height: 56, width: 56, background: "rgba(255,90,44,0.2)" }}>
                <DonationAlertsMark size={34} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-black uppercase tracking-[0.24em]" style={{ fontSize: Math.round(10 * font), color: "#ffb59c" }}>
                  DonationAlerts · {banner.effectLabel}
                </p>
                <p className="truncate font-display font-black" style={{ fontSize: Math.round(20 * font), color: config.textColor }}>
                  {banner.actorName}
                  {typeof banner.amount === "number" && (
                    <span className="ml-2" style={{ color: config.accent }}>
                      {formatNumber(banner.amount)} {banner.currency === "RUB" ? "₽" : banner.currency}
                    </span>
                  )}
                </p>
                {banner.message && (
                  <p className="truncate font-semibold" style={{ fontSize: Math.round(13 * font), color: config.textColor, opacity: 0.8 }}>
                    «{banner.message}»
                  </p>
                )}
              </div>
              <Sparkles size={28} className="hidden shrink-0 sm:block" style={{ color: config.accent }} />
            </div>
          </div>
        </div>
      )}

      {/* ====================== STREAM GOAL ====================== */}
      {config.goals && data?.goals?.find((g) => g.status === "active") && (
        <div className={cn("absolute top-8", oppositeCorner)} style={{ width: "min(86vw, 420px)" }}>
          <GoalBar goal={data.goals.find((g) => g.status === "active")!} onDark={config.background !== "cream"} />
        </div>
      )}

      {/* ====================== CHAT TICKER ====================== */}
      {config.chat && (
        <div className={cn("absolute w-[min(88vw,400px)]", oppositeCorner)} style={{ maxWidth: tankWidth * 1.2 }}>
          <div className="flex flex-col gap-1.5">
            {chatEvents.map((e) => {
              const isDonation = e.source === "donation_alerts";
              const isTwitch = e.source === "twitch_chat" || e.source === "twitch_pubsub";
              return (
                <div
                  key={e.id}
                  className="flex items-start gap-2 px-3 py-2"
                  style={{ ...panelStyle, background: isDonation ? "rgba(42,18,6,0.85)" : panelBg(config.panel / 100) }}
                >
                  <span className="mt-0.5 shrink-0">
                    {isDonation ? <DonationAlertsMark size={15} /> : isTwitch ? <TwitchIcon size={13} /> : <Sparkles size={13} />}
                  </span>
                  <p className="min-w-0 font-bold leading-snug" style={{ fontSize: Math.round(13 * font) }}>
                    <span className="font-black" style={{ color: isDonation ? config.accent : "#c9b2ff" }}>
                      {e.actorName}
                    </span>
                    {isDonation && typeof e.amount === "number" && (
                      <span className="ml-1.5 rounded-md px-1.5 py-px font-display font-black text-white" style={{ background: "#ff5a2c", fontSize: Math.round(11 * font) }}>
                        {formatNumber(e.amount)} ₽
                      </span>
                    )}
                    <span className="ml-1.5" style={{ color: config.textColor, opacity: 0.92 }}>
                      {e.message || e.effectLabel}
                    </span>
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
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-5 py-3 text-center font-bold" style={{ ...panelStyle, fontSize: 13 }}>
          Гриб.TV · подключение к симулятору…
        </div>
      )}
    </div>
  );
}
