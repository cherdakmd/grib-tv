// ===========================================================================
// overlay.ts — конфигурация OBS-виджета.
//
// Каждый элемент интерфейса можно включить/выключить, а стиль — подкрутить:
// акцентный цвет, цвет текста, прозрачность панелей, радиус, масштаб шрифта,
// фон, размер и позиция. Конфиг живёт в URL (можно править руками) и
// сохраняется пресетами в базе.
// ===========================================================================

import { ART_STYLES, NEON_ACCENTS, PIXEL_PALETTES } from "./game";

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

export type OverlayConfig = {
  // --- элементы -----------------------------------------------------------
  jar: boolean;
  name: boolean;
  badge: boolean;
  age: boolean;
  mood: boolean;
  ailments: boolean;
  stats: boolean;
  statsMetrics: StatMetricId[];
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
  // --- геометрия ----------------------------------------------------------
  pos: OverlayPos;
  scale: number;
  width: number;
  // --- стиль --------------------------------------------------------------
  accent: string;
  textColor: string;
  panel: number;
  radius: number;
  fontScale: number;
  shadow: boolean;
  background: OverlayBackground;
  // --- звук ---------------------------------------------------------------
  /** 0 — брать громкость из настроек приложения. */
  soundVolume: number;
  /** auto | real | toon | pixel | neon | watercolor */
  soundPack: string;
  // --- стиль сцены: можно переопределить оформление гриба прямо в OBS ---
  art: string; // auto | real | toon | pixel | neon | watercolor
  pixelPalette: string; // auto | modern | gameboy | nes | c64
  neonAccent: string; // auto | cyan | magenta | lime | gold | blood
};

export const DEFAULT_OVERLAY: OverlayConfig = {
  jar: true,
  name: true,
  badge: true,
  age: false,
  mood: false,
  ailments: true,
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
  pos: "br",
  scale: 100,
  width: 330,
  accent: "#a9e06b",
  textColor: "#fdf6e3",
  panel: 55,
  radius: 18,
  fontScale: 100,
  shadow: true,
  soundVolume: 0,
  soundPack: "auto",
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
  "stats",
  "chat",
  "alerts",
  "goals",
  "speech",
  "floaters",
  "shadow",
  "sound",
] as const;

type BoolKey = (typeof BOOL_KEYS)[number];

function boolFrom(v: string | null | undefined, fallback: boolean): boolean {
  if (v === null || v === undefined || v === "") return fallback;
  return !["0", "false", "off", "no"].includes(v.toLowerCase());
}

