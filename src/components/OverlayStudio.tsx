"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Layers,
  LayoutTemplate,
  MoveDiagonal2,
  Loader2,
  MonitorPlay,
  Plus,
  RotateCcw,
  Redo2,
  Save,
  Trash2,
  Undo2,
  Type,
  Volume2,
  Wand2,
} from "lucide-react";
import OverlayCanvas from "./OverlayCanvas";
import { ART_STYLES, NEON_ACCENTS, PIXEL_PALETTES, cn } from "@/lib/game";
import {
  BLOCK_META,
  DEFAULT_OVERLAY,
  OVERLAY_FONTS,
  OVERLAY_POSITIONS,
  STAT_METRICS,
  blockEnabled,
  blockPlacement,
  blockTheme,
  normalizeOverlayConfig,
  overlayQuery,
  withBlockAnchor,
  withBlockEnabled,
  withBlockLayer,
  withBlockLocked,
  OVERLAY_SCENE_PRESETS,
  scenePresetConfig,
  aspectSize,
  OVERLAY_ASPECTS,
  type OverlayBackground,
  type OverlayBlockId,
  type OverlayBlockStyle,
  type OverlayConfig,
  type OverlayFontId,
  type OverlayPos,
  type StatMetricId,
} from "@/lib/overlay";
import { SOUND_CUES, SOUND_PACKS } from "@/lib/sound";
import { parseVoice, piperVoiceString, type PiperVoiceInfo } from "@/lib/voice/catalog";

// ===========================================================================
// OverlayStudio — полноценный редактор оверлея для OBS (1.16.0).
//
// Слева — вкладки по блокам (банка, инфо-полоски, шкалы, сбор средств,
// донат-всплывашки, лента), у каждого блока свой угол, размер, шрифт, акцент и
// панель. Справа — живой предпросмотр настоящего виджета и готовая ссылка для
// OBS. Всё, что видно в превью, будет видно и в эфире.
// ===========================================================================

type Preset = { id: string; name: string; config: OverlayConfig; query: string; updatedAt: string };

type TabId = "scenes" | "jar" | "info" | "stats" | "goal" | "alerts" | "feed" | "style" | "sound" | "presets";

/** Сцена из базы — то, что реально стоит в OBS по ссылке /overlay. */
type Scene = { id: string; name: string; aspect: string; config: OverlayConfig; active: boolean; updatedAt: string };

const TABS: Array<{ id: TabId; label: string; emoji: string }> = [
  { id: "scenes", label: "Сцены", emoji: "🗂️" },
  { id: "jar", label: "Банка", emoji: "🫙" },
  { id: "info", label: "Инфо-полоски", emoji: "🏷️" },
  { id: "stats", label: "Шкалы", emoji: "📊" },
  { id: "goal", label: "Сбор средств", emoji: "🎯" },
  { id: "alerts", label: "Донаты", emoji: "💸" },
  { id: "feed", label: "Лента", emoji: "📜" },
  { id: "style", label: "Сцена", emoji: "🎨" },
  { id: "sound", label: "Звук и голос", emoji: "🔊" },
  { id: "presets", label: "Пресеты", emoji: "💾" },
];

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
        {label}
        <b className="font-display text-[0.76rem] tabular-nums text-tea-950">
          {value}
          {suffix}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-tea-600"
      />
    </label>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      aria-pressed={value}
      title={hint}
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition",
        value ? "border-tea-500 bg-tea-500/10 text-tea-950" : "border-tea-700/15 bg-white/60 text-tea-900/55 hover:border-tea-400",
      )}
    >
      <span className="text-[0.78rem] font-extrabold">{label}</span>
      <span className={cn("h-4 w-7 rounded-full p-0.5 transition", value ? "bg-tea-600" : "bg-tea-950/15")}>
        <span className={cn("block h-3 w-3 rounded-full bg-white transition", value && "translate-x-3")} />
      </span>
    </button>
  );
}

function PosPicker({ value, onChange }: { value: OverlayPos; onChange: (v: OverlayPos) => void }) {
  return (
    <div>
      <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Угол сцены</span>
      <div className="mt-1 grid w-[9.5rem] grid-cols-3 gap-1">
        {OVERLAY_POSITIONS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            aria-pressed={value === p.id}
            aria-label={p.label}
            title={p.label}
            className={cn(
              "h-7 rounded-md border text-[0.6rem] font-black transition",
              value === p.id ? "border-tea-600 bg-tea-600 text-cream-50" : "border-tea-700/20 bg-white/70 text-tea-800/50 hover:border-tea-400",
            )}
          >
            {p.id.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

function ColorOrGlobal({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string | null;
  fallback: string;
  onChange: (v: string | null) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
        {label}
        <button
          type="button"
          onClick={() => onChange(value === null ? fallback : null)}
          className="text-[0.62rem] font-black uppercase tracking-wide text-tea-600 underline-offset-2 hover:underline"
        >
          {value === null ? "общий" : "свой"}
        </button>
      </span>
      <input
        type="color"
        value={value ?? fallback}
        onChange={(e) => onChange(e.target.value)}
        disabled={value === null}
        className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-tea-700/20 bg-white disabled:opacity-40"
      />
    </label>
  );
}

/** Настройки одного блока: угол, размер, шрифт, цвета, панель. */
function BlockControls({
  config,
  id,
  onChange,
}: {
  config: OverlayConfig;
  id: OverlayBlockId;
  onChange: (patch: Partial<OverlayBlockStyle>) => void;
}) {
  const b = config.blocks[id];
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <PosPicker value={b.pos} onChange={(pos) => onChange({ pos })} />
      <div className="grid gap-2">
        <Slider label="Ширина блока" value={b.width} min={120} max={900} suffix=" px" onChange={(width) => onChange({ width })} />
        <Slider label="Размер блока" value={b.scale} min={40} max={240} suffix="%" onChange={(scale) => onChange({ scale })} />
      </div>
      <div>
        <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Шрифт блока</span>
        <div className="mt-1 flex flex-wrap gap-1">
          {(Object.keys(OVERLAY_FONTS) as OverlayFontId[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onChange({ font: f })}
              aria-pressed={b.font === f}
              title={OVERLAY_FONTS[f].hint}
              style={{ fontFamily: OVERLAY_FONTS[f].css }}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-[0.74rem] font-extrabold transition",
                b.font === f ? "border-tea-600 bg-tea-600 text-cream-50" : "border-tea-700/20 bg-white/70 text-tea-800/70 hover:border-tea-400",
              )}
            >
              {OVERLAY_FONTS[f].label}
            </button>
          ))}
        </div>
      </div>
      <Slider label="Размер шрифта" value={b.fontScale} min={60} max={220} suffix="%" onChange={(fontScale) => onChange({ fontScale })} />
      <ColorOrGlobal label="Акцент блока" value={b.accent} fallback={config.accent} onChange={(accent) => onChange({ accent })} />
      <ColorOrGlobal label="Текст блока" value={b.textColor} fallback={config.textColor} onChange={(textColor) => onChange({ textColor })} />
      <div className="grid gap-2">
        <Slider
          label="Прозрачность панели"
          value={b.panel ?? config.panel}
          min={0}
          max={100}
          suffix="%"
          onChange={(panel) => onChange({ panel })}
        />
        <Slider label="Радиус" value={b.radius ?? config.radius} min={0} max={64} suffix=" px" onChange={(radius) => onChange({ radius })} />
      </div>
    </div>
  );
}

