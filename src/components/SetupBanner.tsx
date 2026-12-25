"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles, X } from "lucide-react";

// Slim reminder on the home page: how far the streamer got in the wizard.
export default function SetupBanner() {
  const [state, setState] = useState<{ done: boolean; count: number; total: number; step: number } | null>(null);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("grib_setup_banner_hidden") === "1") return;
    } catch {
      /* storage unavailable */
    }
    let alive = true;
    fetch("/api/integrations/setup", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive || !j?.status) return;
        setState({
          done: Boolean(j.status.completed),
          count: j.status.completedCount ?? 0,
          total: j.status.steps?.length ?? 5,
          step: j.status.currentStep ?? 0,
        });
        setHidden(false);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (hidden || !state || state.done) return null;

  return (
    <div className="mx-auto mt-6 max-w-3xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-tea-700/15 bg-white/75 px-4 py-3 shadow-card backdrop-blur">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-tea-500/12 text-tea-700">
          <Sparkles size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.82rem] font-extrabold text-tea-950">
            Мастер настройки: пройдено {state.count} из {state.total} шагов
          </p>
          <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-tea-700/12">
            <div
              className="h-full rounded-full bg-gradient-to-r from-tea-500 to-leaf"
              style={{ width: `${Math.round((state.count / state.total) * 100)}%` }}
            />
          </div>
        </div>
        <Link
          href="/setup"
          className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-4 py-2 text-[0.74rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
        >
          Продолжить · шаг {state.step + 1} <ArrowRight size={13} />
        </Link>
        <button
          type="button"
          aria-label="Скрыть напоминание"
          onClick={() => {
            setHidden(true);
            try {
              window.localStorage.setItem("grib_setup_banner_hidden", "1");
            } catch {
              /* ignore */
            }
          }}
          className="rounded-lg p-1.5 text-tea-900/40 transition hover:bg-tea-950/[0.06] hover:text-tea-800"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
