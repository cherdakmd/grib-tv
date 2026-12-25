import { Flag, Target, Trophy } from "lucide-react";
import { cn, formatNumber, GOAL_METRICS, type GoalDTO } from "@/lib/game";

/**
 * Прогресс эфирной цели. Один компонент на пульт, страницу целей и оверлей:
 * onDark — для банки/оверлея, светлый вариант — для карточек интерфейса.
 */
export default function GoalBar({
  goal,
  onDark = false,
  compact = false,
  className,
}: {
  goal: GoalDTO;
  onDark?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const meta = GOAL_METRICS[goal.metric];
  const done = goal.status === "done" || goal.value >= goal.target;
  const pct = done ? 100 : Math.max(1.5, goal.percent);

  return (
    <div
      className={cn(
        "rounded-2xl px-3 py-2",
        onDark ? "bg-white/[0.06] ring-1 ring-white/12" : "bg-cream-50/90 ring-1 ring-tea-700/12",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "grid h-6 w-6 shrink-0 place-items-center rounded-lg",
            done ? "bg-[#d8a53b]/20 text-[#a8791a]" : onDark ? "bg-white/10 text-cream-100" : "bg-tea-500/12 text-tea-700",
          )}
        >
          {done ? <Trophy size={13} /> : <Target size={13} />}
        </span>
        <p
          className={cn(
            "min-w-0 truncate text-[0.78rem] font-extrabold",
            onDark ? "text-cream-50" : "text-tea-950",
          )}
          title={meta.hint}
        >
          {goal.title}
        </p>
        <span
          className={cn(
            "ml-auto shrink-0 font-display text-[0.78rem] font-black tabular-nums",
            done ? "text-[#3f9e57]" : onDark ? "text-cream-100/85" : "text-tea-800",
          )}
        >
          {done ? "выполнено" : `${formatNumber(goal.value)} / ${formatNumber(goal.target)} ${meta.unit}`}
        </span>
      </div>

      <div
        className={cn("mt-1.5 h-2 overflow-hidden rounded-full", onDark ? "bg-black/35" : "bg-tea-700/12")}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(done ? 100 : goal.percent)}
        aria-label={`Цель: ${goal.title}`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{
            width: `${pct}%`,
            background: done ? "linear-gradient(90deg,#4f9e5a,#d8a53b)" : "linear-gradient(90deg,#b07a3a,#e0b355)",
          }}
        />
      </div>

      {!compact && goal.rewardText && (
        <p
          className={cn(
            "mt-1.5 flex items-center gap-1 text-[0.66rem] font-bold",
            onDark ? "text-cream-100/60" : "text-tea-800/55",
          )}
        >
          <Flag size={11} className="shrink-0" /> {goal.rewardText}
        </p>
      )}
    </div>
  );
}
