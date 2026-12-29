import { AlertTriangle, Droplets } from "lucide-react";
import { cn, MOOD_META, TOXIC_AT, type Mood } from "@/lib/game";

/**
 * Toxicity 0..100 with the mushroom's current mood. Turns red and starts
 * nagging the chat once the culture is properly sour.
 */
export default function ToxicityMeter({
  value,
  mood,
  className,
  light = false,
}: {
  value: number;
  mood: Mood;
  className?: string;
  light?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const meta = MOOD_META[mood];
  const toxic = pct >= TOXIC_AT;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-2 text-[0.68rem] font-black uppercase tracking-[0.16em]">
        <span className={cn(light ? "text-cream-100/80" : "text-tea-800/70")}>Токсичность</span>
        <span className={cn("ml-auto tabular-nums", toxic ? "text-[#e04a3a]" : light ? "text-cream-100" : "text-tea-950")}>
          {pct}%
        </span>
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.62rem] normal-case tracking-normal"
          style={{ background: `${meta.tone}22`, color: meta.tone }}
          title={meta.hint}
        >
          {meta.emoji} {meta.label}
        </span>
      </div>
      <div
        className={cn("relative h-2.5 overflow-hidden rounded-full", light ? "bg-white/15" : "bg-tea-700/15")}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Токсичность гриба"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
          style={{
            width: `${pct}%`,
            background: toxic
              ? "linear-gradient(90deg,#8aa63c,#e04a3a)"
              : "linear-gradient(90deg,#4f9e5a,#d8a53b)",
          }}
        />
        <div className="absolute inset-y-0 left-[60%] w-px bg-white/50" aria-hidden />
      </div>
      {toxic && (
        <p
          className={cn(
            "flex items-center gap-1.5 text-[0.68rem] font-bold leading-snug",
            light ? "text-[#ffb59c]" : "text-berry",
          )}
        >
          <AlertTriangle size={12} className="shrink-0" />
          Гриб прокис и ругается. Спасают кнопки <span className="font-black">«Промыть»</span> и{" "}
          <span className="font-black">«Помириться»</span> в пульте (или донат-реанимация от 700 ₽)
          <Droplets size={12} className="shrink-0" />
        </p>
      )}
    </div>
  );
}
