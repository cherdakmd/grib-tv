// ===========================================================================
// overlay.ts — конфигурация OBS-виджета (версия 2, редактор 1.16.0).
//
// Виджет собран из независимых блоков: банка, инфо-полоски, шкалы, сбор
// средств, донат-всплывашки и лента событий. У каждого блока свой угол, размер,
// шрифт, акцент, прозрачность панелей и радиус — поэтому оверлей можно
// расставить под любую сцену, а не только «банка + подписи снизу».
//
// Конфиг живёт в URL (его можно править руками и вставлять в OBS) и
// сохраняется пресетами в базе. Длинные поля в query есть только тогда, когда
// отличаются от дефолта — ссылка остаётся читаемой.
// ===========================================================================

import { ART_STYLES, NEON_ACCENTS, PIXEL_PALETTES } from "./game";
import { SOUND_CUES, SOUND_PACKS } from "./sound";

export type OverlayPos = "tl" | "tc" | "tr" | "bl" | "bc" | "br";

export const OVERLAY_POSITIONS: Array<{ id: OverlayPos; label: string }> = [
  { id: "tl", label: "Слева сверху" },
  { id: "tc", label: "Сверху центр" },
  { id: "tr", label: "Справа сверху" },
  { id: "bl", label: "Слева снизу" },
  { id: "bc", label: "Снизу центр" },
  { id: "br", label: "Справа снизу" },
];

export const STAT_METRICS: Array<{ id: StatMetricId; label: string }> = [
  { id: "health", label: "Здоровье" },
  { id: "growth", label: "Рост" },
  { id: "happiness", label: "Настроение" },
  { id: "fermentation", label: "Брожение" },
  { id: "satiety", label: "Сытость" },
  { id: "cleanliness", label: "Чистота" },
  { id: "energy", label: "Бодрость" },
];

export type StatMetricId = "health" | "growth" | "happiness" | "fermentation" | "satiety" | "cleanliness" | "energy";

export type OverlayBackground = "transparent" | "dark" | "cream";

// ---------------------------------------------------------------------------
// Шрифты и блоки
// ---------------------------------------------------------------------------
export type OverlayFontId = "display" | "body" | "mono";

export const OVERLAY_FONTS: Record<OverlayFontId, { label: string; hint: string; css: string }> = {
  display: { label: "Unbounded", hint: "Плотный заголовочный — имя и цифры", css: "var(--font-unbounded), system-ui, sans-serif" },
  body: { label: "Manrope", hint: "Спокойный текстовый — лента и подписи", css: "var(--font-manrope), system-ui, sans-serif" },
  mono: { label: "Моно", hint: "Для «терминального» эфира", css: "ui-monospace, SFMono-Regular, Menlo, monospace" },
};

export type OverlayBlockId = "jar" | "info" | "stats" | "goal" | "alerts" | "feed";

/**
 * Формат сцены. Оверлей не привязан к пикселям экрана: всё считается в
 * процентах от сцены, поэтому одна и та же сцена одинаково выглядит и в
 * горизонтальном источнике OBS (1920×1080), и в вертикальном (1080×1920).
 */
export type OverlayAspect = "16:9" | "9:16";

export const OVERLAY_ASPECTS: Array<{ id: OverlayAspect; label: string; hint: string; width: number; height: number }> = [
  { id: "16:9", label: "16:9 · 1920×1080", hint: "Обычный эфир: источник OBS 1920×1080", width: 1920, height: 1080 },
  { id: "9:16", label: "9:16 · 1080×1920", hint: "Вертикаль: Shorts, Reels, TikTok — источник 1080×1920", width: 1080, height: 1920 },
];

export function aspectSize(aspect: OverlayAspect): { width: number; height: number } {
  const found = OVERLAY_ASPECTS.find((a) => a.id === aspect) ?? OVERLAY_ASPECTS[0];
  return { width: found.width, height: found.height };
}


/** Что настраивается у каждого блока отдельно. */
export type OverlayBlockStyle = {
  pos: OverlayPos;
  width: number;
  /** Общий масштаб блока, %. */
  scale: number;
  /** Масштаб шрифта, %. */
  fontScale: number;
  font: OverlayFontId;
  /** null — берём общий акцент оверлея. */
  accent: string | null;
  /** null — общий цвет текста. */
  textColor: string | null;
  /** null — общая прозрачность панелей. */
  panel: number | null;
  /** null — общий радиус. */
  radius: number | null;
  /**
   * Свободная позиция: левый верхний угол блока в процентах от сцены.
   * null — блок стоит по старинке, в углу `pos`.
   */
  x: number | null;
  y: number | null;
  /** Порядок наложения: больше — ближе к зрителю. */
  z: number;
  /** Замок от случайного перетаскивания в редакторе. */
  locked: boolean;
};