function intFrom(v: string | null | undefined, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function colorFrom(v: string | null | undefined, fallback: string): string {
  if (!v) return fallback;
  const clean = v.startsWith("#") ? v : `#${v}`;
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : fallback;
}

/** Разбор query-строки оверлея. */
export function parseOverlayConfig(params: Record<string, string | string[] | undefined>): OverlayConfig {
  const get = (key: string): string | undefined => {
    const raw = params[key];
    return Array.isArray(raw) ? raw[0] : raw;
  };

  const cfg: OverlayConfig = { ...DEFAULT_OVERLAY };

  for (const key of BOOL_KEYS) {
    const raw = get(key);
    if (raw === undefined) continue;
    (cfg as Record<BoolKey, boolean>)[key] = boolFrom(raw, DEFAULT_OVERLAY[key]);
  }

  const posRaw = get("pos");
  if (posRaw && OVERLAY_POSITIONS.some((p) => p.id === posRaw)) cfg.pos = posRaw as OverlayPos;

  cfg.scale = intFrom(get("scale"), DEFAULT_OVERLAY.scale, 40, 260);
  cfg.width = intFrom(get("width"), DEFAULT_OVERLAY.width, 180, 720);
  cfg.chatLines = intFrom(get("lines") ?? get("chatLines"), DEFAULT_OVERLAY.chatLines, 1, 14);
  cfg.alertSeconds = intFrom(get("alertSeconds"), DEFAULT_OVERLAY.alertSeconds, 2, 20);
  cfg.speechSeconds = intFrom(get("speechSeconds"), DEFAULT_OVERLAY.speechSeconds, 5, 180);
  cfg.panel = intFrom(get("panel"), DEFAULT_OVERLAY.panel, 0, 100);
  cfg.radius = intFrom(get("radius"), DEFAULT_OVERLAY.radius, 0, 48);
  cfg.fontScale = intFrom(get("font"), DEFAULT_OVERLAY.fontScale, 60, 200);
  cfg.soundVolume = intFrom(get("vol"), DEFAULT_OVERLAY.soundVolume, 0, 100);

  cfg.accent = colorFrom(get("accent"), DEFAULT_OVERLAY.accent);
  cfg.textColor = colorFrom(get("text"), DEFAULT_OVERLAY.textColor);

  const bg = get("bg");
  if (bg === "dark" || bg === "cream" || bg === "transparent") cfg.background = bg;

  const artRaw = get("art");
  if (artRaw && (artRaw === "auto" || ART_STYLES[artRaw])) cfg.art = artRaw;

  const palRaw = get("pal");
  if (palRaw && (palRaw === "auto" || PIXEL_PALETTES[palRaw])) cfg.pixelPalette = palRaw;

  const packRaw = get("pack");
  if (packRaw && (packRaw === "auto" || ["real", "toon", "pixel", "neon", "watercolor"].includes(packRaw))) {
    cfg.soundPack = packRaw;
  }

  const neonRaw = get("neon");
  if (neonRaw && (neonRaw === "auto" || NEON_ACCENTS[neonRaw])) cfg.neonAccent = neonRaw;

  const metrics = get("metrics");
  if (metrics) {
    const wanted = metrics.split(",").filter((id): id is StatMetricId => STAT_METRICS.some((m) => m.id === id));
    if (wanted.length > 0) cfg.statsMetrics = wanted;
  }

  return cfg;
}

/** Обратная сборка — для студии и кнопки «скопировать ссылку». */
export function overlayQuery(config: OverlayConfig): string {
  const q = new URLSearchParams();
  for (const key of BOOL_KEYS) {
    if (config[key] !== DEFAULT_OVERLAY[key]) q.set(key, config[key] ? "1" : "0");
  }
  if (config.pos !== DEFAULT_OVERLAY.pos) q.set("pos", config.pos);
  if (config.scale !== DEFAULT_OVERLAY.scale) q.set("scale", String(config.scale));
  if (config.width !== DEFAULT_OVERLAY.width) q.set("width", String(config.width));
  if (config.chatLines !== DEFAULT_OVERLAY.chatLines) q.set("lines", String(config.chatLines));
  if (config.alertSeconds !== DEFAULT_OVERLAY.alertSeconds) q.set("alertSeconds", String(config.alertSeconds));
  if (config.speechSeconds !== DEFAULT_OVERLAY.speechSeconds) q.set("speechSeconds", String(config.speechSeconds));
  if (config.panel !== DEFAULT_OVERLAY.panel) q.set("panel", String(config.panel));
  if (config.radius !== DEFAULT_OVERLAY.radius) q.set("radius", String(config.radius));
  if (config.fontScale !== DEFAULT_OVERLAY.fontScale) q.set("font", String(config.fontScale));
  if (config.soundVolume !== DEFAULT_OVERLAY.soundVolume) q.set("vol", String(config.soundVolume));
  if (config.soundPack !== DEFAULT_OVERLAY.soundPack) q.set("pack", config.soundPack);
  if (config.accent !== DEFAULT_OVERLAY.accent) q.set("accent", config.accent.replace("#", ""));
  if (config.textColor !== DEFAULT_OVERLAY.textColor) q.set("text", config.textColor.replace("#", ""));
  if (config.background !== DEFAULT_OVERLAY.background) q.set("bg", config.background);
  if (config.art !== DEFAULT_OVERLAY.art) q.set("art", config.art);
  if (config.pixelPalette !== DEFAULT_OVERLAY.pixelPalette) q.set("pal", config.pixelPalette);
  if (config.neonAccent !== DEFAULT_OVERLAY.neonAccent) q.set("neon", config.neonAccent);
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
  if (!input || typeof input !== "object") return { ...DEFAULT_OVERLAY };
  const raw = input as Record<string, unknown>;
  const params: Record<string, string> = {};
  // длинные имена полей конфига ↔ короткие ключи query
  const alias: Record<string, string> = { pixelPalette: "pal", neonAccent: "neon" };
  for (const [key, value] of Object.entries(raw)) {
    const k = alias[key] ?? key;
    if (typeof value === "boolean") params[k] = value ? "1" : "0";
    else if (typeof value === "number") params[k] = String(value);
    else if (typeof value === "string") params[k] = value;
    else if (Array.isArray(value) && key === "statsMetrics") params.metrics = value.join(",");
  }
  return parseOverlayConfig(params);
}
