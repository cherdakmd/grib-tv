import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { overlayPresets } from "@/db/schema";
import OverlayClient from "@/components/OverlayClient";
import { cloneConfig, DEFAULT_OVERLAY, normalizeOverlayConfig, parseOverlayConfig } from "@/lib/overlay";
import { getActiveScene, listScenes } from "@/lib/overlay-scene";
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
 *
 * Главный путь — стабильная ссылка без параметров:
 *   /overlay              → активная сцена из БД (её меняют в редакторе сцен,
 *                           адрес в OBS при этом не трогают)
 *   /overlay?scene=<id>   → конкретная сцена
 *   /overlay?preset=<id>  → старый пресет (совместимость)
 *
 * Любой query-параметр по-прежнему перекрывает сцену — удобно для разовых
 * вариантов: /overlay?pos=br&scale=90&accent=ff7a4d&asp=9:16
 * Список параметров — в parseOverlayConfig (src/lib/overlay.ts).
 */
export default async function OverlayPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const presetId = one(sp.preset);
  const sceneId = one(sp.scene);

  // Базовая сцена: сохранённая в БД. Если базы нет или сцен ещё нет — дефолт,
  // чтобы источник в OBS никогда не отдавал пустой экран.
  let base = cloneConfig(DEFAULT_OVERLAY);
  try {
    if (presetId) {
      const preset = await db.query.overlayPresets.findFirst({ where: eq(overlayPresets.id, presetId) });
      if (preset) base = normalizeOverlayConfig(preset.config);
    } else if (sceneId) {
      const found = (await listScenes()).find((scene) => scene.id === sceneId);
      if (found) base = normalizeOverlayConfig(found.config);
    } else {
      base = normalizeOverlayConfig((await getActiveScene()).config);
    }
  } catch {
    /* оверлей должен рисоваться даже без базы */
  }

  // Query-параметры перекрывают сцену — для разовых вариантов и отладки.
  const config = parseOverlayConfig(sp, base);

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
