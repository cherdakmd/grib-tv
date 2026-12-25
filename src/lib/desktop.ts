// ===========================================================================
// desktop.ts — typed bridge to the Electron shell (window.gribDesktop).
// In a regular browser every helper degrades gracefully (returns null/false).
// ===========================================================================

export type DesktopInfo = {
  version: string;
  origin: string;
  port: number;
  packaged: boolean;
  platform: string;
  configPath: string;
  overlayUrl: string | null;
};

export type GribDesktopBridge = {
  version: () => Promise<string>;
  info: () => Promise<DesktopInfo>;
  testConfig: (payload: { dbUrl: string }) => Promise<{ ok: boolean; error?: string; version?: string }>;
  saveConfig: (payload: { dbUrl: string }) => Promise<{ ok: boolean; error?: string }>;
  copyObsUrl: (query?: string) => Promise<string>;
  openOverlayPreview: (query?: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
  openRoute: (route: string) => Promise<boolean>;
};

declare global {
  interface Window {
    gribDesktop?: GribDesktopBridge;
  }
}

/** Returns the desktop bridge when running inside the Electron app. */
export function desktopBridge(): GribDesktopBridge | null {
  if (typeof window === "undefined") return null;
  return window.gribDesktop ?? null;
}

export function isDesktop(): boolean {
  return desktopBridge() !== null;
}

export const OVERLAY_PRESET_QUERY: Record<string, string> = {
  corner: "jar=1&name=1&badge=1&stats=0&chat=0&alerts=1&pos=br&scale=100",
  stats: "jar=1&name=1&badge=1&stats=1&chat=0&alerts=1&pos=br&scale=100",
  full: "jar=1&name=1&badge=1&stats=1&chat=1&alerts=1&pos=br&scale=110",
  alerts: "jar=0&alerts=1",
};