export type OverlayConfig = {
  // --- сцена --------------------------------------------------------------
  /** Формат источника в OBS: горизонтальный или вертикальный. */
  aspect: OverlayAspect;
  /** Шаг привязки при перетаскивании, % (0 — без привязки). В эфире не влияет. */
  snap: number;
  // --- блоки включены/выключены ------------------------------------------
  jar: boolean;
  name: boolean;
  badge: boolean;
  age: boolean;
  mood: boolean;
  ailments: boolean;
  /** Полоска объёма банки (3 л). */
  jarGauge: boolean;
  stats: boolean;
  statsMetrics: StatMetricId[];
  /** Лента событий (бывший «чат-тикер»). */
  chat: boolean;
  chatLines: number;
  alerts: boolean;
  alertSeconds: number;
  goals: boolean;
  speech: boolean;
  speechSeconds: number;
  floaters: boolean;
  /** Звук в OBS-источнике: сигналы на события гриба. */
  sound: boolean;
  /** Голос гриба в OBS (Web Speech API). */
  voice: boolean;
  // --- блоки: геометрия и стиль ------------------------------------------
  blocks: Record<OverlayBlockId, OverlayBlockStyle>;
  // --- сбор средств -------------------------------------------------------
  /** bar — полоса, ring — круговой индикатор. */
  goalStyle: "bar" | "ring";
  goalShowPercent: boolean;
  goalShowReward: boolean;
  // --- донат-всплывашки ---------------------------------------------------
  /** Свой заголовок вместо «Тёплая поддержка / Царская подача / Мифический донат». */
  alertKicker: string;
  /** auto | gradient | flat | neon */
  alertStyle: "auto" | "gradient" | "flat" | "neon";
  /** auto | <cue id> | off — звук именно для всплывашки. */
  alertCue: string;
  /** drop | pop | slide */
  alertAnim: "drop" | "pop" | "slide";
  // --- лента событий ------------------------------------------------------
  feedCompact: boolean;
  /** Демо-режим редактора: показать тестовую донат-всплывашку ("" — выключено). */
  /** Демо для редактора: пусто • всплывашка доната • реплика в облачке. */
  demo: "" | "alert" | "speech";
  // --- геометрия всей сцены ----------------------------------------------
  scale: number;
  width: number;
  // --- стиль --------------------------------------------------------------
  accent: string;
  textColor: string;
  panel: number;
  radius: number;
  shadow: boolean;
  background: OverlayBackground;
  // --- звук ---------------------------------------------------------------
  /** 0 — брать громкость из настроек приложения. */
  soundVolume: number;
  /** auto | любой тембр из SOUND_PACKS */
  soundPack: string;
  /** -1 — из настроек приложения, иначе 0–100 «зала». */
  soundReverb: number;
  /** auto — из настроек, on — стерео, off — моно. */
  soundStereo: "auto" | "on" | "off";
  /** Приглушать сигналы под голос гриба: auto берёт из настроек. */
  soundDuck: "auto" | "on" | "off";
  // --- голос --------------------------------------------------------------
  /** 0 — из настроек приложения. */
  voiceVolume: number;
  voiceRate: number;
  voicePitch: number;
  /** Имя голоса; пусто — авто (русский). */
  voiceName: string;
  // --- стиль сцены: можно переопределить оформление гриба прямо в OBS ---
  art: string; // auto | real | toon | pixel | neon | watercolor
  pixelPalette: string; // auto | modern | gameboy | nes | c64
  neonAccent: string; // auto | cyan | magenta | lime | gold | blood
};

function block(patch: Partial<OverlayBlockStyle> = {}): OverlayBlockStyle {
  return {
    pos: "br",
    width: 340,
    scale: 100,
    fontScale: 100,
    font: "display",
    accent: null,
    textColor: null,
    panel: null,
    radius: null,
    x: null,
    y: null,
    z: 20,
    locked: false,
    ...patch,
  };
}

export const DEFAULT_BLOCKS: Record<OverlayBlockId, OverlayBlockStyle> = {
  jar: block({ pos: "bc", width: 330, z: 30 }),
  info: block({ pos: "tr", width: 300, z: 40 }),
  stats: block({ pos: "br", width: 280, z: 40 }),
  goal: block({ pos: "tl", width: 420, font: "body", z: 20 }),
  alerts: block({ pos: "tc", width: 620, z: 60 }),
  feed: block({ pos: "bl", width: 380, font: "body", z: 20 }),
};

// ---------------------------------------------------------------------------
// Готовые сцены
//
// Пять раскладок, которые можно применить одним щелчком: не надо вручную
// расставлять шесть блоков, чтобы получить приличный кадр. Позиции — в
// процентах от сцены (x/y — левый верхний угол блока), поэтому раскладка
// одинаково ложится и в 16:9, и в 9:16.
// ---------------------------------------------------------------------------

export type OverlayScenePreset = {
  id: "classic" | "full" | "donation" | "portrait" | "portrait-talk";
  name: string;
  emoji: string;
  hint: string;
  aspect: OverlayAspect;
};

