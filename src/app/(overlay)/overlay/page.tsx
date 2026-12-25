import type { Metadata } from "next";
import OverlayClient, { type OverlayConfig } from "@/components/OverlayClient";

export const metadata: Metadata = {
  title: "OBS-оверлей",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Params = { [key: string]: string | string[] | undefined };

function flag(v: string | string[] | undefined, fallback: boolean): boolean {
  const s = Array.isArray(v) ? v[0] : v;
  if (s === undefined || s === "") return fallback;
  return !["0", "false", "off", "no"].includes(s.toLowerCase());
}

function num(v: string | string[] | undefined, fallback: number, min: number, max: number): number {
  const s = Array.isArray(v) ? v[0] : v;
  const n = Number(s);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * OBS Browser Source widget.
 * Transparency is on by default; panels are toggled via query params:
 *   /overlay?jar=1&name=1&badge=1&stats=1&chat=0&alerts=1&goals=1&pos=br&scale=100
 */
export default async function OverlayPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;

  const posRaw = Array.isArray(sp.pos) ? sp.pos[0] : sp.pos;
  const pos: OverlayConfig["pos"] = posRaw === "bl" || posRaw === "bc" || posRaw === "br" ? posRaw : "br";

  const config: OverlayConfig = {
    jar: flag(sp.jar, true),
    name: flag(sp.name, true),
    badge: flag(sp.badge, true),
    stats: flag(sp.stats, false),
    chat: flag(sp.chat, false),
    alerts: flag(sp.alerts, true),
    goals: flag(sp.goals, false),
    pos,
    scale: num(sp.scale, 100, 40, 260),
  };

  return <OverlayClient config={config} />;
}
