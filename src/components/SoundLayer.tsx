"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { DEFAULT_SOUND, type SoundSettings } from "@/lib/sound";
import { useSoundCues, useSoundSettings } from "@/lib/use-sound";

// ===========================================================================
// SoundLayer — звук на всех страницах панели, а не только в пульте.
//
// На главной события уже озвучивает Simulator, в OBS — OverlayClient, поэтому
// здесь мы молчим на / и /overlay, а на остальных страницах держим лёгкий опрос
// журнала: донат, награда за баллы и смена стадии слышны даже в /stats.
// ===========================================================================

type BundleLike = {
  mushroom?: { art?: string | null } | null;
  events?: Array<{ id: string; effectCode?: string | null; source?: string | null; amount?: number | null }>;
};

export default function SoundLayer({ initial = DEFAULT_SOUND }: { initial?: SoundSettings }) {
  const pathname = usePathname() ?? "";
  const skip = pathname === "/" || pathname.startsWith("/overlay");
  const { settings } = useSoundSettings(initial);
  const [bundle, setBundle] = useState<BundleLike | null>(null);

  useEffect(() => {
    if (skip) return;
    let stopped = false;

    const poll = async () => {
      try {
        const res = await fetch("/api/mushrooms/active", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as BundleLike;
        if (!stopped) setBundle(json);
      } catch {
        /* сеть моргнула — попробуем на следующем тике */
      }
    };

    void poll();
    const timer = setInterval(() => void poll(), 5000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [skip]);

  useSoundCues(skip ? undefined : bundle?.events, settings, bundle?.mushroom?.art ?? null);

  return null;
}
