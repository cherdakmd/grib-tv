import Link from "next/link";
import { Crown, Heart, Target } from "lucide-react";
import { cn, formatAmount, type DonationStatsDTO } from "@/lib/game";

/**
 * Donation goal progress + the top-donor leaderboard. Rendered on the home
 * page and inside the simulator's donate tab.
 */
export default function DonationGoalCard({
  stats,
  compact = false,
  className,
}: {
  stats: DonationStatsDTO;
  compact?: boolean;
  className?: string;
}) {
  const { goal, topDonors } = stats;
  const hasGoal = goal.target > 0;
  const pct = hasGoal ? Math.min(100, goal.percent) : 0;
  const left = Math.max(0, goal.target - goal.raised);

  // В компактном виде (вкладка «Донаты» в пульте) карточка без цели не нужна:
  // над ней уже висит активная цель эфира из /goals, и «цель не задана» под ней
  // выглядит как противоречие.
  if (compact && !hasGoal) return null;

  return (
    <div className={cn("grib-card p-4 sm:p-5", className)}>
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-donate/12 text-donate-deep">
          <Target size={16} />
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[0.95rem] font-black text-tea-950">
            {hasGoal ? goal.title : "Донаты эфира"}
          </p>
          <p className="text-[0.68rem] font-bold text-tea-800/60">
            {hasGoal
              ? `${formatAmount(goal.raised)} из ${formatAmount(goal.target)} · осталось ${formatAmount(left)}`
              : "Цель по донатам не задана — её можно включить в настройках интеграций."}
          </p>
        </div>
        {hasGoal && (
          <span className={cn("ml-auto shrink-0 font-display text-lg font-black", pct >= 100 ? "text-tea-600" : "text-donate")}>
            {pct >= 100 ? "цель!" : `${Math.round(pct)}%`}
          </span>
        )}
      </div>

      {hasGoal && (
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-donate/12" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div
            className="h-full rounded-full bg-gradient-to-r from-donate-deep via-donate to-[#ffb15c] transition-[width] duration-700"
            style={{ width: `${Math.max(2, pct)}%` }}
          />
        </div>
      )}

      <div className="mt-3">
        <p className="flex items-center gap-1.5 text-[0.64rem] font-black uppercase tracking-[0.18em] text-tea-800/55">
          <Crown size={12} className="text-[#d8a53b]" /> Топ донатеров
        </p>
        <ul className={cn("mt-1.5 flex flex-col gap-1", compact && "max-h-[132px] overflow-y-auto chat-scroll pr-1")}>
          {topDonors.length === 0 && (
            <li className="rounded-xl border border-dashed border-tea-700/20 px-3 py-2.5 text-center text-[0.72rem] font-bold text-tea-800/50">
              Пока никто не донатил — трон свободен.
            </li>
          )}
          {topDonors.map((donor, i) => (
            <li
              key={`${donor.name}-${i}`}
              className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10"
            >
              <span
                className={cn(
                  "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[0.62rem] font-black",
                  i === 0 ? "bg-[#d8a53b] text-white" : "bg-tea-700/12 text-tea-800",
                )}
              >
                {i + 1}
              </span>
              <span className="truncate text-[0.78rem] font-extrabold text-tea-950">{donor.name}</span>
              <span className="ml-auto shrink-0 font-display text-[0.78rem] font-black text-donate-deep">
                {formatAmount(donor.total, donor.currency)}
              </span>
              <Heart size={11} className="shrink-0 fill-donate/25 text-donate/60" />
            </li>
          ))}
        </ul>
        {!compact && (
          <Link
            href="/history"
            className="mt-2 inline-block text-[0.7rem] font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-2 hover:text-tea-600"
          >
            Вся история донатов →
          </Link>
        )}
      </div>
    </div>
  );
}
