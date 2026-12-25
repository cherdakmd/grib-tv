"use client";

import { useState } from "react";
import { CircleCheck, CircleX, Loader2, Stethoscope, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/game";
import type { DiagCheck, DiagnosticsReport } from "@/lib/diagnostics";

// «Проверить подключения»: один клик — и видно, на каком шаге цепочка рвётся:
// токен → права → релей → API донатов → награды за баллы → журнал событий.

const TONE: Record<DiagCheck["level"], { icon: typeof CircleCheck; className: string; badge: string }> = {
  ok: { icon: CircleCheck, className: "text-leaf", badge: "bg-leaf/12 text-[#3f6b28]" },
  warn: { icon: TriangleAlert, className: "text-[#a5760a]", badge: "bg-amber-400/18 text-[#8a6208]" },
  fail: { icon: CircleX, className: "text-berry", badge: "bg-berry/12 text-berry" },
};

export default function ConnectionDoctor({ authed }: { authed: boolean }) {
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/diagnostics", { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка проверки (${res.status})`);
      setReport(j as DiagnosticsReport);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Проверка не удалась");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grib-card p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-tea-700 to-tea-500 text-white">
          <Stethoscope size={19} />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-black text-tea-950">Проверка подключений</h2>
          <p className="text-[0.76rem] font-semibold text-tea-900/55">
            Один клик: токен Twitch, права, релей чата, DonationAlerts, баллы канала и журнал событий.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !authed}
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.8rem] font-extrabold text-cream-50 transition hover:bg-tea-800 active:scale-95 disabled:opacity-50"
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Stethoscope size={15} />}
          {report ? "Проверить снова" : "Проверить всё"}
        </button>
      </div>

      {!authed && <p className="mt-3 rounded-xl bg-amber-400/12 px-3.5 py-2.5 text-[0.78rem] font-bold text-[#8a6208]">Войдите, чтобы запустить проверку.</p>}

      {error && <p className="mt-3 rounded-xl border border-berry/30 bg-berry/10 px-3.5 py-2.5 text-[0.78rem] font-bold text-berry">{error}</p>}

      {report && (
        <div className="mt-4">
          <p className={cn("text-[0.78rem] font-extrabold", report.ok ? "text-[#3f6b28]" : "text-berry")}>
            {report.ok
              ? "Все ключевые звенья на месте."
              : `Есть проблемы: ${report.checks.filter((c) => c.level === "fail").length}. Смотрите красные строки.`}
          </p>
          <ul className="mt-3 space-y-2">
            {report.checks.map((c) => {
              const tone = TONE[c.level];
              const Icon = tone.icon;
              return (
                <li key={c.id} className="rounded-xl border border-tea-700/12 bg-white/70 p-3">
                  <div className="flex items-start gap-2.5">
                    <Icon size={17} className={cn("mt-0.5 shrink-0", tone.className)} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[0.82rem] font-extrabold text-tea-950">
                        {c.label}
                        <span className={cn("rounded-full px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider", tone.badge)}>
                          {c.level === "ok" ? "ок" : c.level === "warn" ? "внимание" : "ошибка"}
                        </span>
                      </p>
                      <p className="mt-0.5 break-words text-[0.76rem] font-semibold text-tea-900/65">{c.detail}</p>
                      {c.hint && <p className="mt-1 text-[0.74rem] font-semibold text-tea-800/75">→ {c.hint}</p>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[0.68rem] font-semibold text-tea-900/40">
            Проверено {new Date(report.generatedAt).toLocaleString("ru-RU")}
          </p>
        </div>
      )}
    </div>
  );
}
