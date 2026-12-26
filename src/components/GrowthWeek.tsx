import { cn, type GrowthDay } from "@/lib/game";

// ===========================================================================
// GrowthWeek — посуточная сводка роста: столбики за неделю.
//
// Считается из того же журнала роста, что и график, поэтому «лучший день» —
// это реальный прирост за сутки, а не среднее по красивой формуле. Дни, которые
// журнал покрывает не полностью (первый день истории и сегодняшний), честно
// помечены: столбик делается полосатым.
// ===========================================================================

export default function GrowthWeek({ days, className }: { days: GrowthDay[]; className?: string }) {
  if (days.length === 0) {
    return (
      <p
        className={cn(
          "rounded-2xl border border-dashed border-tea-700/20 bg-cream-50/60 px-4 py-5 text-center text-[0.82rem] font-semibold text-tea-800/55",
          className,
        )}
      >
        Сводка появится, когда в журнале будут точки за сутки: сейчас их слишком мало.
      </p>
    );
  }

  const best = days.reduce<GrowthDay | null>((acc, d) => (!acc || d.delta > acc.delta ? d : acc), null);
  const max = Math.max(1, ...days.map((d) => d.delta));

  return (
    <div className={className}>
      <div className="flex items-end gap-1.5 sm:gap-2.5" role="img" aria-label="Прирост роста по дням">
        {days.map((day) => {
          const isBest = Boolean(best && best.delta > 0 && day.date === best.date);
          const height = day.delta <= 0 ? 4 : Math.max(8, Math.round((day.delta / max) * 96));
          return (
            <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span
                className={cn(
                  "font-mono text-[0.62rem] font-black tabular-nums",
                  isBest ? "text-[#3f6b28]" : day.delta > 0 ? "text-tea-800/70" : "text-tea-800/35",
                )}
              >
                {day.delta > 0 ? `+${day.delta}` : "0"}
              </span>
              <div className="flex h-[104px] w-full items-end justify-center">
                <div
                  className={cn(
                    "w-full max-w-[42px] rounded-t-md transition-[height] duration-500",
                    isBest
                      ? "bg-gradient-to-b from-leaf to-[#3f6b28]"
                      : day.delta > 0
                        ? "bg-tea-600/45"
                        : "bg-tea-700/15",
                    day.partial &&
                      "bg-[repeating-linear-gradient(135deg,rgba(63,107,40,0.35)_0_6px,rgba(63,107,40,0.12)_6px_12px)]",
                  )}
                  style={{ height }}
                  title={`${day.date}: ${day.delta > 0 ? `+${day.delta}%` : "без прироста"}${day.partial ? " (день неполный)" : ""}`}
                />
              </div>
              <span
                className={cn(
                  "text-[0.64rem] font-black uppercase tracking-wide",
                  day.today ? "text-tea-950" : "text-tea-800/55",
                )}
              >
                {day.weekday}
              </span>
              <span className="font-mono text-[0.56rem] font-bold tabular-nums text-tea-800/35">
                {day.date.slice(8, 10)}.{day.date.slice(5, 7)}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[0.64rem] font-semibold leading-relaxed text-tea-800/45">
        Полосатые столбики — неполные дни: первый день журнала и сегодняшний, он ещё идёт.
      </p>
    </div>
  );
}
