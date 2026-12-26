"use client";

import { useMemo } from "react";
import { cn } from "@/lib/game";
import { particleLayout, type TankReaction } from "@/lib/reactions";

// ===========================================================================
// TankReactions — слой частиц поверх банки.
//
// Компонент не знает про сеть и звук: ему дают готовую реакцию и «runId»
// (id события). При смене runId React пересоздаёт слой и CSS-анимации
// проигрываются заново — вспышка никогда не «залипает».
// ===========================================================================

const PARTICLE_GLYPH: Record<string, string> = {
  bubble: "",
  heart: "♥",
  note: "♪",
  coin: "₽",
  spark: "✦",
  steam: "",
  sugar: "•",
  zzz: "z",
  flake: "✳",
  drop: "",
};

export default function TankReactions({
  reaction,
  runId,
  className,
}: {
  reaction: TankReaction | null;
  runId?: string | number;
  className?: string;
}) {
  const layout = useMemo(() => (reaction ? particleLayout(reaction.particles, 9) : []), [reaction]);
  if (!reaction) return null;

  return (
    <div
      key={`${reaction.code}-${runId ?? ""}`}
      className={cn("pointer-events-none absolute inset-0 z-20 overflow-hidden", className)}
      aria-hidden
    >
      {/* мягкая вспышка вокруг банки */}
      <span
        className="react-flash absolute inset-0 rounded-[2rem]"
        style={{
          background: `radial-gradient(circle at 50% 55%, ${reaction.color}44 0%, ${reaction.color}00 62%)`,
          animationDuration: `${reaction.ms}ms`,
        }}
      />

      {layout.map((p, i) => {
        const glyph = PARTICLE_GLYPH[reaction.particles] ?? "";
        return (
          <span
            key={`${reaction.particles}-${i}`}
            className={cn("react-particle", `react-${reaction.particles}`)}
            style={{
              left: `${p.left}%`,
              animationDelay: `${p.delay}ms`,
              animationDuration: `${Math.round(reaction.ms * 0.72)}ms`,
              ["--drift" as string]: `${p.drift}px`,
              ["--tint" as string]: reaction.color,
              transform: `scale(${p.scale})`,
            }}
          >
            {glyph}
          </span>
        );
      })}

      {/* эмодзи-акценты: два-три символа, всплывают выше частиц */}
      {reaction.emoji.slice(0, 3).map((emoji, i) => (
        <span
          key={`emoji-${i}`}
          className="react-emoji absolute text-xl drop-shadow"
          style={{
            left: `${28 + i * 20}%`,
            animationDelay: `${140 + i * 120}ms`,
            animationDuration: `${Math.round(reaction.ms * 0.85)}ms`,
          }}
        >
          {emoji}
        </span>
      ))}
    </div>
  );
}
