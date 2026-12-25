"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { cn } from "@/lib/game";
import { desktopBridge, type DesktopInfo } from "@/lib/desktop";

export type HintFile = { platform: string; file: string; label: string; size: string };

const PLATFORM_NAME: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };

function detectPlatform(): string {
  const ua = (navigator.userAgent || "").toLowerCase();
  if (ua.includes("windows")) return "windows";
  if (ua.includes("mac")) return "macos";
  if (ua.includes("linux")) return "linux";
  return "other";
}

/** Highlights the installer for the visitor's OS and detects the desktop app. */
export default function DownloadHint({ files }: { files: HintFile[] }) {
  const [platform, setPlatform] = useState<string>("other");
  const [info, setInfo] = useState<DesktopInfo | null>(null);

  useEffect(() => {
    setPlatform(detectPlatform());
    const bridge = desktopBridge();
    if (bridge) {
      bridge
        .info()
        .then(setInfo)
        .catch(() => setInfo(null));
    }
  }, []);

  if (info) {
    return (
      <div className="rounded-2xl border border-leaf/30 bg-leaf/10 px-5 py-4">
        <p className="font-display text-[0.95rem] font-black text-[#3f6b28]">
          Вы уже в приложении Гриб.TV {info.version} 🎉
        </p>
        <p className="mt-1 text-[0.8rem] font-semibold text-[#3f6b28]/80">
          Встроенный сервер работает на <span className="font-mono">{info.origin}</span>. OBS-ссылку можно скопировать из
          трея приложения (иконка 🫧 рядом с часами) или с этой страницы:{" "}
          <span className="font-mono">{info.overlayUrl ?? `${info.origin}/overlay`}</span>
        </p>
      </div>
    );
  }

  const recommended = files.find((f) => f.platform === platform);
  if (!recommended) return null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-tea-400/40 bg-cream-100/80 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-[0.66rem] font-black uppercase tracking-[0.2em] text-tea-600">Рекомендуем для вашей системы</p>
        <p className="mt-0.5 truncate font-display text-[0.95rem] font-black text-tea-950">
          {PLATFORM_NAME[recommended.platform] ?? recommended.platform} · {recommended.file}
        </p>
        <p className="text-[0.76rem] font-semibold text-tea-900/55">
          {recommended.label} · {recommended.size}
        </p>
      </div>
      <a
        href={`/api/download/${encodeURIComponent(recommended.file)}`}
        className={cn(
          "inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3.5",
          "font-display text-[0.8rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)]",
          "transition hover:brightness-105 active:scale-[0.99]",
        )}
      >
        <Download size={17} /> Скачать приложение
      </a>
    </div>
  );
}
