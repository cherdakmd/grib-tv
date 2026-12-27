"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, PanelsTopLeft, X } from "lucide-react";
import { useState } from "react";

// ===========================================================================
// Старые отдельные страницы (звук, оверлей, интеграции, цели, эффекты…) теперь
// собраны в /settings. Сами маршруты живы — на них могут быть старые закладки и
// ссылки OBS, — но сверху висит баннер «это переехало», чтобы люди не искали
// настройки по десяти адресам.
// ===========================================================================

const MOVED: Record<string, { anchor: string; label: string }> = {
  "/sound": { anchor: "settings-sound", label: "Звук и голос" },
  "/overlay-studio": { anchor: "settings-overlay", label: "Оверлей" },
  "/integrations": { anchor: "settings-integrations", label: "Интеграции" },
  "/setup": { anchor: "settings-integrations", label: "Интеграции" },
  "/goals": { anchor: "settings-pet", label: "Питомец и эфир" },
  "/effects": { anchor: "settings-sound", label: "Звук и эффекты" },
  "/stats": { anchor: "settings-data", label: "Статистика и данные" },
  "/history": { anchor: "settings-data", label: "Журнал и данные" },
  "/look": { anchor: "settings-pet", label: "Питомец и коллекция" },
};

export default function MovedToSettings() {
  const pathname = usePathname() ?? "/";
  const [closed, setClosed] = useState(false);
  const target = MOVED[pathname];
  if (!target || closed) return null;

  return (
    <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-tea-300/70 bg-tea-100/70 px-4 py-2.5">
        <PanelsTopLeft size={16} className="shrink-0 text-tea-700" />
        <p className="flex-1 text-[0.8rem] font-bold leading-snug text-tea-900/75">
          Эта страница осталась для прямых ссылок, но все настройки теперь в одном разделе — «Настройки».
        </p>
        <Link
          href={`/settings#${target.anchor}`}
          className="inline-flex items-center gap-1 rounded-lg bg-tea-700 px-3 py-1.5 text-[0.76rem] font-black text-white transition hover:bg-tea-600"
        >
          Открыть «{target.label}» <ChevronRight size={13} />
        </Link>
        <button
          type="button"
          onClick={() => setClosed(true)}
          aria-label="Скрыть подсказку"
          className="grid h-6 w-6 place-items-center rounded-md text-tea-800/60 transition hover:bg-tea-200 hover:text-tea-900"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