// Быстрые раскладки для вкладки «Сцена»: чистые функции «конфиг → конфиг»,
// чтобы их можно было звать и из истории правок, и из кнопок.
const QUICK_LAYOUTS: Array<{ id: string; label: string; hint: string; patch: (c: OverlayConfig) => OverlayConfig }> = [
    {
    id: "corner",
    label: "Уголок",
    hint: "Банка в правом нижнем углу, инфо-полоски сверху справа",
    patch: (c) => ({
        ...c,
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        blocks: {
          ...c.blocks,
          jar: { ...c.blocks.jar, pos: "br", width: 300, x: null, y: null },
          info: { ...c.blocks.info, pos: "tr", width: 280, x: null, y: null },
          stats: { ...c.blocks.stats, pos: "br", width: 260, x: null, y: null },
          goal: { ...c.blocks.goal, pos: "tl", width: 380, x: null, y: null },
          alerts: { ...c.blocks.alerts, pos: "tc", width: 560, x: null, y: null },
          feed: { ...c.blocks.feed, pos: "bl", width: 360, x: null, y: null },
        },
      }),
    },
    {
    id: "full",
    label: "Полный эфир",
    hint: "Всё включено: банка, шкалы, цель, лента и донаты",
    patch: (c) => ({
        ...c,
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        stats: true,
        goals: true,
        chat: true,
        alerts: true,
        floaters: true,
        blocks: {
          ...c.blocks,
          jar: { ...c.blocks.jar, pos: "bc", width: 300, x: null, y: null },
          info: { ...c.blocks.info, pos: "tc", width: 320, x: null, y: null },
          stats: { ...c.blocks.stats, pos: "br", width: 260, x: null, y: null },
          goal: { ...c.blocks.goal, pos: "tl", width: 400, x: null, y: null },
          alerts: { ...c.blocks.alerts, pos: "tc", width: 600, x: null, y: null },
          feed: { ...c.blocks.feed, pos: "bl", width: 400, x: null, y: null },
        },
      }),
    },
    {
    id: "clean",
    label: "Только банка",
    hint: "Чистая сцена: банка, имя и объём — ничего лишнего",
    patch: (c) => ({
        ...c,
        jar: true,
        name: true,
        badge: false,
        age: false,
        mood: false,
        ailments: false,
        jarGauge: true,
        stats: false,
        goals: false,
        chat: false,
        alerts: false,
        floaters: false,
        speech: false,
        blocks: { ...c.blocks, jar: { ...c.blocks.jar, pos: "br", width: 340, x: null, y: null } },
      }),
    },
];

