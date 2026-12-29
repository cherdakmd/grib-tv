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
import { formatMl, jarStateOf } from "@/lib/jar";
import { lookOf } from "@/lib/game";
import {
  aspectSize,
  blockPlacement,
  blockTheme,
  cloneConfig,
  normalizeOverlayConfig,
  parseOverlayConfig,
  type OverlayConfig,
  type OverlayBlockId,
  type StatMetricId,
} from "@/lib/overlay";
import { DEFAULT_SOUND, type SoundCueId, type SoundSettings } from "@/lib/sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import { signaturePhrase, chatterSpeech } from "@/lib/speech";
import { useSoundCues } from "@/lib/use-sound";
import { useChatterSpeech, useEventSpeech } from "@/lib/use-speech";
import MushroomTank from "./MushroomTank";
import TankReactions from "./TankReactions";
import { actionClass } from "@/lib/reactions";
import { useTankReaction } from "@/lib/use-tank-reaction";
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

const DONATION_SLOTS: SoundCueId[] = ["coin", "donate", "bigDonate", "mythicDonate"];

/** Классы позиционирования для блока по углу. */
function cornerClass(pos: OverlayConfig["blocks"][OverlayBlockId]["pos"]): string {
  switch (pos) {
    case "tl":
      return "left-6 top-6 items-start";
    case "tc":
      return "left-1/2 top-6 -translate-x-1/2 items-center";
    case "tr":
      return "right-6 top-6 items-end";
    case "bl":
      return "left-6 bottom-6 items-start";
    case "bc":
      return "left-1/2 bottom-6 -translate-x-1/2 items-center";
    default:
      return "right-6 bottom-6 items-end";
  }
}

