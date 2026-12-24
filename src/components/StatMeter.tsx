import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/game";

type Tone = "health" | "growth" | "happy" | "ferment";

const TONE_STYLES: Record<Tone, { iconWrap: string; bar: string }> = {
  health: {
    iconWrap: "bg-[#9bd15f]/15 text-[#a9e06b]",
    bar: "bg-gradient-to-r from-[#4e7d33] via-[#6fae45] to-[#a9e06b]",
  },
  growth: {
    iconWrap: "bg-tea-300/15 text-tea-200",
    bar: "bg-gradient-to-r from-tea-700 via-tea-500 to-tea-300",
  },
  happy: {
    iconWrap: "bg-[#ffd166]/15 text-[#ffd166]",
    bar: "bg-gradient-to-r from-[#e8890c] via-[#f2a93b] to-[#ffd166]",
  },
  ferment: {
    iconWrap: "bg-twitch/25 text-[#cdb8ff]",
    bar: "bg-gradient-to-r from-twitch-deep via-twitch to-[#bda0ff]",
  },
};

export default function StatMeter({
  icon: Icon,
  label,
  value,
  tone,
  display,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: Tone;
  display?: string;
}) {
  const t = TONE_STYLES[tone];
  const v = Math.round(Math.max(0, Math.min(100, value)));
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm transition-colors hover:bg-white/[0.09]">
      <div className="flex items-center gap-2">
        <span className={cn("grid h-7 w-7 place-items-center rounded-lg", t.iconWrap)}>
          <Icon size={15} strokeWidth={2.5} />
        </span>
        <span className="text-[0.66rem] font-extrabold uppercase tracking-[0.14em] text-cream-100/70">{label}</span>
        <span className="ml-auto font-display text-sm font-extrabold tabular-nums text-cream-50">
          {display ?? v}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30">
        <div className={cn("meter-fill h-full rounded-full", t.bar)} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