export default function OverlayStudio({ authed, variant = "studio" }: { authed: boolean; variant?: "studio" | "window" }) {
  // windowMode — полноформатный редактор в отдельном окне: сцена занимает всё
  // место, настройки уезжают в узкую колонку слева.
  const windowMode = variant === "window";
  const [config, setConfigState] = useState<OverlayConfig>(() => normalizeOverlayConfig(DEFAULT_OVERLAY));

  // История правок (Ctrl+Z / Ctrl+Shift+Z). Перетаскивание — это десятки
  // изменений, поэтому серию быстрых правок (меньше 0,45 с между ними) считаем
  // одним шагом. Длину истории держим в состоянии — иначе кнопки не обновятся.
  const configRef = useRef(config);
  const pastRef = useRef<OverlayConfig[]>([]);
  const futureRef = useRef<OverlayConfig[]>([]);
  const lastPushRef = useRef(0);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });

  // Свежий конфиг всегда доступен обработчикам (ref пишем в эффекте, не в рендере).
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const syncHistory = useCallback(() => {
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
  }, []);

  const setConfig = useCallback(
    (updater: OverlayConfig | ((current: OverlayConfig) => OverlayConfig)) => {
      const current = configRef.current;
      const next = typeof updater === "function" ? (updater as (c: OverlayConfig) => OverlayConfig)(current) : updater;
      if (next === current) return;
      const now = Date.now();
      if (now - lastPushRef.current > 450) {
        pastRef.current = [...pastRef.current.slice(-59), current];
        futureRef.current = [];
        lastPushRef.current = now;
        syncHistory();
      }
      configRef.current = next;
      setConfigState(next);
    },
    [syncHistory],
  );

  /** Заменить конфиг целиком (загрузка сцены, пресет, отмена) — без шага истории. */
  const replaceConfig = useCallback((next: OverlayConfig) => {
    configRef.current = next;
    setConfigState(next);
  }, []);

  const undo = useCallback(() => {
    const previous = pastRef.current.pop();
    if (!previous) return;
    futureRef.current.push(configRef.current);
    lastPushRef.current = 0;
    configRef.current = previous;
    setConfigState(previous);
    syncHistory();
  }, [syncHistory]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(configRef.current);
    lastPushRef.current = 0;
    configRef.current = next;
    setConfigState(next);
    syncHistory();
  }, [syncHistory]);

  const canUndo = historyCounts.past > 0;
  const canRedo = historyCounts.future > 0;
  const [tab, setTab] = useState<TabId>("scenes");
  const [presets, setPresets] = useState<Preset[]>([]);
  const [customVoices, setCustomVoices] = useState<PiperVoiceInfo[]>([]);
  const [name, setName] = useState("Мой оверлей");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  // ---- сцены: адрес в OBS постоянный, настройки живут здесь --------------
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [sceneId, setSceneId] = useState<string | null>(null);
  const [sceneName, setSceneName] = useState("Основная сцена");
  const [selected, setSelected] = useState<OverlayBlockId | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const loaded = useRef(false);
  const savedSnapshot = useRef("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsedVoice = parseVoice(config.voiceName);
  const query = useMemo(() => overlayQuery(config), [config]);
  // Разовая ссылка с настройками в адресе — для пресетов и отладки.
  const queryUrl = typeof window !== "undefined" ? `${window.location.origin}/overlay?${query}` : `/overlay?${query}`;
  // Стабильная ссылка: ровно её вставляют в OBS один раз и больше не трогают.
  const overlayUrl = typeof window !== "undefined" ? `${window.location.origin}/overlay` : "/overlay";
  const size = aspectSize(config.aspect);

  // Пресеты оверлея и свои голоса из настроек — оба списка нужны для редактора.
  const load = useCallback(async () => {
    try {
      const [sceneRes, presetRes, voiceRes] = await Promise.all([
        fetch("/api/overlay-scenes", { cache: "no-store" }),
        fetch("/api/overlay-presets", { cache: "no-store" }),
        fetch("/api/voice/catalog", { cache: "no-store" }),
      ]);
      const sceneJson = (await sceneRes.json().catch(() => ({}))) as {
        scenes?: Scene[];
        active?: { id: string | null; name: string; config: unknown };
      };
      const j = await presetRes.json().catch(() => ({}));
      const voices = await voiceRes.json().catch(() => ({}));
      if (Array.isArray(j.presets)) setPresets(j.presets as Preset[]);
      if (Array.isArray(voices.installed)) setCustomVoices(voices.installed as PiperVoiceInfo[]);
      if (Array.isArray(sceneJson.scenes)) setScenes(sceneJson.scenes);
      // Стартуем с активной сцены: то, что сейчас в эфире, — то и в редакторе.
      if (!loaded.current && sceneJson.active) {
        const sceneConfig = normalizeOverlayConfig(sceneJson.active.config);
        replaceConfig(sceneConfig);
        setSceneId(sceneJson.active.id);
        setSceneName(sceneJson.active.name || "Основная сцена");
        savedSnapshot.current = JSON.stringify(sceneConfig);
        loaded.current = true;
      }
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // ---------------------------------------------------------------- сцены
  const persist = useCallback(
    async (next: OverlayConfig, opts: { name?: string } = {}) => {
      if (!authed) return;
      const sceneNameNext = (opts.name ?? sceneName).trim() || "Основная сцена";
      setSaveState("saving");
      try {
        const res = await fetch("/api/overlay-scenes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: sceneId, name: sceneNameNext, config: next }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
        if (Array.isArray(j.scenes)) setScenes(j.scenes as Scene[]);
        const saved = j.scene as Scene | undefined;
        if (saved?.id) setSceneId(saved.id);
        savedSnapshot.current = JSON.stringify(next);
        setSaveState("saved");
      } catch (e) {
        setSaveState("error");
        setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось сохранить сцену" });
      }
    },
    [authed, sceneId, sceneName],
  );

  // Автосохранение: правка в редакторе через секунду уже в эфире — OBS
  // перезагружать не нужно, ссылка не меняется.
  useEffect(() => {
    if (!loaded.current || !authed) return;
    if (JSON.stringify(config) === savedSnapshot.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void persist(config);
    }, 900);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [config, authed, persist]);

  const applyScene = (scene: Scene) => {
    const next = normalizeOverlayConfig(scene.config);
    replaceConfig(next);
    setSceneId(scene.id);
    setSceneName(scene.name);
    savedSnapshot.current = JSON.stringify(next);
    setNotice({ tone: "ok", text: `Сцена «${scene.name}» — в эфире` });
  };

  const activateSceneRemote = async (id: string) => {
    setBusy(`act:${id}`);
    try {
      const res = await fetch("/api/overlay-scenes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, active: true }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      if (Array.isArray(j.scenes)) setScenes(j.scenes as Scene[]);
      const target = (j.scenes as Scene[] | undefined)?.find((scene) => scene.id === id);
      if (target) applyScene(target);
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось переключить сцену" });
    } finally {
      setBusy(null);
    }
  };

  const renameScene = async (id: string, nextName: string) => {
    const clean = nextName.trim().slice(0, 60);
    if (!clean) return;
    try {
      const res = await fetch("/api/overlay-scenes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name: clean }),
      });
      const j = await res.json().catch(() => ({}));
      if (Array.isArray(j.scenes)) setScenes(j.scenes as Scene[]);
      if (id === sceneId) {
        setSceneName(clean);
        await persist(config, { name: clean });
      }
    } catch {
      setNotice({ tone: "err", text: "Не удалось переименовать сцену" });
    }
  };

  const removeScene = async (id: string) => {
    setBusy(`del-scene:${id}`);
    try {
      const res = await fetch(`/api/overlay-scenes?id=${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      if (Array.isArray(j.scenes)) setScenes(j.scenes as Scene[]);
      if (id === sceneId) {
        const active = j.active as { id: string | null; name: string; config: unknown } | undefined;
        const next = normalizeOverlayConfig(active?.config);
        replaceConfig(next);
        setSceneId(active?.id ?? null);
        setSceneName(active?.name || "Основная сцена");
        savedSnapshot.current = JSON.stringify(next);
      }
      setNotice({ tone: "ok", text: "Сцена удалена" });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось удалить сцену" });
    } finally {
      setBusy(null);
    }
  };

  /** Новая сцена: копия текущих настроек, сразу активная. */
  const createScene = async () => {
    if (!authed) return;
    setBusy("scene-new");
    try {
      const nextName = `Сцена ${scenes.length + 1}`;
      const res = await fetch("/api/overlay-scenes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nextName, config }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      if (Array.isArray(j.scenes)) setScenes(j.scenes as Scene[]);
      const created = j.scene as Scene | undefined;
      if (created) {
        setSceneId(created.id);
        setSceneName(created.name);
        savedSnapshot.current = JSON.stringify(config);
        setNotice({ tone: "ok", text: `Создана сцена «${created.name}» — она уже в эфире` });
      }
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось создать сцену" });
    } finally {
      setBusy(null);
    }
  };

  const set = <K extends keyof OverlayConfig>(key: K, value: OverlayConfig[K]) => setConfig((c) => ({ ...c, [key]: value }));

  const patchBlock = (id: OverlayBlockId, patch: Partial<OverlayBlockStyle>) =>
    setConfig((c) => ({
      ...c,
      blocks: {
        ...c.blocks,
        // выбираешь угол — блок возвращается к якорю, свободные x/y сбрасываются
        [id]: { ...c.blocks[id], ...patch, ...(patch.pos && patch.x === undefined ? { x: null, y: null } : {}) },
      },
    }));

  const toggleMetric = (id: StatMetricId) => {
    setConfig((c) => {
      const has = c.statsMetrics.includes(id);
      const next = has ? c.statsMetrics.filter((m) => m !== id) : [...c.statsMetrics, id];
      return { ...c, statsMetrics: next.length ? next : c.statsMetrics };
    });
  };

  const save = async () => {
    setBusy("save");
    setNotice(null);
    try {
      const res = await fetch("/api/overlay-presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, config }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      setPresets(j.presets as Preset[]);
      setNotice({ tone: "ok", text: "Пресет сохранён. В OBS можно вставить ссылку с ?preset=…" });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось сохранить" });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(`del:${id}`);
    try {
      const res = await fetch(`/api/overlay-presets?id=${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(j.presets)) setPresets(j.presets as Preset[]);
    } finally {
      setBusy(null);
    }
  };

  const applyPreset = (p: Preset) => {
    setConfig(normalizeOverlayConfig(p.config));
    setName(p.name);
    setNotice({ tone: "ok", text: `Загружен пресет «${p.name}»` });
  };

  const copy = async (value: string = overlayUrl) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice({ tone: "err", text: "Браузер не дал доступ к буферу — скопируйте ссылку вручную." });
    }
  };


  /** Готовая сцена: сразу применяем к текущей сцене — автосохранение доведёт до базы. */
  // Горячие клавиши редактора: отмена/повтор, снять выделение, скрыть блок, замок.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        Boolean(target) &&
        (target!.tagName === "INPUT" ||
          target!.tagName === "TEXTAREA" ||
          target!.tagName === "SELECT" ||
          target!.isContentEditable);
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === "z") {
        if (typing) return;
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "y") {
        if (typing) return;
        event.preventDefault();
        redo();
        return;
      }
      if (typing || mod) return;
      if (event.key === "Escape") {
        setSelected(null);
        return;
      }
      if (!selected) return;
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        setConfig((current) => withBlockEnabled(current, selected, false));
        return;
      }
      if (key === "l") {
        setConfig((current) => withBlockLocked(current, selected, !current.blocks[selected].locked));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, undo, redo, setConfig]);

  const applyScenePreset = (preset: (typeof OVERLAY_SCENE_PRESETS)[number]) => {
    setConfig(scenePresetConfig(preset.id));
    setSelected(null);
    setNotice({
      tone: "ok",
      text: `Готовая сцена «${preset.name}» применена — блоки можно двигать дальше мышью`,
    });
  };

  const howToCard = (
          <div className="grib-card p-4">
            <h2 className="font-display text-[1rem] font-black text-tea-950">Как вставить в OBS</h2>
            <ol className="mt-2 flex flex-col gap-1.5 text-[0.78rem] font-semibold text-tea-900/70">
              <li>1. В OBS: «Источники» → «+» → «Браузер».</li>
              <li>2. Ссылка — постоянная: <span className="font-mono">{overlayUrl}</span>. Вставляется один раз.</li>
              <li>3. Размер источника — по формату сцены: {size.width}×{size.height} (16:9 — 1920×1080, портрет — 1080×1920).</li>
              <li>4. Галочка «Прозрачный фон» (если фон сцены прозрачный) и «Управление звуком через OBS» — для звука.</li>
              <li>5. Дальше меняете блоки в редакторе — OBS подхватывает сам, ссылку трогать не нужно.</li>
            </ol>
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-cream-50/70 px-2.5 py-1.5 ring-1 ring-tea-700/10">
              <span className="text-[0.7rem] font-bold text-tea-900/55">Разовая ссылка с текущими настройками в адресе:</span>
              <code className="min-w-0 flex-1 truncate font-mono text-[0.64rem] text-tea-800/60">{queryUrl}</code>
              <button
                type="button"
                onClick={() => void copy(queryUrl)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.66rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                <Copy size={11} /> Копировать
              </button>
            </div>
            <p className="mt-2 text-[0.72rem] font-semibold leading-relaxed text-tea-900/50">
              Блоки расставлены независимо: «{BLOCK_META.jar.label}» — {blockTheme(config, "jar").pos.toUpperCase()}, «
              {BLOCK_META.goal.label}» — {blockTheme(config, "goal").pos.toUpperCase()}. Каждый можно переставить в свой угол
              и дать ему свой шрифт.
            </p>
          </div>
  );

  const openInWindow = () => {
    const url = "/scene-editor";
    const win = window.open(url, "grib-scene-editor", "popup=yes,width=1680,height=1020");
    if (!win) window.location.href = url; // всплывашку заблокировали — открываем здесь же
  };

  return (
    <div className={windowMode ? "flex h-dvh flex-col overflow-hidden bg-[#1b1108]" : undefined}>
      {windowMode && (
        <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#241206] px-3 py-2 text-cream-50">
          <Layers size={16} className="text-[#a9e06b]" />
          <p className="text-[0.8rem] font-black uppercase tracking-wider">Редактор сцены</p>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[0.66rem] font-bold">{size.width}×{size.height}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[0.62rem] font-black uppercase tracking-wider",
              saveState === "error" ? "bg-berry/25 text-[#ffd0d0]" : "bg-white/10 text-cream-50/80",
            )}
          >
            {saveState === "saving" ? "Сохраняю…" : saveState === "error" ? "Не сохранено" : saveState === "saved" ? "Сохранено" : "Автосохранение"}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              title="Отменить (Ctrl+Z)"
              aria-label="Отменить"
              className="rounded-lg bg-white/10 px-2 py-1.5 text-cream-50 transition hover:bg-white/20 disabled:opacity-35"
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              title="Повторить (Ctrl+Shift+Z)"
              aria-label="Повторить"
              className="rounded-lg bg-white/10 px-2 py-1.5 text-cream-50 transition hover:bg-white/20 disabled:opacity-35"
            >
              <Redo2 size={13} />
            </button>
            <button
              type="button"
              onClick={() => void copy(overlayUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[0.7rem] font-extrabold transition hover:bg-white/20"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} Ссылка для OBS
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[0.7rem] font-extrabold transition hover:bg-white/20"
            >
              Как вставить
            </button>
            <a
              href="/overlay-studio"
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[0.7rem] font-extrabold transition hover:bg-white/20"
            >
              В студию
            </a>
            <button
              type="button"
              onClick={() => {
                window.close();
                // если окно открыли не мы — window.close() молча не сработает
                window.setTimeout(() => {
                  if (!window.closed) window.location.href = "/overlay-studio";
                }, 250);
              }}
              className="rounded-lg bg-[#a9e06b] px-2.5 py-1.5 text-[0.7rem] font-extrabold text-[#1d2a10] transition hover:brightness-105"
            >
              Закрыть
            </button>
          </div>
        </header>
      )}
      <div
        className={cn(
          windowMode
            ? "grid min-h-0 flex-1 grid-rows-[minmax(0,44%)_minmax(0,56%)] lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] lg:grid-rows-1"
            : "grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.98fr)]",
        )}
      >
      {/* ---------------------------- РЕДАКТОР ---------------------------- */}
      <div
        className={cn(
          "flex flex-col gap-4",
          windowMode && "min-h-0 overflow-y-auto border-r border-white/10 bg-cream-50 p-3",
        )}
      >
        <section className="grib-card p-4">
          <div className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-pressed={tab === t.id}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[0.74rem] font-extrabold transition",
                  tab === t.id ? "bg-tea-700 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
                )}
              >
                <span aria-hidden className="mr-1">{t.emoji}</span>
                {t.label}
              </button>
            ))}
          </div>
        </section>

        {/* ------------------------------ СЦЕНЫ ------------------------------ */}
        {tab === "scenes" && (
          <section className="grib-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
              <Layers size={17} className="text-tea-600" /> Сцены и формат
            </h2>
            <p className="mt-1 text-[0.76rem] font-semibold leading-relaxed text-tea-900/55">
              В OBS вставляется одна постоянная ссылка <span className="font-mono">/overlay</span>. Дальше всё меняется
              здесь: блоки, размеры, формат. Ссылку переустанавливать не нужно — OBS подхватывает правки сам.
            </p>

            <h3 className="mt-4 flex items-center gap-1.5 text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
              <LayoutTemplate size={12} /> Готовые сцены · 5
            </h3>
            <p className="mt-1 text-[0.7rem] font-semibold text-tea-900/50">
              Один щелчок — и блоки расставлены, формат переключён. Дальше правьте мышью в холсте.
            </p>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
              {OVERLAY_SCENE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyScenePreset(preset)}
                  title={preset.hint}
                  className="rounded-xl border border-tea-700/15 bg-white/70 px-2.5 py-2 text-left transition hover:border-tea-400 hover:bg-white"
                >
                  <span className="flex items-center gap-1.5 text-[0.76rem] font-extrabold text-tea-950">
                    <span aria-hidden>{preset.emoji}</span>
                    <span className="min-w-0 flex-1 truncate">{preset.name}</span>
                    <span className="shrink-0 rounded-full bg-tea-950/[0.07] px-1.5 py-0.5 text-[0.58rem] font-black text-tea-800/60">
                      {preset.aspect}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[0.64rem] font-semibold leading-snug text-tea-900/50">{preset.hint}</span>
                </button>
              ))}
            </div>

            <h3 className="mt-4 text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Формат сцены</h3>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {OVERLAY_ASPECTS.map((aspect) => (
                <button
                  key={aspect.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, aspect: aspect.id }))}
                  aria-pressed={config.aspect === aspect.id}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    config.aspect === aspect.id
                      ? "border-tea-700 bg-tea-700/10"
                      : "border-tea-700/20 bg-white hover:border-tea-400",
                  )}
                >
                  <span className="block text-[0.8rem] font-black text-tea-950">{aspect.label}</span>
                  <span className="mt-0.5 block text-[0.68rem] font-semibold text-tea-900/55">{aspect.hint}</span>
                </button>
              ))}
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Slider
                label="Привязка к сетке"
                value={Math.round(config.snap * 10)}
                min={0}
                max={50}
                suffix="%"
                onChange={(v) => setConfig((c) => ({ ...c, snap: v / 10 }))}
              />
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((c) => ({
                      ...c,
                      blocks: Object.fromEntries(
                        Object.entries(c.blocks).map(([key, block]) => [key, { ...block, x: null, y: null }]),
                      ) as OverlayConfig["blocks"],
                    }))
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-2.5 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400"
                >
                  <RotateCcw size={13} /> Все блоки по углам
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <h3 className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Сцены</h3>
              <button
                type="button"
                onClick={() => void createScene()}
                disabled={!authed || busy !== null}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-50 transition hover:bg-tea-800 disabled:opacity-50"
              >
                {busy === "scene-new" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Новая сцена
              </button>
              <button
                type="button"
                onClick={() => void persist(config, { name: sceneName })}
                disabled={!authed || saveState === "saving"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-3 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-50"
              >
                {saveState === "saving" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Сохранить
              </button>
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                title="Отменить (Ctrl+Z)"
                className="inline-flex items-center gap-1 rounded-xl border border-tea-700/20 bg-white px-2 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-40"
              >
                <Undo2 size={12} /> Отменить
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                title="Повторить (Ctrl+Shift+Z)"
                className="inline-flex items-center gap-1 rounded-xl border border-tea-700/20 bg-white px-2 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400 disabled:opacity-40"
              >
                <Redo2 size={12} /> Повторить
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                value={sceneName}
                onChange={(e) => setSceneName(e.target.value.slice(0, 60))}
                onBlur={() => sceneId && sceneName.trim() && void renameScene(sceneId, sceneName)}
                className="field-input min-w-[10rem] flex-1"
                aria-label="Название текущей сцены"
              />
              <span className="text-[0.68rem] font-semibold text-tea-900/45">имя текущей сцены</span>
            </div>

            {scenes.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1.5">
                {scenes.map((scene) => (
                  <li
                    key={scene.id}
                    className={cn(
                      "flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-1.5 ring-1 transition",
                      scene.id === sceneId ? "bg-leaf/10 ring-leaf/30" : "bg-cream-50/80 ring-tea-700/10",
                    )}
                  >
                    {renameId === scene.id ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value.slice(0, 60))}
                        onBlur={() => {
                          void renameScene(scene.id, renameDraft);
                          setRenameId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            void renameScene(scene.id, renameDraft);
                            setRenameId(null);
                          }
                          if (e.key === "Escape") setRenameId(null);
                        }}
                        className="field-input min-w-[8rem] flex-1"
                        aria-label="Новое имя сцены"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => void activateSceneRemote(scene.id)}
                        disabled={busy !== null}
                        className="min-w-0 flex-1 truncate text-left text-[0.78rem] font-extrabold text-tea-950 hover:text-tea-600 disabled:opacity-60"
                        title="Сделать активной — эта сцена сразу пойдёт в эфир"
                      >
                        {scene.id === sceneId && <Check size={12} className="mr-1 inline align-middle text-leaf" />}
                        {scene.name}
                      </button>
                    )}
                    <span className="shrink-0 rounded-full bg-tea-950/[0.06] px-1.5 py-0.5 text-[0.62rem] font-bold text-tea-800/60">
                      {scene.aspect}
                    </span>
                    {scene.active && (
                      <span className="shrink-0 rounded-full bg-leaf/20 px-1.5 py-0.5 text-[0.62rem] font-black uppercase tracking-wide text-[#3f6b28]">
                        в эфире
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenameId(scene.id);
                        setRenameDraft(scene.name);
                      }}
                      className="shrink-0 rounded-lg p-1 text-tea-800/60 transition hover:bg-tea-950/10 hover:text-tea-800"
                      aria-label={`Переименовать сцену ${scene.name}`}
                    >
                      <Type size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeScene(scene.id)}
                      disabled={busy !== null || scenes.length <= 1}
                      className="shrink-0 rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry disabled:opacity-40"
                      aria-label={`Удалить сцену ${scene.name}`}
                    >
                      {busy === `del-scene:${scene.id}` ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!authed && (
              <p className="mt-2 text-[0.72rem] font-bold text-[#8a6208]">Войдите, чтобы сохранять сцены — сейчас правки живут только в браузере.</p>
            )}
          </section>
        )}

        {/* ------------------------- ПАНЕЛЬ БЛОКА ------------------------- */}
        {selected && (["jar", "info", "stats", "goal", "alerts", "feed"] as OverlayBlockId[]).includes(selected) && (
          <section className="grib-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[0.78rem] font-black text-tea-950">
                <span aria-hidden className="mr-1">{BLOCK_META[selected].emoji}</span>
                {BLOCK_META[selected].label}
              </p>
              <span className="rounded-full bg-tea-950/[0.06] px-2 py-0.5 text-[0.64rem] font-bold text-tea-800/60">
                {blockPlacement(config, selected).free
                  ? `x ${blockPlacement(config, selected).x.toFixed(1)}% · y ${blockPlacement(config, selected).y.toFixed(1)}%`
                  : `угол ${blockTheme(config, selected).pos.toUpperCase()}`}
              </span>
              <span className="rounded-full bg-tea-950/[0.06] px-2 py-0.5 text-[0.64rem] font-bold text-tea-800/60">
                слой {config.blocks[selected].z}
              </span>
              <button
                type="button"
                onClick={() => setConfig((c) => withBlockEnabled(c, selected, !blockEnabled(c, selected)))}
                className="rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.68rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                {blockEnabled(config, selected) ? "Скрыть блок" : "Показать блок"}
              </button>
              <button
                type="button"
                onClick={() => setConfig((c) => withBlockLayer(c, selected, 1))}
                className="rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.68rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                Слой выше
              </button>
              <button
                type="button"
                onClick={() => setConfig((c) => withBlockLayer(c, selected, -1))}
                className="rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.68rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                Слой ниже
              </button>
              <button
                type="button"
                onClick={() => setConfig((c) => withBlockLocked(c, selected, !c.blocks[selected].locked))}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[0.68rem] font-extrabold transition",
                  config.blocks[selected].locked
                    ? "border-berry/40 bg-berry/10 text-berry"
                    : "border-tea-700/20 bg-white text-tea-800 hover:border-tea-400",
                )}
              >
                {config.blocks[selected].locked ? "Замок включён" : "Замок"}
              </button>
              <button
                type="button"
                onClick={() => setConfig((c) => withBlockAnchor(c, selected, c.blocks[selected].pos))}
                className="rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.68rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                Вернуть в угол
              </button>
            </div>
          </section>
        )}

        {/* ------------------------------ БАНКА ------------------------------ */}
        {tab === "jar" && (
          <section className="grib-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
              <MonitorPlay size={17} className="text-tea-600" /> {BLOCK_META.jar.label}
            </h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">{BLOCK_META.jar.hint}</p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Показывать банку" value={config.jar} onChange={(v) => set("jar", v)} />
              <Toggle label="Реакции на события" value={config.floaters} hint="Цифры «+5 НАСТР» над банкой" onChange={(v) => set("floaters", v)} />
              <Toggle label="Пузырь с репликой" value={config.speech} hint="Гриб говорит — текстом" onChange={(v) => set("speech", v)} />
            </div>
            {config.speech && (
              <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <Slider label="Новая реплика каждые" value={config.speechSeconds} min={5} max={180} suffix=" c" onChange={(v) => set("speechSeconds", v)} />
                <button
                  type="button"
                  onClick={() => {
                    // облачко видно сразу — не нужно ждать 2,5 секунды и зрителя
                    setConfig((c) => ({ ...c, demo: c.demo === "speech" ? "" : "speech", speech: true, jar: true }));
                    setPreviewKey((k) => k + 1);
                  }}
                  className="rounded-xl border border-tea-700/20 bg-white px-3 py-2 text-[0.76rem] font-extrabold text-tea-800 transition hover:border-tea-400"
                >
                  {config.demo === "speech" ? "Убрать демо-реплику" : "Показать реплику в облачке"}
                </button>
              </div>
            )}
            <BlockControls config={config} id="jar" onChange={(patch) => patchBlock("jar", patch)} />
          </section>
        )}

        {/* ------------------------------ ИНФО ------------------------------ */}
        {tab === "info" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">{BLOCK_META.info.label}</h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">{BLOCK_META.info.hint}</p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Имя гриба" value={config.name} onChange={(v) => set("name", v)} />
              <Toggle label="Стадия и чай" value={config.badge} onChange={(v) => set("badge", v)} />
              <Toggle label="Возраст" value={config.age} onChange={(v) => set("age", v)} />
              <Toggle label="Настроение" value={config.mood} onChange={(v) => set("mood", v)} />
              <Toggle label="Болезни" value={config.ailments} onChange={(v) => set("ailments", v)} />
              <Toggle label="Объём банки (3 л)" value={config.jarGauge} hint="Полоска и подпись «2.4 л / 3 л»" onChange={(v) => set("jarGauge", v)} />
            </div>
            <BlockControls config={config} id="info" onChange={(patch) => patchBlock("info", patch)} />
          </section>
        )}

        {/* ------------------------------ ШКАЛЫ ------------------------------ */}
        {tab === "stats" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">{BLOCK_META.stats.label}</h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">{BLOCK_META.stats.hint}</p>
            <div className="mt-3">
              <Toggle label="Показывать шкалы" value={config.stats} onChange={(v) => set("stats", v)} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STAT_METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMetric(m.id)}
                  aria-pressed={config.statsMetrics.includes(m.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[0.7rem] font-extrabold transition",
                    config.statsMetrics.includes(m.id) ? "bg-tea-700 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/60 hover:bg-tea-950/10",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <BlockControls config={config} id="stats" onChange={(patch) => patchBlock("stats", patch)} />
          </section>
        )}

        {/* --------------------------- СБОР СРЕДСТВ --------------------------- */}
        {tab === "goal" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">{BLOCK_META.goal.label}</h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">
              {BLOCK_META.goal.hint}. Сама цель (название, сумма, награда) настраивается на странице «Цели эфира».
            </p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Показывать сбор" value={config.goals} onChange={(v) => set("goals", v)} />
              <Toggle label="Процент выполнения" value={config.goalShowPercent} onChange={(v) => set("goalShowPercent", v)} />
              <Toggle label="Текст награды" value={config.goalShowReward} hint="Подпись «что будет, когда соберём»" onChange={(v) => set("goalShowReward", v)} />
            </div>
            <div className="mt-3">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Вид</span>
              <div className="mt-1 flex gap-1.5">
                {[
                  { id: "bar" as const, label: "Полоса" },
                  { id: "ring" as const, label: "Кольцо" },
                ].map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => set("goalStyle", g.id)}
                    aria-pressed={config.goalStyle === g.id}
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-[0.76rem] font-extrabold transition",
                      config.goalStyle === g.id ? "border-tea-600 bg-tea-600 text-cream-50" : "border-tea-700/20 bg-white/70 text-tea-800/70 hover:border-tea-400",
                    )}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
            <BlockControls config={config} id="goal" onChange={(patch) => patchBlock("goal", patch)} />
          </section>
        )}

        {/* ----------------------------- ДОНАТЫ ----------------------------- */}
        {tab === "alerts" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">{BLOCK_META.alerts.label}</h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">
              {BLOCK_META.alerts.hint}. Звук можно задать отдельно: он заменит сигналы донатов только во всплывашке.
            </p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Показывать всплывашку" value={config.alerts} onChange={(v) => set("alerts", v)} />
              <button
                type="button"
                onClick={() => {
                  set("demo", config.demo === "alert" ? "" : "alert");
                  setPreviewKey((k) => k + 1);
                }}
                className="rounded-xl border border-tea-700/20 bg-white px-3 py-2 text-[0.78rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                {config.demo === "alert" ? "Убрать демо-донат" : "Показать демо-донат в превью"}
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Свой заголовок</span>
                <input
                  value={config.alertKicker}
                  onChange={(e) => set("alertKicker", e.target.value.slice(0, 48))}
                  placeholder="напр. «Донат в банку»"
                  className="field-input mt-1"
                />
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Звук всплывашки</span>
                <select value={config.alertCue} onChange={(e) => set("alertCue", e.target.value)} className="field-input mt-1">
                  <option value="auto">Как в настройках звука</option>
                  <option value="off">Без звука</option>
                  {SOUND_CUES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Стиль карточки</span>
                <select value={config.alertStyle} onChange={(e) => set("alertStyle", e.target.value as OverlayConfig["alertStyle"])} className="field-input mt-1">
                  <option value="auto">По сумме доната</option>
                  <option value="gradient">Градиент</option>
                  <option value="flat">Плоская с рамкой</option>
                  <option value="neon">Неон</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Появление</span>
                <select value={config.alertAnim} onChange={(e) => set("alertAnim", e.target.value as OverlayConfig["alertAnim"])} className="field-input mt-1">
                  <option value="drop">Сверху</option>
                  <option value="pop">Вспышка</option>
                  <option value="slide">Сбоку</option>
                </select>
              </label>
            </div>
            <div className="mt-3">
              <Slider label="Держать на экране" value={config.alertSeconds} min={2} max={30} suffix=" c" onChange={(v) => set("alertSeconds", v)} />
            </div>
            <BlockControls config={config} id="alerts" onChange={(patch) => patchBlock("alerts", patch)} />
          </section>
        )}

        {/* ------------------------------ ЛЕНТА ------------------------------ */}
        {tab === "feed" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">{BLOCK_META.feed.label}</h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">{BLOCK_META.feed.hint}</p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Показывать ленту" value={config.chat} onChange={(v) => set("chat", v)} />
              <Toggle label="Компактные строки" value={config.feedCompact} onChange={(v) => set("feedCompact", v)} />
            </div>
            <div className="mt-3">
              <Slider label="Строк в ленте" value={config.chatLines} min={1} max={20} onChange={(v) => set("chatLines", v)} />
            </div>
            <BlockControls config={config} id="feed" onChange={(patch) => patchBlock("feed", patch)} />
          </section>
        )}

        {/* ------------------------------ СЦЕНА ------------------------------ */}
        {tab === "style" && (
          <section className="grib-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
              <Wand2 size={17} className="text-tea-600" /> Сцена и общий стиль
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Фон</span>
                <select value={config.background} onChange={(e) => set("background", e.target.value as OverlayBackground)} className="field-input mt-1">
                  <option value="transparent">Прозрачный</option>
                  <option value="dark">Тёмный</option>
                  <option value="cream">Светлый</option>
                </select>
              </label>
              <ColorOrGlobal label="Акцент (общий)" value={config.accent} fallback={config.accent} onChange={(v) => set("accent", v ?? DEFAULT_OVERLAY.accent)} />
              <ColorOrGlobal label="Текст (общий)" value={config.textColor} fallback={config.textColor} onChange={(v) => set("textColor", v ?? DEFAULT_OVERLAY.textColor)} />
              <Slider label="Прозрачность панелей" value={config.panel} min={0} max={100} suffix="%" onChange={(v) => set("panel", v)} />
              <Slider label="Радиус панелей" value={config.radius} min={0} max={48} suffix=" px" onChange={(v) => set("radius", v)} />
              <Slider label="Общий масштаб" value={config.scale} min={40} max={260} suffix="%" onChange={(v) => set("scale", v)} />
              <Toggle label="Тень панелей" value={config.shadow} onChange={(v) => set("shadow", v)} />
            </div>

            <div className="mt-4 border-t border-tea-700/10 pt-4">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Стиль графики в сцене</p>
              <p className="mt-1 text-[0.7rem] font-semibold leading-relaxed text-tea-900/55">
                «Как у гриба» берёт оформление из студии SCOBY. Другое — сцена в OBS рисует гриба иначе, не меняя питомца.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {[{ id: "auto", label: "Как у гриба", icon: "↺" }, ...Object.entries(ART_STYLES).map(([id, art]) => ({ id, label: art.label, icon: art.icon }))].map((opt) => {
                  const active = config.art === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => set("art", opt.id)}
                      aria-pressed={active}
                      className={
                        active
                          ? "flex items-center gap-1.5 rounded-xl border border-tea-500/60 bg-tea-500/10 px-2 py-1.5 text-[0.72rem] font-extrabold text-tea-900 ring-2 ring-tea-500/20"
                          : "flex items-center gap-1.5 rounded-xl border border-tea-700/12 bg-cream-50/70 px-2 py-1.5 text-[0.72rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                      }
                    >
                      <span aria-hidden>{opt.icon}</span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {config.art === "neon" && (
                <div className="mt-2">
                  <p className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/50">Цвет неона</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {[{ id: "auto", label: "Как у гриба" }, ...Object.entries(NEON_ACCENTS).map(([id, a]) => ({ id, label: a.label, tube: a.tube, sign: a.sign }))].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => set("neonAccent", opt.id)}
                        aria-pressed={config.neonAccent === opt.id}
                        className={
                          config.neonAccent === opt.id
                            ? "inline-flex items-center gap-1.5 rounded-full border border-tea-500/60 bg-tea-500/10 px-2 py-1 text-[0.7rem] font-extrabold text-tea-900"
                            : "inline-flex items-center gap-1.5 rounded-full border border-tea-700/12 bg-cream-50 px-2 py-1 text-[0.7rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                        }
                      >
                        {"tube" in opt && opt.tube && <span className="h-3 w-3 rounded-full" style={{ background: `linear-gradient(135deg, ${opt.tube}, ${opt.sign})` }} />}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {config.art === "pixel" && (
                <div className="mt-2">
                  <p className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/50">Палитра</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {[{ id: "auto", label: "Как у гриба" }, ...Object.entries(PIXEL_PALETTES).map(([id, p]) => ({ id, label: p.label, ink: p.ink, tea: p.tea, glass: p.glass }))].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => set("pixelPalette", opt.id)}
                        aria-pressed={config.pixelPalette === opt.id}
                        className={
                          config.pixelPalette === opt.id
                            ? "inline-flex items-center gap-1.5 rounded-full border border-tea-500/60 bg-tea-500/10 px-2 py-1 text-[0.7rem] font-extrabold text-tea-900"
                            : "inline-flex items-center gap-1.5 rounded-full border border-tea-700/12 bg-cream-50 px-2 py-1 text-[0.7rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                        }
                      >
                        {"ink" in opt && opt.ink && (
                          <span className="flex gap-0.5">
                            {[opt.ink, opt.tea, opt.glass].map((c) => (
                              <span key={c} className="h-3 w-1 rounded-[1px]" style={{ background: c }} />
                            ))}
                          </span>
                        )}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-tea-700/10 pt-4">
              <p className="flex items-center gap-1.5 text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                <LayoutTemplate size={13} /> Готовые раскладки
              </p>
              <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
                {QUICK_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setConfig(l.patch)}
                    title={l.hint}
                    className="rounded-xl border border-tea-700/15 bg-white/70 px-2.5 py-2 text-left text-[0.76rem] font-extrabold text-tea-900 transition hover:border-tea-400"
                  >
                    {l.label}
                    <span className="mt-0.5 block text-[0.66rem] font-semibold leading-snug text-tea-900/50">{l.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* --------------------------- ЗВУК И ГОЛОС --------------------------- */}
        {tab === "sound" && (
          <section className="grib-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-tea-950">
              <Volume2 size={17} className="text-tea-600" /> Звук и голос в OBS
            </h2>
            <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">
              В OBS звук и голос включаются отдельно от пульта. Сигналы и раскладка берутся из студии звука, если здесь
              не переопределены.
            </p>
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              <Toggle label="Звук событий" value={config.sound} hint="Нужна галочка «Управление звуком через OBS» в свойствах источника" onChange={(v) => set("sound", v)} />
              <Toggle label="Голос гриба" value={config.voice} hint="Синтез речи браузером — тот же, что в пульте" onChange={(v) => set("voice", v)} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Slider label="Громкость звука (0 — из настроек)" value={config.soundVolume} min={0} max={100} suffix="%" onChange={(v) => set("soundVolume", v)} />
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Тембр</span>
                <select value={config.soundPack} onChange={(e) => set("soundPack", e.target.value)} className="field-input mt-1">
                  <option value="auto">Как в настройках</option>
                  {Object.entries(SOUND_PACKS).map(([id, pack]) => (
                    <option key={id} value={id}>
                      {pack.label}
                    </option>
                  ))}
                </select>
              </label>
              <Slider
                label="Зал, реверб (-1 — из настроек)"
                value={config.soundReverb}
                min={-1}
                max={100}
                suffix="%"
                onChange={(v) => set("soundReverb", v)}
              />
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Стерео</span>
                <select
                  value={config.soundStereo}
                  onChange={(e) => set("soundStereo", e.target.value as typeof config.soundStereo)}
                  className="field-input mt-1"
                >
                  <option value="auto">Как в настройках</option>
                  <option value="on">Стерео</option>
                  <option value="off">Моно</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Под голос</span>
                <select
                  value={config.soundDuck}
                  onChange={(e) => set("soundDuck", e.target.value as typeof config.soundDuck)}
                  className="field-input mt-1"
                >
                  <option value="auto">Как в настройках</option>
                  <option value="on">Приглушать сигналы</option>
                  <option value="off">Не приглушать</option>
                </select>
              </label>
              <Slider label="Громкость голоса (0 — из настроек)" value={config.voiceVolume} min={0} max={100} suffix="%" onChange={(v) => set("voiceVolume", v)} />
              <Slider label="Темп голоса" value={Math.round(config.voiceRate * 100)} min={60} max={160} suffix="%" onChange={(v) => set("voiceRate", v / 100)} />
              <Slider label="Высота голоса" value={Math.round(config.voicePitch * 100)} min={40} max={180} suffix="%" onChange={(v) => set("voicePitch", v / 100)} />
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Голос</span>
                <select value={config.voiceName} onChange={(e) => set("voiceName", e.target.value)} className="field-input mt-1">
                  <option value="">Как в настройках</option>
                  {parsedVoice.engine === "piper" && parsedVoice.id && !customVoices.some((v) => v.id === parsedVoice.id) && (
                    <option value={config.voiceName}>Голос не найден на диске</option>
                  )}
                  {customVoices.length > 0 && (
                    <optgroup label="Мои голоса (Piper)">
                      {customVoices.map((v) => (
                        <option key={v.id} value={piperVoiceString(v.id)}>
                          {v.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Системный голос по имени</span>
                <input
                  value={config.voiceName.startsWith("piper:") ? "" : config.voiceName}
                  onChange={(e) => set("voiceName", e.target.value)}
                  placeholder="пусто — из настроек"
                  className="field-input mt-1"
                />
              </label>
            </div>
            <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-tea-950/[0.04] px-3 py-2 text-[0.72rem] font-semibold leading-relaxed text-tea-900/60">
              <Type size={13} className="mt-0.5 shrink-0" />
              Нейросетевые голоса ставятся в «Настройки → Голос и реплики»: каталог Piper или файл
              `.onnx` + `.onnx.json`. Системное имя нужно, только если хочется голос ОС.
            </p>
          </section>
        )}

        {/* ------------------------------ ПРЕСЕТЫ ------------------------------ */}
        {tab === "presets" && (
          <section className="grib-card p-5">
            <h2 className="font-display text-lg font-black text-tea-950">Пресеты</h2>
            <p className="mt-1 text-[0.74rem] font-semibold text-tea-900/55">
              Сцены для эфира живут во вкладке «Сцены» и открываются постоянной ссылкой <span className="font-mono">/overlay</span>.
              Пресет же — это снимок настроек в адресе (<span className="font-mono">/overlay?preset=…</span>): удобно для
              разовых рубрик и для отладки.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="field-input min-w-[10rem] flex-1" aria-label="Название пресета" />
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy !== null || !authed}
                className="inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800 disabled:opacity-50"
              >
                {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Сохранить
              </button>
            </div>
            {!authed && <p className="mt-2 text-[0.72rem] font-bold text-[#8a6208]">Войдите, чтобы сохранять пресеты.</p>}
            {presets.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {presets.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10">
                    <button type="button" onClick={() => applyPreset(p)} className="min-w-0 flex-1 truncate text-left text-[0.78rem] font-extrabold text-tea-950 hover:text-tea-600">
                      {p.name}
                    </button>
                    <span className="shrink-0 text-[0.66rem] font-semibold text-tea-900/40">{new Date(p.updatedAt).toLocaleDateString("ru-RU")}</span>
                    <button
                      type="button"
                      onClick={() => void copy(`${typeof window !== "undefined" ? window.location.origin : ""}/overlay?preset=${p.id}`)}
                      className="shrink-0 rounded-lg p-1 text-tea-800/60 transition hover:bg-tea-950/10 hover:text-tea-800"
                      aria-label={`Скопировать ссылку пресета ${p.name}`}
                      title="Скопировать ссылку пресета"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(p.id)}
                      disabled={busy !== null}
                      className="shrink-0 rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry disabled:opacity-50"
                      aria-label={`Удалить пресет ${p.name}`}
                    >
                      {busy === `del:${p.id}` ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => {
                setConfig(normalizeOverlayConfig(DEFAULT_OVERLAY));
                setNotice({ tone: "ok", text: "Настройки сброшены к стандартным." });
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-2.5 py-1.5 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              <RotateCcw size={13} /> Сбросить всё
            </button>
          </section>
        )}
      </div>

      {/* --------------------------- ПРЕДПРОСМОТР --------------------------- */}
      <div className={cn("relative flex flex-col gap-3", windowMode && "min-h-0 gap-2 overflow-hidden p-3")}>
        {notice && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-[0.78rem] font-bold",
              notice.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
            )}
          >
            {notice.text}
          </div>
        )}

        <div className={cn("grib-card overflow-hidden xl:sticky xl:top-24", windowMode && "flex min-h-0 flex-1 flex-col")}>
          <div className="flex flex-wrap items-center gap-2 border-b border-tea-700/10 bg-cream-100/70 px-4 py-2.5">
            <Layers size={15} className="text-tea-600" />
            <p className="text-[0.72rem] font-black uppercase tracking-wider text-tea-800/60">Сцена — как в эфире</p>
            {!windowMode && (
              <button
                type="button"
                onClick={openInWindow}
                className="rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.66rem] font-extrabold text-tea-800 transition hover:border-tea-400"
                title="Открыть редактор в отдельном полноформатном окне"
              >
                <MoveDiagonal2 size={11} className="mr-1 inline align-middle" /> В отдельном окне
              </button>
            )}
            <span
              className={cn(
                "ml-auto rounded-full px-2 py-0.5 text-[0.64rem] font-black uppercase tracking-wider",
                saveState === "error"
                  ? "bg-berry/15 text-berry"
                  : saveState === "saving"
                    ? "bg-tea-950/10 text-tea-800/70"
                    : "bg-leaf/15 text-[#3f6b28]",
              )}
              title="Правки сохраняются в базу автоматически"
            >
              {saveState === "saving" ? "Сохраняю…" : saveState === "error" ? "Не сохранено" : saveState === "saved" ? "Сохранено" : "Автосохранение"}
            </span>
          </div>
          <div className={cn("bg-[radial-gradient(circle_at_30%_20%,#2a1a0c,#100803)] p-3", windowMode && "flex min-h-0 flex-1 flex-col")}>
            <OverlayCanvas
              key={`canvas-${previewKey}`}
              config={config}
              onChange={(updater) => setConfig((current) => updater(current))}
              selected={selected}
              onSelect={(id) => {
                setSelected(id);
                setTab(id);
              }}
              onAspect={(aspect) => setConfig((current) => ({ ...current, aspect }))}
              fill={windowMode}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-tea-700/10 bg-cream-100/50 px-3 py-2">
            <code className="min-w-0 flex-1 break-all font-mono text-[0.66rem] text-tea-800/70">{overlayUrl}</code>
            <button
              type="button"
              onClick={() => void copy(overlayUrl)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-tea-700/20 bg-white px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              {copied ? <Check size={13} className="text-leaf" /> : <Copy size={13} />}
              {copied ? "Скопировано" : "Ссылка для OBS"}
            </button>
          </div>
        </div>

        {!windowMode && howToCard}
        {windowMode && helpOpen && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-black/55 p-4" onClick={() => setHelpOpen(false)}>
            <div className="max-h-full w-full max-w-lg overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              {howToCard}
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="mt-2 w-full rounded-xl bg-tea-950 px-3 py-2 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
              >
                Понятно
              </button>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