export default function OverlayClient({
  config: initialConfig,
  soundDefaults = DEFAULT_SOUND,
  speechDefaults = DEFAULT_SPEECH,
}: {
  config: OverlayConfig;
  soundDefaults?: SoundSettings;
  speechDefaults?: SpeechSettings;
}) {
  // Конфиг живёт в состоянии: редактор присылает правки сообщением, и оверлей
  // перерисовывается без перезагрузки iframe — правки видно сразу.
  const [config, setConfig] = useState<OverlayConfig>(() => cloneConfig(initialConfig));
  const [editorMode, setEditorMode] = useState(false);
  const [data, setData] = useState<BundleDTO | null>(null);
  // Звук и голос из настроек приложения: при загрузке — с сервера, дальше
  // оверлей обновляет их сам, когда стример меняет громкость/голос (SSE + опрос).
  const [liveSound, setLiveSound] = useState<SoundSettings>(soundDefaults);
  const [liveSpeech, setLiveSpeech] = useState<SpeechSettings>(speechDefaults);

  // ---- связь с редактором сцены ------------------------------------------
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; config?: unknown } | null;
      if (!payload || payload.type !== "grib-overlay:config" || !payload.config) return;
      setEditorMode(true);
      setConfig(normalizeOverlayConfig(payload.config));
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) window.parent.postMessage({ type: "grib-overlay:ready" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // ---- живое обновление сцены из базы -------------------------------------
  // Главный путь — SSE (/api/overlay/stream): редактор сохранил сцену, и поток
  // сразу присылает «update» — syncScene перечитывает активную сцену. Запасной
  // путь — сверка раз в 10 секунд (если поток недоступен или порвался):
  // OBS держит источник открытым часами, перезагружать его не нужно.
  const sceneStamp = useRef<string | null>(null);
  const syncScene = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("preset")) return; // ссылка на пресет живёт своей жизнью
    try {
      const res = await fetch("/api/overlay-scenes", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as { active?: { id: string | null; config: unknown } };
      if (!payload.active) return;
      const stamp = `${payload.active.id ?? "default"}:${JSON.stringify(payload.active.config)}`;
      const first = sceneStamp.current === null;
      sceneStamp.current = stamp;
      if (first) return; // при загрузке сцену уже применил сервер
      if (editorMode) return; // редактор присылает конфиг сам — не перебиваем
      const overrides: Record<string, string> = {};
      params.forEach((value, key) => {
        overrides[key] = value;
      });
      setConfig(parseOverlayConfig(overrides, normalizeOverlayConfig(payload.active.config)));
    } catch {
      /* нет сети — просто ждём следующего круга */
    }
  }, [editorMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("preset")) return;
    const timer = window.setInterval(() => void syncScene(), 10_000);
    return () => window.clearInterval(timer);
  }, [syncScene]);

  const [banner, setBanner] = useState<EventDTO | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [speech, setSpeech] = useState<{ id: number; text: string; emoji: string } | null>(null);
  const [spoken, setSpoken] = useState("");
  const speechSeq = useRef(0);
  // Редактору нужны настоящие рамки блоков: он рисует по ним ручки мыши.
  const reportRects = useCallback(() => {
    if (typeof window === "undefined" || window.parent === window) return;
    const width = document.documentElement.clientWidth || window.innerWidth || 1920;
    const height = document.documentElement.clientHeight || window.innerHeight || 1080;
    const rects: Record<string, { x: number; y: number; w: number; h: number }> = {};
    document.querySelectorAll<HTMLElement>("[data-grib-block]").forEach((el) => {
      const box = el.getBoundingClientRect();
      rects[el.dataset.gribBlock ?? ""] = {
        x: (box.left / width) * 100,
        y: (box.top / height) * 100,
        w: (box.width / width) * 100,
        h: (box.height / height) * 100,
      };
    });
    window.parent.postMessage({ type: "grib-overlay:rects", rects, size: { w: width, h: height } }, "*");
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => reportRects());
    const onResize = () => reportRects();
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [config, reportRects, data, banner, speech]);
  const seen = useRef<Set<string> | null>(null);
  const floaterId = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dataRef = useRef<BundleDTO | null>(null);
  const alertSeconds = config.alertSeconds;
  const alertsOn = config.alerts;

  // Звук для OBS: включается параметром ?sound=1. Громкость и тембр — из
  // настроек приложения, если не переопределены (?vol=70&pack=pixel).
  // Звук донат-всплывашки (?alertCue=coin) переопределяет донатные слоты —
  // так одна галочка меняет сигнал именно всплывашки, не трогая остальное.
  const soundSettings: SoundSettings = useMemo(() => {
    const bindings = { ...(liveSound.bindings ?? {}) };
    if (config.alertCue !== "auto") {
      for (const slot of DONATION_SLOTS) bindings[slot] = config.alertCue === "off" ? "off" : (config.alertCue as SoundCueId);
    }
    return {
      ...liveSound,
      enabled: config.sound,
      volume: config.soundVolume > 0 ? config.soundVolume : liveSound.volume,
      pack: config.soundPack === "auto" ? liveSound.pack : (config.soundPack as SoundSettings["pack"]),
      groups: liveSound.groups,
      groupVolume: liveSound.groupVolume,
      bindings,
      reverb: config.soundReverb >= 0 ? config.soundReverb : liveSound.reverb,
      stereo: config.soundStereo === "auto" ? liveSound.stereo : config.soundStereo === "on",
      duckVoice: config.soundDuck === "auto" ? liveSound.duckVoice : config.soundDuck === "on",
      duckLevel: liveSound.duckLevel,
    };
  }, [
    config.sound,
    config.soundVolume,
    config.soundPack,
    config.alertCue,
    config.soundReverb,
    config.soundStereo,
    config.soundDuck,
    liveSound,
  ]);

  const artForSound = config.art === "auto" ? (data?.mushroom.art ?? null) : config.art;
  useSoundCues(data?.events, soundSettings, artForSound);

  // Голос гриба в OBS: тот же синтез, что и в пульте.
  const speechSettings: SpeechSettings = useMemo(
    () => ({
      ...liveSpeech,
      enabled: config.voice,
      volume: config.voiceVolume > 0 ? config.voiceVolume : liveSpeech.volume,
      rate: config.voiceRate,
      pitch: config.voicePitch,
      voice: config.voiceName || liveSpeech.voice,
      chatter: config.speech,
    }),
    [config.voice, config.voiceVolume, config.voiceRate, config.voicePitch, config.voiceName, config.speech, liveSpeech],
  );
  useEventSpeech(data?.events, speechSettings);
  // Интервал болтовни — из настроек голоса (по умолчанию раз в 90 секунд).
  useChatterSpeech(speechSettings, data?.mushroom?.mood, data?.mushroom?.replica, Math.max(30, liveSpeech.chatterSeconds ?? 90) * 1000);

  // Анимации банки в OBS: та же вспышка, что и в пульте, — зритель видит реакцию.
  const overlayReaction = useTankReaction(data?.events);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Демо-всплывашка для редактора (?demo=alert): показывает, как выглядит донат,
  // не трогая настоящего гриба.
  useEffect(() => {
    if (config.demo !== "alert") return;
    const fake: EventDTO = {
      id: "demo-alert",
      mushroomId: "",
      userId: null,
      effectId: null,
      source: "donation_alerts",
      actorName: "Щедрый зритель",
      effectCode: "big_feed",
      effectLabel: "Большая подача",
      message: "На чай и сахар!",
      amount: 500,
      currency: "RUB",
      deltas: { happiness: 9 },
      reaction: null,
      greeting: null,
      createdAt: new Date().toISOString(),
    } as EventDTO;
    setBanner(fake);
    const t = setTimeout(() => setBanner(null), Math.max(4, config.alertSeconds) * 1000);
    return () => clearTimeout(t);
  }, [config.demo, config.alertSeconds]);

  /** Показать реплику в облачке: буквы доезжают по одной — видно, что гриб говорит. */
  const sayLine = useCallback((text: string, emoji = "💬", ms?: number) => {
    const clean = text.trim();
    if (!clean) return;
    const id = ++speechSeq.current;
    setSpeech({ id, text: clean, emoji });
    setSpoken("");
    const life = ms ?? Math.min(12_000, Math.max(3200, clean.length * 95 + 1400));
    window.setTimeout(() => {
      setSpeech((current) => (current && current.id === id ? null : current));
    }, life);
  }, []);

  // Буквы проявляются по одной — «печатная машинка» в облачке.
  useEffect(() => {
    if (!speech) {
      setSpoken("");
      return;
    }
    let shown = 0;
    const step = Math.max(14, Math.min(42, Math.round(2200 / Math.max(1, speech.text.length))));
    const timer = window.setInterval(() => {
      shown += 1;
      setSpoken(speech.text.slice(0, shown));
      if (shown >= speech.text.length) window.clearInterval(timer);
    }, step);
    return () => window.clearInterval(timer);
  }, [speech]);

  // Демо-реплика для редактора (?demo=speech): облачко видно сразу, без зрителя.
  useEffect(() => {
    if (config.demo !== "speech") return;
    const samples = [
      "Привет, чат! Я сегодня особенно пузырчатый 🫧",
      "Кто там у банки? Заходите на чай!",
      "Я тут подумал: сахар — это любовь.",
      "Слышал новый донат — размечтался о царской подаче.",
    ];
    let i = 0;
    const tick = () => {
      sayLine(samples[i % samples.length], ["🫧", "💚", "🍵", "👑"][i % 4]);
      i += 1;
    };
    tick();
    const timer = window.setInterval(tick, Math.max(5, config.speechSeconds) * 1000);
    return () => window.clearInterval(timer);
  }, [config.demo, config.speechSeconds, sayLine]);

  /**
   * Свежее событие — гриб отвечает тем, что сказал бы вживую: реплика из
   * события оказывается в облачке, а не только в баннере доната.
   */
  const lastEvent = data?.events?.[0] ?? null;
  const lastEventRef = useRef<string | null>(null);
  useEffect(() => {
    if (!config.speech || !lastEvent) return;
    if (lastEventRef.current === lastEvent.id) return;
    lastEventRef.current = lastEvent.id;
    const ageMs = Date.now() - new Date(lastEvent.createdAt).getTime();
    if (Number.isFinite(ageMs) && ageMs > 180_000) return; // старое не пересказываем
    const text = lastEvent.reaction?.trim() || lastEvent.message?.trim() || "";
    if (text) sayLine(text, lastEvent.source === "donation_alerts" ? "💸" : "💬");
  }, [config.speech, lastEvent, sayLine]);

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
      // Свежие звук и голос из настроек (их мог поменять стример в пульте).
      if (j.settings?.sound) setLiveSound((prev) => (JSON.stringify(prev) === JSON.stringify(j.settings.sound) ? prev : j.settings.sound));
      if (j.settings?.speech) setLiveSpeech((prev) => (JSON.stringify(prev) === JSON.stringify(j.settings.speech) ? prev : j.settings.speech));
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

  // Мгновенная синхронизация: SSE-поток шлёт «update», как только в редакторе
  // сохранили сцену или в настройках поменяли звук/голос. Опрос выше остаётся
  // запасным путём на случай, если поток недоступен.
  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("preset")) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource("/api/overlay/stream");
    } catch {
      return;
    }
    const onUpdate = () => {
      void syncScene();
      void refresh();
    };
    source.addEventListener("update", onUpdate);
    return () => {
      source?.removeEventListener("update", onUpdate);
      source?.close();
    };
  }, [syncScene, refresh]);

  // Питомец болтает сам: реплики берутся из настроения, стадии и болезней.
  // Раз в три реплики — своя фраза из гардероба.
  useEffect(() => {
    if (!config.speech) {
      setSpeech(null);
      return;
    }
    const say = () => {
      const m = dataRef.current?.mushroom;
      if (!m) return;
      const line = chatterFor(m);
      const text = Math.random() < 0.34 ? signaturePhrase(m.replica) : line.text;
      sayLine(text, line.emoji);
    };
    const first = setTimeout(say, 2500);
    const t = setInterval(say, Math.max(4, config.speechSeconds) * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [config.speech, config.speechSeconds, sayLine]);

  const m = data?.mushroom;
  const activeGoal = data?.goals?.find((g) => g.status === "active") ?? null;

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

  const jar = useMemo(() => (m ? jarStateOf(m) : null), [m]);

  const themeFor = (id: OverlayBlockId) => blockTheme(config, id);
  const panelBg = (alpha: number) =>
    config.background === "cream" ? `rgba(249, 238, 218, ${alpha})` : `rgba(12, 8, 4, ${alpha})`;
  const shadow = config.shadow ? "0 18px 40px rgba(0,0,0,0.45)" : "none";

  const jarTheme = themeFor("jar");
  // Сцена 9:16 уже горизонтальной в 1.78 раза — размеры в px считаем от ширины
  // сцены, чтобы портретный вариант выглядел как тот же макет, а не как «зум».
  const designScale = aspectSize(config.aspect).width / 1920;
  const jarPos = blockPlacement(config, "jar");
  const tankWidth = Math.round(jarTheme.width * jarTheme.scale * designScale);

  const styleFor = (id: OverlayBlockId) => {
    const t = themeFor(id);
    return {
      panel: {
        background: panelBg(t.panel / 100),
        borderRadius: Math.round(t.radius * designScale),
        color: t.textColor,
        boxShadow: shadow,
        backdropFilter: "blur(6px)",
      } as const,
      accent: t.accent,
      text: t.textColor,
      fontFamily: t.font,
      px: (size: number) => Math.round(size * t.fontScale * designScale),
      width: Math.round(t.width * t.scale * designScale),
      corner: cornerClass(t.pos),
    };
  };

  // Облачко реплики: фон чуть плотнее панели банки, чтобы текст читался.
  const speechBg = panelBg(Math.min(1, (config.blocks.jar.panel ?? config.panel) / 100 + 0.15));
  const talking = Boolean(speech) && config.speech;

  // Свободные координаты (x/y в % от сцены) перекрывают угол-якорь.
  const blockCorner = (id: OverlayBlockId) => (blockPlacement(config, id).free ? undefined : styleFor(id).corner);
  const blockPlace = (id: OverlayBlockId) => {
    const place = blockPlacement(config, id);
    return place.free
      ? { left: `${place.x}%`, top: `${place.y}%`, zIndex: place.z }
      : { zIndex: place.z };
  };

  const feedEvents = (data?.events ?? []).slice(0, config.chatLines).reverse();
  const stageInfo = m ? stageMeta(m.stage) : null;
  const moodInfo = m ? MOOD_META[m.mood] : null;

  // ---------------------------------------------------------------- донаты
  const bannerAmount = banner?.amount ?? 0;
  const tier =
    bannerAmount >= 1000
      ? { kicker: "Мифический донат", gradient: "linear-gradient(90deg,#7b3ff2,#c026d3,#f59e0b)", glow: "rgba(192,38,211,0.8)", accent: "#e9c8ff", icon: "✨" }
      : bannerAmount >= 300
        ? { kicker: "Царская подача", gradient: "linear-gradient(90deg,#b8860b,#d8a53b,#ffe08a)", glow: "rgba(216,165,59,0.85)", accent: "#ffe7a3", icon: "👑" }
        : { kicker: "Тёплая поддержка", gradient: "linear-gradient(90deg,#c22e08,#ff7a4d,#ffb59c)", glow: "rgba(255,90,44,0.85)", accent: "#ffb59c", icon: "💛" };
  const alertTheme = styleFor("alerts");
  const kickerText = config.alertKicker.trim() || tier.kicker;
  const alertBorder =
    config.alertStyle === "flat"
      ? `2px solid ${alertTheme.accent}`
      : config.alertStyle === "neon"
        ? `2px solid ${alertTheme.accent}`
        : "none";
  const alertGlow = config.alertStyle === "neon" ? `0 0 28px ${alertTheme.accent}` : tier.glow;
  const alertAnimClass =
    config.alertAnim === "pop" ? "banner-pop" : config.alertAnim === "slide" ? "banner-slide" : "banner-drop";

  // ---------------------------------------------------------------- цель
  const goalTheme = styleFor("goal");
  const goalDone = activeGoal ? activeGoal.status === "done" || activeGoal.value >= activeGoal.target : false;
  const goalPct = activeGoal ? Math.min(100, Math.max(0, goalDone ? 100 : activeGoal.percent)) : 0;

  return (
    <div
      className="pointer-events-none fixed inset-0 select-none overflow-hidden"
      style={{
        background: config.background === "dark" ? "#120a05" : config.background === "cream" ? "#f7ecd7" : "transparent",
        fontFamily: config.background === "transparent" ? undefined : "var(--font-manrope), system-ui, sans-serif",
      }}
    >
      {/* ====================== БАНКА ====================== */}
      {config.jar && m && (
        <div
          data-grib-block="jar"
          className={cn("absolute flex flex-col", blockCorner("jar"))}
          style={{ width: tankWidth, ...blockPlace("jar") }}
        >
          {config.speech && speech && (
            <div key={speech.id} className="grib-bubble relative z-10 mb-3 w-full" aria-live="polite">
              <div
                className="grib-bubble-body px-3.5 py-2.5 text-center font-bold leading-snug"
                style={{
                  ...styleFor("jar").panel,
                  borderRadius: Math.max(14, styleFor("jar").panel.borderRadius ?? 18),
                  borderBottomLeftRadius: 6,
                  fontSize: styleFor("jar").px(13),
                  background: speechBg,
                }}
              >
                <span aria-hidden className="mr-1">{speech.emoji}</span>
                <span>{spoken}</span>
                {spoken.length < speech.text.length && <span aria-hidden className="grib-caret">▍</span>}
              </div>
              <span aria-hidden className="grib-bubble-tail" style={{ background: speechBg }} />
            </div>
          )}
          <div className={cn("relative w-full", talking && "grib-talking")}>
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
                dead={m.dead}
                className="h-auto w-full"
              />
              {overlayReaction && <TankReactions reaction={overlayReaction.reaction} runId={overlayReaction.id} />}
            </div>

            {config.floaters && (
              <div className="absolute inset-0">
                {floaters.map((f) => (
                  <span
                    key={f.id}
                    className="floater absolute top-[38%] whitespace-nowrap rounded-full px-2.5 py-1 font-black shadow-lg"
                    style={{
                      left: `${f.left}%`,
                      fontSize: styleFor("jar").px(11),
                      fontFamily: styleFor("jar").fontFamily,
                      background: f.tone === "good" ? jarTheme.accent : "#ff8fa8",
                      color: f.tone === "good" ? "#20320f" : "#5c1226",
                    }}
                  >
                    {f.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================== ИНФО-ПОЛОСКИ ====================== */}
      {(config.name || config.badge || config.age || config.mood || config.ailments || config.jarGauge) && m && (
        <div
          data-grib-block="info"
          className={cn("absolute flex flex-col", blockCorner("info"))}
          style={{ width: styleFor("info").width, ...blockPlace("info") }}
        >
          {config.name && (
            <span
              className="font-black leading-none"
              style={{ fontSize: styleFor("info").px(18), color: styleFor("info").text, fontFamily: styleFor("info").fontFamily, textShadow: "0 2px 12px rgba(0,0,0,0.85)" }}
            >
              {m.name}
            </span>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5" style={{ justifyContent: "inherit" }}>
            {config.badge && stageInfo && (
              <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9), color: styleFor("info").accent }}>
                {stageInfo.label} · {TEA_TYPES[m.teaType]?.label ?? "чай"}
              </span>
            )}
            {config.age && (
              <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9) }}>
                {m.ageDays} дн · {m.lifePhase}
              </span>
            )}
            {config.mood && moodInfo && (
              <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9) }}>
                {moodInfo.emoji} {moodInfo.label}
              </span>
            )}
            {config.jarGauge && jar && (
              <span
                className="px-2 py-0.5 font-black uppercase tracking-[0.16em]"
                style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9), color: jar.danger ? "#ffb3b3" : undefined }}
                title={jar.hint}
              >
                🫖 {formatMl(jar.ml)} / 3 л{jar.zone === "overflow" ? " · перелив" : jar.danger ? " · мало" : ""}
              </span>
            )}
            {config.ailments &&
              m.ailments.map((a) => (
                <span key={a.id} className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9), color: "#ffb3b3" }}>
                  {a.emoji} {a.label}
                </span>
              ))}
            {m.dead && (
              <span className="px-2 py-0.5 font-black uppercase tracking-[0.16em]" style={{ ...styleFor("info").panel, fontSize: styleFor("info").px(9), color: "#ffb3b3" }}>
                💀 засох
              </span>
            )}
          </div>
          {config.jarGauge && jar && (
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style={{ background: "rgba(0,0,0,0.35)" }}>
              <div
                className="h-full rounded-full transition-[width] duration-700"
                style={{ width: `${jar.pct}%`, background: jar.zone === "overflow" ? "linear-gradient(90deg,#ff7a4d,#e04a3a)" : styleFor("info").accent }}
              />
            </div>
          )}
        </div>
      )}

      {/* ====================== ШКАЛЫ ====================== */}
      {config.stats && m && (
        <div
          data-grib-block="stats"
          className={cn("absolute grid grid-cols-1 gap-1.5", blockCorner("stats"))}
          style={{ width: styleFor("stats").width, ...blockPlace("stats") }}
        >
          {config.statsMetrics.map((id) => {
            const value = metricValue(m, id);
            return (
              <div key={id} className="px-2 py-1.5" style={styleFor("stats").panel}>
                <div className="flex items-center justify-between font-black uppercase tracking-wide" style={{ fontSize: styleFor("stats").px(9), color: styleFor("stats").text }}>
                  <span>{METRIC_LABEL[id]}</span>
                  <span className="tabular-nums">{Math.round(value)}</span>
                </div>
                <div className="mt-1 overflow-hidden rounded-full" style={{ height: Math.max(3, styleFor("stats").px(5)), background: "rgba(255,255,255,0.18)" }}>
                  <div className="meter-fill h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: styleFor("stats").accent }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ====================== СБОР СРЕДСТВ ====================== */}
      {config.goals && activeGoal && (
        <div
          data-grib-block="goal"
          className={cn("absolute", blockCorner("goal"))}
          style={{ width: goalTheme.width, ...blockPlace("goal") }}
        >
          {config.goalStyle === "ring" ? (
            <div className="flex items-center gap-3 px-3 py-2.5" style={styleFor("goal").panel}>
              <svg viewBox="0 0 80 80" className="shrink-0" width={58} height={58} aria-hidden>
                <circle cx="40" cy="40" r="32" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="9" />
                <circle
                  cx="40"
                  cy="40"
                  r="32"
                  fill="none"
                  stroke={styleFor("goal").accent}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={`${(goalPct / 100) * 201} 201`}
                  transform="rotate(-90 40 40)"
                />
              </svg>
              <div className="min-w-0">
                <p className="truncate font-black" style={{ fontSize: styleFor("goal").px(13), color: styleFor("goal").text }}>{activeGoal.title}</p>
                {config.goalShowPercent && (
                  <p className="font-black tabular-nums" style={{ fontSize: styleFor("goal").px(15), color: styleFor("goal").accent }}>{Math.round(goalPct)}%</p>
                )}
                <p className="truncate" style={{ fontSize: styleFor("goal").px(10), color: styleFor("goal").text, opacity: 0.75 }}>
                  {formatNumber(activeGoal.value)} / {formatNumber(activeGoal.target)} ₽
                </p>
              </div>
            </div>
          ) : (
            <div className="px-3 py-2.5" style={styleFor("goal").panel}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate font-black" style={{ fontSize: styleFor("goal").px(12), color: styleFor("goal").text }}>{activeGoal.title}</p>
                {config.goalShowPercent && (
                  <b className="shrink-0 tabular-nums" style={{ fontSize: styleFor("goal").px(12), color: styleFor("goal").accent }}>
                    {goalDone ? "выполнено" : `${Math.round(goalPct)}%`}
                  </b>
                )}
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: "rgba(0,0,0,0.35)" }}>
                <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${goalPct}%`, background: styleFor("goal").accent }} />
              </div>
              <p className="mt-1 tabular-nums" style={{ fontSize: styleFor("goal").px(10), color: styleFor("goal").text, opacity: 0.8 }}>
                {formatNumber(activeGoal.value)} / {formatNumber(activeGoal.target)} ₽
              </p>
              {config.goalShowReward && activeGoal.rewardText && (
                <p className="mt-0.5 truncate" style={{ fontSize: styleFor("goal").px(9), color: styleFor("goal").text, opacity: 0.6 }}>
                  {activeGoal.rewardText}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ====================== ДОНАТ-ВСПЛЫВАШКА ====================== */}
      {banner && config.alerts && (
        <div
          key={banner.id}
          data-grib-block="alerts"
          className={cn("absolute", alertAnimClass, blockCorner("alerts"))}
          style={{ width: Math.min(920, alertTheme.width), ...blockPlace("alerts") }}
        >
          <div
            style={{
              borderRadius: alertTheme.panel.borderRadius,
              background: config.alertStyle === "auto" || config.alertStyle === "neon" ? tier.gradient : "transparent",
              padding: config.alertStyle === "auto" || config.alertStyle === "neon" ? 2 : 0,
              border: alertBorder,
              boxShadow: `0 24px 60px -18px ${alertGlow}`,
            }}
          >
            <div
              className="flex items-center gap-3"
              style={{
                ...alertTheme.panel,
                background: panelBg(0.94),
                borderRadius: Math.max(2, (config.blocks.alerts.radius ?? config.radius) - 2),
                padding: `${alertTheme.px(10)}px ${alertTheme.px(14)}px`,
              }}
            >
              <span className="grid shrink-0 place-items-center rounded-2xl" style={{ height: alertTheme.px(44), width: alertTheme.px(44), background: "rgba(255,90,44,0.2)" }}>
                <DonationAlertsMark size={alertTheme.px(28)} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-black uppercase tracking-[0.24em]" style={{ fontSize: alertTheme.px(10), color: tier.accent }}>
                  <span aria-hidden>{tier.icon}</span> {kickerText} · {banner.effectLabel}
                </p>
                <p className="truncate font-black" style={{ fontSize: alertTheme.px(20), color: alertTheme.text, fontFamily: alertTheme.fontFamily }}>
                  {banner.actorName}
                  {typeof banner.amount === "number" && (
                    <span className="ml-2" style={{ color: alertTheme.accent }}>
                      {formatNumber(banner.amount)} {banner.currency === "RUB" ? "₽" : banner.currency}
                    </span>
                  )}
                </p>
                {banner.message && (
                  <p className="truncate font-semibold" style={{ fontSize: alertTheme.px(13), color: alertTheme.text, opacity: 0.8 }}>
                    «{banner.message}»
                  </p>
                )}
              </div>
              <Sparkles size={alertTheme.px(24)} className="hidden shrink-0 sm:block" style={{ color: alertTheme.accent }} />
            </div>
          </div>
        </div>
      )}

      {/* ====================== ЛЕНТА СОБЫТИЙ ====================== */}
      {config.chat && (
        <div
          data-grib-block="feed"
          className={cn("absolute", blockCorner("feed"))}
          style={{ width: styleFor("feed").width, ...blockPlace("feed") }}
        >
          <div className="flex flex-col gap-1.5">
            {feedEvents.map((e) => {
              const isDonation = e.source === "donation_alerts";
              const isTwitch = e.source === "channel_points" || e.source === "twitch_pubsub";
              return (
                <div
                  key={e.id}
                  className={cn("flex gap-2", config.feedCompact ? "items-center px-2 py-1" : "items-start px-3 py-2")}
                  style={{ ...styleFor("feed").panel, background: isDonation ? panelBg(0.85) : undefined }}
                >
                  <span className={config.feedCompact ? "shrink-0" : "mt-0.5 shrink-0"}>
                    {isDonation ? <DonationAlertsMark size={styleFor("feed").px(15)} /> : isTwitch ? <TwitchIcon size={styleFor("feed").px(13)} /> : <Sparkles size={styleFor("feed").px(13)} />}
                  </span>
                  <p className="min-w-0 truncate font-bold leading-snug" style={{ fontSize: styleFor("feed").px(13), color: styleFor("feed").text, fontFamily: styleFor("feed").fontFamily }}>
                    <span className="font-black" style={{ color: isDonation ? styleFor("feed").accent : "#c9b2ff" }}>
                      {e.actorName}
                    </span>
                    {isDonation && typeof e.amount === "number" && (
                      <span className="ml-1.5 rounded-md px-1.5 py-px font-black text-white" style={{ background: "#ff5a2c", fontSize: styleFor("feed").px(11) }}>
                        {formatNumber(e.amount)} ₽
                      </span>
                    )}
                    <span className="ml-1.5" style={{ opacity: 0.92 }}>{e.message || e.effectLabel}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================== ОЖИДАНИЕ ====================== */}
      {!m && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-5 py-3 text-center font-bold" style={{ ...styleFor("jar").panel, fontSize: 13 }}>
          Гриб.TV · подключение к симулятору…
        </div>
      )}
    </div>
  );
}

/** Голосовая реплика для превью в редакторе (используется студией). */
export function previewChatter(mood: "happy" | "calm" | "sad" | "toxic", replica?: string): string {
  return chatterSpeech(mood, replica);
}
