import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { overlayPresets } from "@/db/schema";
import OverlayClient from "@/components/OverlayClient";
import { normalizeOverlayConfig, parseOverlayConfig } from "@/lib/overlay";

export const metadata: Metadata = {
  title: "OBS-оверлей",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Params = { [key: string]: string | string[] | undefined };

/**
 * OBS Browser Source widget.
 * Всё настраивается query-параметрами (или пресетом из студии):
 *   /overlay?jar=1&name=1&badge=1&age=1&mood=1&stats=1&metrics=health,energy
 *           &chat=1&lines=5&alerts=1&alertSeconds=8&speech=1&speechSeconds=20
 *           &goals=1&pos=br&scale=100&width=330&accent=a9e06b&text=fdf6e3
 *           &panel=55&radius=18&font=100&shadow=1&bg=transparent
 *   /overlay?preset=<id>
 */
export default async function OverlayPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const presetId = Array.isArray(sp.preset) ? sp.preset[0] : sp.preset;

  let config = parseOverlayConfig(sp);
  if (presetId) {
    const preset = await db.query.overlayPresets.findFirst({ where: eq(overlayPresets.id, presetId) });
    if (preset) config = normalizeOverlayConfig(preset.config);
  }

  return <OverlayClient config={config} />;
}