export const OVERLAY_SCENE_PRESETS: OverlayScenePreset[] = [
  {
    id: "classic",
    name: "Классика",
    emoji: "🫙",
    aspect: "16:9",
    hint: "Банка справа внизу, инфо и шкалы справа, цель слева сверху, лента снизу",
  },
  {
    id: "full",
    name: "Полный эфир",
    emoji: "🎛️",
    aspect: "16:9",
    hint: "Всё включено: банка в центре, шкалы, цель, лента и донаты",
  },
  {
    id: "donation",
    name: "Донат-шоу",
    emoji: "💸",
    aspect: "16:9",
    hint: "Крупные всплывашки по центру, цель и лента по краям — под сбор средств",
  },
  {
    id: "portrait",
    name: "Портрет Shorts",
    emoji: "📱",
    aspect: "9:16",
    hint: "Вертикаль 1080×1920: инфо сверху, банка по центру, шкалы и лента снизу",
  },
  {
    id: "portrait-talk",
    name: "Портрет «болтун»",
    emoji: "💬",
    aspect: "9:16",
    hint: "Вертикаль с крупной банкой: облачко с репликой видно даже на телефоне",
  },
];

/** Собрать конфиг готовой сцены. Возвращает полноценный, независимый конфиг. */
export function scenePresetConfig(id: OverlayScenePreset["id"]): OverlayConfig {
  const base = cloneConfig(DEFAULT_OVERLAY);
  const at = (pos: OverlayPos, width: number, x: number, y: number, z = 20, extra: Partial<OverlayBlockStyle> = {}) =>
    block({ pos, width, x, y, z, ...extra });

  switch (id) {
    case "classic":
      return {
        ...base,
        aspect: "16:9",
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        ailments: true,
        stats: true,
        goals: true,
        chat: true,
        alerts: true,
        speech: true,
        chatLines: 5,
        blocks: {
          jar: at("br", 360, 75, 54, 30),
          info: at("tr", 300, 64, 6, 40),
          stats: at("br", 280, 76, 26, 40),
          goal: at("tl", 420, 4, 6, 20, { font: "body" }),
          feed: at("bl", 400, 4, 68, 20, { font: "body" }),
          alerts: at("tc", 620, 30, 5, 60),
        },
      };
    case "full":
      return {
        ...base,
        aspect: "16:9",
        jar: true,
        name: true,
        badge: true,
        age: true,
        mood: true,
        ailments: true,
        jarGauge: true,
        stats: true,
        goals: true,
        chat: true,
        alerts: true,
        speech: true,
        chatLines: 6,
        blocks: {
          jar: at("bc", 420, 39, 55, 30),
          info: at("tc", 340, 36, 12, 40),
          stats: at("bl", 300, 4, 34, 40),
          goal: at("tr", 420, 70, 4, 20, { font: "body" }),
          feed: at("br", 440, 70, 64, 20, { font: "body" }),
          alerts: at("tc", 660, 27, 2, 60),
        },
      };
    case "donation":
      return {
        ...base,
        aspect: "16:9",
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        ailments: false,
        stats: true,
        goals: true,
        chat: true,
        alerts: true,
        speech: true,
        alertSeconds: 9,
        alertAnim: "pop",
        blocks: {
          alerts: at("tc", 900, 17, 20, 70),
          jar: at("bl", 330, 3, 56, 30),
          info: at("tl", 300, 3, 30, 40),
          stats: at("br", 300, 74, 30, 40),
          goal: at("br", 520, 60, 62, 20, { font: "body" }),
          feed: at("tl", 460, 3, 5, 20, { font: "body" }),
        },
      };
    case "portrait":
      return {
        ...base,
        aspect: "9:16",
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        ailments: true,
        stats: true,
        goals: true,
        chat: true,
        alerts: true,
        speech: true,
        chatLines: 4,
        blocks: {
          jar: at("bc", 460, 26, 30, 30),
          info: at("tc", 420, 8, 5, 40),
          goal: at("tl", 460, 8, 17, 20, { font: "body" }),
          alerts: at("tc", 560, 8, 50, 60),
          stats: at("bl", 420, 8, 62, 40),
          feed: at("bl", 460, 8, 77, 20, { font: "body" }),
        },
      };
    case "portrait-talk":
      return {
        ...base,
        aspect: "9:16",
        jar: true,
        name: true,
        badge: true,
        jarGauge: true,
        ailments: false,
        stats: false,
        goals: true,
        chat: true,
        alerts: true,
        speech: true,
        speechSeconds: 14,
        chatLines: 3,
        blocks: {
          jar: at("bc", 560, 16, 32, 30),
          info: at("tc", 460, 8, 6, 40),
          goal: at("tl", 480, 8, 18, 20, { font: "body" }),
          alerts: at("tc", 520, 10, 62, 60),
          feed: at("bl", 480, 6, 82, 20, { font: "body" }),
          stats: at("br", 300, 60, 62, 40),
        },
      };
  }
}

