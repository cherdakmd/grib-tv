import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { overlayPresets } from "@/db/schema";
import OverlayClient from "@/components/OverlayClient";
import { normalizeOverlayConfig, parseOverlayConfig } from "@/lib/overlay";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";
import { DEFAULT_SOUND } from "@/lib/sound";
import { DEFAULT_SPEECH } from "@/lib/speech";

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
 *           &jarPos=bc&jarW=330&infoPos=tr&infoFont=body&goalStyle=ring
 *           &alertCue=coin&voice=1&vrate=1.1&kicker=Донат%20в%20банку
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

  // Звук: громкость и тембр по умолчанию берём из настроек приложения,
  // query-параметры (?vol, ?pack) могут их переопределить.
  let soundDefaults = DEFAULT_SOUND;
  let speechDefaults = DEFAULT_SPEECH;
  try {
    const settings = toSettingsDTO(await getSettingsRow());
    soundDefaults = settings.sound;
    speechDefaults = settings.speech;
  } catch {
    /* без базы оверлей всё равно должен рисоваться */
  }

  return <OverlayClient config={config} soundDefaults={soundDefaults} speechDefaults={speechDefaults} />;
}