export const BLOCK_META: Record<OverlayBlockId, { label: string; hint: string; emoji: string }> = {
  jar: { label: "Банка с грибом", hint: "Сцена: банка, реакции, цифры эффектов и пузырь с репликой", emoji: "🫙" },
  info: { label: "Инфо-полоски", hint: "Имя, стадия, чай, возраст, настроение, болезни, объём", emoji: "🏷️" },
  stats: { label: "Шкалы", hint: "Выбранные метрики с полосками", emoji: "📊" },
  goal: { label: "Сбор средств", hint: "Цель эфира: полоса или кольцо, свой стиль", emoji: "🎯" },
  alerts: { label: "Донат-всплывашки", hint: "Карточка доната: текст, звук, анимация", emoji: "💸" },
  feed: { label: "Лента событий", hint: "Последние донаты и награды за баллы", emoji: "📜" },
};

export const DEFAULT_OVERLAY: OverlayConfig = {
  aspect: "16:9",
  snap: 0.5,
  jar: true,
  name: true,
  badge: true,
  age: false,
  mood: false,
  ailments: true,
  jarGauge: true,
  stats: false,
  statsMetrics: ["health", "growth", "happiness", "fermentation"],
  chat: false,
  chatLines: 6,
  alerts: true,
  alertSeconds: 7,
  goals: false,
  speech: true,
  speechSeconds: 25,
  floaters: true,
  sound: false,
  voice: false,
  blocks: DEFAULT_BLOCKS,
  goalStyle: "bar",
  goalShowPercent: true,
  goalShowReward: true,
  alertKicker: "",
  alertStyle: "auto",
  alertCue: "auto",
  alertAnim: "drop",
  feedCompact: false,
  demo: "",
  scale: 100,
  width: 330,
  accent: "#a9e06b",
  textColor: "#fdf6e3",
  panel: 55,
  radius: 18,
  shadow: true,
  soundVolume: 0,
  soundPack: "auto",
  soundReverb: -1,
  soundStereo: "auto",
  soundDuck: "auto",
  voiceVolume: 0,
  voiceRate: 1,
  voicePitch: 1.05,
  voiceName: "",
  art: "auto",
  pixelPalette: "auto",
  neonAccent: "auto",
  background: "transparent",
};

const BOOL_KEYS = [
  "jar",
  "name",
  "badge",
  "age",
  "mood",
  "ailments",
  "jarGauge",
  "stats",
  "chat",
  "alerts",
  "goals",
  "speech",
  "floaters",
  "shadow",
  "sound",
  "voice",
  "goalShowPercent",
  "goalShowReward",
  "feedCompact",
] as const;

type BoolKey = (typeof BOOL_KEYS)[number];

const BLOCK_KEYS = ["jar", "info", "stats", "goal", "alerts", "feed"] as const;

/** Суффиксы полей блока в query: короткие, чтобы ссылка не разрасталась. */
const BLOCK_FIELDS: Array<{
  field: keyof OverlayBlockStyle;
  suffix: string;
  kind: "pos" | "int" | "font" | "color";
  min?: number;
  max?: number;
}> = [
  { field: "pos", suffix: "Pos", kind: "pos" },
  { field: "width", suffix: "W", kind: "int", min: 120, max: 900 },
  { field: "scale", suffix: "S", kind: "int", min: 40, max: 240 },
  { field: "fontScale", suffix: "Fs", kind: "int", min: 60, max: 220 },
  { field: "font", suffix: "Font", kind: "font" },
  { field: "accent", suffix: "Accent", kind: "color" },
  { field: "textColor", suffix: "Text", kind: "color" },
  { field: "panel", suffix: "Panel", kind: "int", min: 0, max: 100 },
  { field: "radius", suffix: "Radius", kind: "int", min: 0, max: 64 },
];

function boolFrom(v: string | null | undefined, fallback: boolean): boolean {
  if (v === null || v === undefined || v === "") return fallback;
  return !["0", "false", "off", "no"].includes(v.toLowerCase());
}

function intFrom(v: string | null | undefined, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function floatFrom(v: string | null | undefined, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function colorFrom(v: string | null | undefined, fallback: string | null): string | null {
  if (!v) return fallback;
  if (v === "none" || v === "auto") return null;
  const clean = v.startsWith("#") ? v : `#${v}`;
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : fallback;
}

/** Копия конфига: блоки и списки не должны делиться между сценами. */
export function cloneConfig(config: OverlayConfig): OverlayConfig {
  return {
    ...config,
    statsMetrics: [...config.statsMetrics],
    blocks: cloneBlocks(config.blocks),
  };
}

/** Разбор query-строки оверлея. `base` — сцена из базы, параметры её перекрывают. */
export function parseOverlayConfig(
  params: Record<string, string | string[] | undefined>,
  base: OverlayConfig = DEFAULT_OVERLAY,
): OverlayConfig {
  const get = (key: string): string | undefined => {
    const raw = params[key];
    return Array.isArray(raw) ? raw[0] : raw;
  };

  const cfg: OverlayConfig = cloneConfig(base);
  const aspRaw = get("asp");
  if (aspRaw === "16:9" || aspRaw === "9:16") cfg.aspect = aspRaw;

  for (const key of BOOL_KEYS) {
    const raw = get(key);
    if (raw === undefined) continue;
    (cfg as Record<BoolKey, boolean>)[key] = boolFrom(raw, DEFAULT_OVERLAY[key]);
  }

  // Блоки: <block><Suffix>=...
  for (const id of BLOCK_KEYS) {
    const target = cfg.blocks[id];
    for (const f of BLOCK_FIELDS) {
      const raw = get(`${id}${f.suffix}`);
      if (raw === undefined) continue;
      if (f.kind === "pos") {
        if (OVERLAY_POSITIONS.some((p) => p.id === raw)) target.pos = raw as OverlayPos;
      } else if (f.kind === "font") {
        if (raw in OVERLAY_FONTS) target.font = raw as OverlayFontId;
      } else if (f.kind === "color") {
        target[f.field] = colorFrom(raw, null) as never;
      } else {
        (target[f.field] as number) = intFrom(raw, target[f.field] as number, f.min ?? 0, f.max ?? 100);
      }
    }
    // Старое имя «pos»/«width» относилось к банке — поддерживаем совместимость.
    if (id === "jar") {
      const legacyPos = get("pos");
      if (legacyPos && OVERLAY_POSITIONS.some((p) => p.id === legacyPos)) target.pos = legacyPos as OverlayPos;
    }
  }

  cfg.scale = intFrom(get("scale"), DEFAULT_OVERLAY.scale, 40, 260);
  cfg.width = intFrom(get("width"), DEFAULT_OVERLAY.width, 180, 720);
  cfg.chatLines = intFrom(get("lines") ?? get("chatLines"), DEFAULT_OVERLAY.chatLines, 1, 20);
  cfg.alertSeconds = intFrom(get("alertSeconds"), DEFAULT_OVERLAY.alertSeconds, 2, 30);
  cfg.speechSeconds = intFrom(get("speechSeconds"), DEFAULT_OVERLAY.speechSeconds, 5, 180);
  cfg.panel = intFrom(get("panel"), DEFAULT_OVERLAY.panel, 0, 100);
  cfg.radius = intFrom(get("radius"), DEFAULT_OVERLAY.radius, 0, 48);
  cfg.soundVolume = intFrom(get("vol"), DEFAULT_OVERLAY.soundVolume, 0, 100);
  cfg.soundReverb = intFrom(get("rev"), DEFAULT_OVERLAY.soundReverb, -1, 100);
  cfg.voiceVolume = intFrom(get("vvol"), DEFAULT_OVERLAY.voiceVolume, 0, 100);
  cfg.voiceRate = floatFrom(get("vrate"), DEFAULT_OVERLAY.voiceRate, 0.6, 1.6);
  cfg.voicePitch = floatFrom(get("vpitch"), DEFAULT_OVERLAY.voicePitch, 0.4, 1.8);

  cfg.accent = colorFrom(get("accent"), DEFAULT_OVERLAY.accent) ?? DEFAULT_OVERLAY.accent;
  cfg.textColor = colorFrom(get("text"), DEFAULT_OVERLAY.textColor) ?? DEFAULT_OVERLAY.textColor;

  const kicker = get("kicker");
  if (kicker !== undefined) cfg.alertKicker = kicker.slice(0, 48);

  const alertStyle = get("alertStyle");
  if (alertStyle === "gradient" || alertStyle === "flat" || alertStyle === "neon" || alertStyle === "auto") {
    cfg.alertStyle = alertStyle;
  }
  const alertAnim = get("alertAnim");
  if (alertAnim === "drop" || alertAnim === "pop" || alertAnim === "slide") cfg.alertAnim = alertAnim;

  const alertCue = get("alertCue");
  if (alertCue !== undefined && (alertCue === "auto" || alertCue === "off" || SOUND_CUES.some((c) => c.id === alertCue))) {
    cfg.alertCue = alertCue;
  }

  const demo = get("demo");
  if (demo === "alert" || demo === "speech") cfg.demo = demo;

  const goalStyle = get("goalStyle");
  if (goalStyle === "bar" || goalStyle === "ring") cfg.goalStyle = goalStyle;

  const voiceName = get("vname");
  if (voiceName !== undefined) cfg.voiceName = decodeURIComponent(voiceName).slice(0, 120);

  const bg = get("bg");
  if (bg === "dark" || bg === "cream" || bg === "transparent") cfg.background = bg;

  const artRaw = get("art");
  if (artRaw && (artRaw === "auto" || ART_STYLES[artRaw])) cfg.art = artRaw;

  const palRaw = get("pal");
  if (palRaw && (palRaw === "auto" || PIXEL_PALETTES[palRaw])) cfg.pixelPalette = palRaw;

  const packRaw = get("pack");
  if (packRaw && (packRaw === "auto" || packRaw in SOUND_PACKS)) {
    cfg.soundPack = packRaw;
  }

  const stereoRaw = get("stereo");
  if (stereoRaw === "on" || stereoRaw === "off" || stereoRaw === "auto") cfg.soundStereo = stereoRaw;

  const duckRaw = get("duck");
  if (duckRaw === "on" || duckRaw === "off" || duckRaw === "auto") cfg.soundDuck = duckRaw;

  const neonRaw = get("neon");
  if (neonRaw && (neonRaw === "auto" || NEON_ACCENTS[neonRaw])) cfg.neonAccent = neonRaw;

  const metrics = get("metrics");
  if (metrics) {
    const wanted = metrics.split(",").filter((id): id is StatMetricId => STAT_METRICS.some((m) => m.id === id));
    if (wanted.length > 0) cfg.statsMetrics = wanted;
  }

  return cfg;
}

function cloneBlocks(src: Record<OverlayBlockId, OverlayBlockStyle>): Record<OverlayBlockId, OverlayBlockStyle> {
  const out = {} as Record<OverlayBlockId, OverlayBlockStyle>;
  for (const id of BLOCK_KEYS) out[id] = { ...src[id] };
  return out;
}

/** Обратная сборка — для студии и кнопки «скопировать ссылку». */
export function overlayQuery(config: OverlayConfig): string {
  const q = new URLSearchParams();
  for (const key of BOOL_KEYS) {
    if (config[key] !== DEFAULT_OVERLAY[key]) q.set(key, config[key] ? "1" : "0");
  }
  for (const id of BLOCK_KEYS) {
    const b = config.blocks[id];
    const d = DEFAULT_BLOCKS[id];
    for (const f of BLOCK_FIELDS) {
      const value = b[f.field];
      const def = d[f.field];
      if (value === def) continue;
      if (f.kind === "color") {
        q.set(`${id}${f.suffix}`, value === null ? "none" : String(value).replace("#", ""));
      } else {
        q.set(`${id}${f.suffix}`, String(value));
      }
    }
  }
  if (config.aspect !== DEFAULT_OVERLAY.aspect) q.set("asp", config.aspect);
  if (config.scale !== DEFAULT_OVERLAY.scale) q.set("scale", String(config.scale));
  if (config.width !== DEFAULT_OVERLAY.width) q.set("width", String(config.width));
  if (config.chatLines !== DEFAULT_OVERLAY.chatLines) q.set("lines", String(config.chatLines));
  if (config.alertSeconds !== DEFAULT_OVERLAY.alertSeconds) q.set("alertSeconds", String(config.alertSeconds));
  if (config.speechSeconds !== DEFAULT_OVERLAY.speechSeconds) q.set("speechSeconds", String(config.speechSeconds));
  if (config.panel !== DEFAULT_OVERLAY.panel) q.set("panel", String(config.panel));
  if (config.radius !== DEFAULT_OVERLAY.radius) q.set("radius", String(config.radius));
  if (config.soundVolume !== DEFAULT_OVERLAY.soundVolume) q.set("vol", String(config.soundVolume));
  if (config.voiceVolume !== DEFAULT_OVERLAY.voiceVolume) q.set("vvol", String(config.voiceVolume));
  if (config.voiceRate !== DEFAULT_OVERLAY.voiceRate) q.set("vrate", String(config.voiceRate));
  if (config.voicePitch !== DEFAULT_OVERLAY.voicePitch) q.set("vpitch", String(config.voicePitch));
  if (config.voiceName) q.set("vname", config.voiceName);
  if (config.soundPack !== DEFAULT_OVERLAY.soundPack) q.set("pack", config.soundPack);
  if (config.soundReverb !== DEFAULT_OVERLAY.soundReverb) q.set("rev", String(config.soundReverb));
  if (config.soundStereo !== DEFAULT_OVERLAY.soundStereo) q.set("stereo", config.soundStereo);
  if (config.soundDuck !== DEFAULT_OVERLAY.soundDuck) q.set("duck", config.soundDuck);
  if (config.accent !== DEFAULT_OVERLAY.accent) q.set("accent", config.accent.replace("#", ""));
  if (config.textColor !== DEFAULT_OVERLAY.textColor) q.set("text", config.textColor.replace("#", ""));
  if (config.background !== DEFAULT_OVERLAY.background) q.set("bg", config.background);
  if (config.art !== DEFAULT_OVERLAY.art) q.set("art", config.art);
  if (config.pixelPalette !== DEFAULT_OVERLAY.pixelPalette) q.set("pal", config.pixelPalette);
  if (config.neonAccent !== DEFAULT_OVERLAY.neonAccent) q.set("neon", config.neonAccent);
  if (config.alertKicker) q.set("kicker", config.alertKicker);
  if (config.alertStyle !== DEFAULT_OVERLAY.alertStyle) q.set("alertStyle", config.alertStyle);
  if (config.alertAnim !== DEFAULT_OVERLAY.alertAnim) q.set("alertAnim", config.alertAnim);
  if (config.alertCue !== DEFAULT_OVERLAY.alertCue) q.set("alertCue", config.alertCue);
  if (config.goalStyle !== DEFAULT_OVERLAY.goalStyle) q.set("goalStyle", config.goalStyle);
  if (config.demo) q.set("demo", config.demo);
  const defaultMetrics = DEFAULT_OVERLAY.statsMetrics.join(",");
  if (config.statsMetrics.join(",") !== defaultMetrics) q.set("metrics", config.statsMetrics.join(","));
  return q.toString();
}

export function overlayUrl(config: OverlayConfig, base = ""): string {
  const q = overlayQuery(config);
  return `${base}/overlay${q ? `?${q}` : ""}`;
}

/** Проверка/нормализация конфига из базы (пресеты). */
export function normalizeOverlayConfig(input: unknown): OverlayConfig {
  if (!input || typeof input !== "object") return { ...DEFAULT_OVERLAY, blocks: cloneBlocks(DEFAULT_BLOCKS) };
  const raw = input as Record<string, unknown>;
  const params: Record<string, string> = {};
  // длинные имена полей конфига ↔ короткие ключи query
  const alias: Record<string, string> = {
    pixelPalette: "pal",
    neonAccent: "neon",
    alertKicker: "kicker",
    alertStyle: "alertStyle",
    alertAnim: "alertAnim",
    alertCue: "alertCue",
    goalStyle: "goalStyle",
    demo: "demo",
    voiceRate: "vrate",
    voicePitch: "vpitch",
    voiceName: "vname",
    voiceVolume: "vvol",
    soundVolume: "vol",
    soundReverb: "rev",
    soundStereo: "stereo",
    soundDuck: "duck",
    chatLines: "lines",
    fontScale: "font",
    panel: "panel",
    radius: "radius",
    accent: "accent",
    textColor: "text",
  };
  for (const [key, value] of Object.entries(raw)) {
    if (key === "blocks" && value && typeof value === "object") {
      for (const id of BLOCK_KEYS) {
        const b = (value as Record<string, unknown>)[id];
        if (!b || typeof b !== "object") continue;
        for (const [field, fieldValue] of Object.entries(b as Record<string, unknown>)) {
          const meta = BLOCK_FIELDS.find((f) => f.field === field);
          if (!meta) continue;
          if (fieldValue === null) {
            params[`${id}${meta.suffix}`] = "none";
          } else if (typeof fieldValue === "boolean") {
            params[`${id}${meta.suffix}`] = fieldValue ? "1" : "0";
          } else {
            params[`${id}${meta.suffix}`] = String(fieldValue);
          }
        }
      }
      continue;
    }
    const k = alias[key] ?? key;
    if (typeof value === "boolean") params[k] = value ? "1" : "0";
    else if (typeof value === "number") params[k] = String(value);
    else if (typeof value === "string") params[k] = value;
    else if (Array.isArray(value) && key === "statsMetrics") params.metrics = value.join(",");
  }
  const cfg = parseOverlayConfig(params);
  // Позиции, слои и замок живут только в JSON сцены: в query они раздували бы
  // ссылку, а стабильная ссылка — это ровно то, ради чего всё затевалось.
  if (raw.blocks && typeof raw.blocks === "object") {
    const blocks = raw.blocks as Record<string, unknown>;
    for (const id of BLOCK_KEYS) {
      const b = blocks[id];
      if (!b || typeof b !== "object") continue;
      const rec = b as Record<string, unknown>;
      const target = cfg.blocks[id];
      if (rec.x === null) target.x = null;
      else if (typeof rec.x === "number" && Number.isFinite(rec.x)) target.x = Math.min(100, Math.max(0, Math.round(rec.x * 100) / 100));
      if (rec.y === null) target.y = null;
      else if (typeof rec.y === "number" && Number.isFinite(rec.y)) target.y = Math.min(100, Math.max(0, Math.round(rec.y * 100) / 100));
      if (typeof rec.z === "number" && Number.isFinite(rec.z)) target.z = Math.round(Math.min(999, Math.max(-999, rec.z)));
      if (typeof rec.locked === "boolean") target.locked = rec.locked;
    }
  }
  if (raw.aspect === "16:9" || raw.aspect === "9:16") cfg.aspect = raw.aspect;
  if (typeof raw.snap === "number" && Number.isFinite(raw.snap)) cfg.snap = Math.min(10, Math.max(0, raw.snap));
  return cfg;
}

/** Единый акцент/цвет/панель для блока: собственные или общие. */
export function blockTheme(config: OverlayConfig, id: OverlayBlockId) {
  const b = config.blocks[id];
  return {
    accent: b.accent ?? config.accent,
    textColor: b.textColor ?? config.textColor,
    panel: b.panel ?? config.panel,
    radius: b.radius ?? config.radius,
    font: OVERLAY_FONTS[b.font]?.css ?? OVERLAY_FONTS.display.css,
    fontScale: (config.scale / 100) * (b.fontScale / 100),
    scale: b.scale / 100,
    width: b.width,
    pos: b.pos,
  };
}

// ---------------------------------------------------------------------------
// Сцена: позиции, слои, видимость блока.
//
// Одна и та же логика нужна и оверлею (как рисовать), и редактору (куда
// перетащили). Поэтому всё живёт здесь: чистые функции без React, их удобно
// проверять в дымовом тесте.
// ---------------------------------------------------------------------------

/** Куда ставить блок: свободно (в процентах) или по старинке в угол. */
export function blockPlacement(
  config: OverlayConfig,
  id: OverlayBlockId,
): { free: boolean; x: number; y: number; z: number; locked: boolean } {
  const b = config.blocks[id];
  const free = b.x !== null && b.y !== null;
  return { free, x: b.x ?? 0, y: b.y ?? 0, z: b.z, locked: b.locked };
}

/** Включён ли блок целиком (инфо-полоски включаются любым из своих флагов). */
export function blockEnabled(config: OverlayConfig, id: OverlayBlockId): boolean {
  switch (id) {
    case "jar":
      return config.jar;
    case "info":
      return config.name || config.badge || config.age || config.mood || config.ailments || config.jarGauge;
    case "stats":
      return config.stats;
    case "goal":
      return config.goals;
    case "alerts":
      return config.alerts;
    case "feed":
      return config.chat;
  }
}

/** Включить/выключить блок целиком. */
export function withBlockEnabled(config: OverlayConfig, id: OverlayBlockId, on: boolean): OverlayConfig {
  if (id === "info") {
    return {
      ...config,
      name: on,
      badge: on,
      age: false,
      mood: false,
      ailments: on,
      jarGauge: on,
    };
  }
  const key = { jar: "jar", stats: "stats", goal: "goals", alerts: "alerts", feed: "chat" }[id] as
    | "jar"
    | "stats"
    | "goals"
    | "alerts"
    | "chat";
  return { ...config, [key]: on };
}

/** Переставить блок: проценты от сцены, с привязкой к сетке. */
export function withBlockPosition(config: OverlayConfig, id: OverlayBlockId, x: number, y: number): OverlayConfig {
  const step = config.snap > 0 ? config.snap : 0;
  const snap = (v: number) => (step > 0 ? Math.round(v / step) * step : v);
  const nx = Math.min(100, Math.max(0, Math.round(snap(x) * 100) / 100));
  const ny = Math.min(100, Math.max(0, Math.round(snap(y) * 100) / 100));
  return { ...config, blocks: { ...config.blocks, [id]: { ...config.blocks[id], x: nx, y: ny } } };
}

/** Ширина блока в пикселях сцены. */
export function withBlockWidth(config: OverlayConfig, id: OverlayBlockId, width: number): OverlayConfig {
  const w = Math.min(900, Math.max(120, Math.round(width)));
  return { ...config, blocks: { ...config.blocks, [id]: { ...config.blocks[id], width: w } } };
}

/** Вернуть блок в угол-якорь (снять свободную позицию). */
export function withBlockAnchor(config: OverlayConfig, id: OverlayBlockId, pos: OverlayPos): OverlayConfig {
  return { ...config, blocks: { ...config.blocks, [id]: { ...config.blocks[id], pos, x: null, y: null } } };
}

/** Поднять/опустить слой блока. */
export function withBlockLayer(config: OverlayConfig, id: OverlayBlockId, direction: 1 | -1): OverlayConfig {
  const zs = BLOCK_KEYS.map((key) => config.blocks[key].z);
  const next = direction > 0 ? Math.min(999, Math.max(...zs) + 10) : Math.max(-999, Math.min(...zs) - 10);
  return { ...config, blocks: { ...config.blocks, [id]: { ...config.blocks[id], z: next } } };
}

/** Замок: блок нельзя случайно сдвинуть мышью в редакторе. */
export function withBlockLocked(config: OverlayConfig, id: OverlayBlockId, locked: boolean): OverlayConfig {
  return { ...config, blocks: { ...config.blocks, [id]: { ...config.blocks[id], locked } } };
}

/** Блоки в порядке отрисовки: снизу вверх. */
export function blocksByLayer(config: OverlayConfig): OverlayBlockId[] {
  return [...BLOCK_KEYS].sort((a, b) => config.blocks[a].z - config.blocks[b].z);
}
