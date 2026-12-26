"use client";

import { Heart, Loader2, MoonStar, Play, Sparkles, Stethoscope, Sun, Candy, Droplets, HandHeart, CupSoda } from "lucide-react";
import { useEffect, useState } from "react";
import { chatterFor, cn, MOOD_META, type MushroomDTO } from "@/lib/game";

// Панель питомца: возраст, стадия, вылупление и четыре шкалы тамагочи.
// Кнопки работают без кулдаунов — это пульт владельца канала, а не чат.

export type CareAction = "feed" | "sugar" | "pet" | "play" | "wash" | "sleep" | "wake" | "heal";

const CARE_BUTTONS: Array<{ action: CareAction; label: string; icon: React.ReactNode; hint: string; tone: string }> = [
  { action: "feed", label: "Чай", icon: <CupSoda size={14} />, hint: "Подлить заварки", tone: "from-tea-500 to-tea-700" },
  { action: "sugar", label: "Сахар", icon: <Candy size={14} />, hint: "Лакомство", tone: "from-amber-400 to-amber-600" },
  { action: "pet", label: "Гладить", icon: <HandHeart size={14} />, hint: "Тёплое внимание", tone: "from-rose-400 to-rose-600" },
  { action: "play", label: "Играть", icon: <Play size={14} />, hint: "Настроение +, бодрость −", tone: "from-violet-400 to-violet-600" },
  { action: "wash", label: "Мыть", icon: <Droplets size={14} />, hint: "Смыть грязь", tone: "from-sky-400 to-sky-600" },
  { action: "heal", label: "Лечить", icon: <Stethoscope size={14} />, hint: "Снять токсичность и болезни", tone: "from-emerald-500 to-teal-700" },
];

function Bar({ label, value, tone, hint }: { label: string; value: number; tone: string; hint?: string }) {
  return (
    <div title={hint}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.62rem] font-black uppercase tracking-wider text-tea-800/55">{label}</span>
        <span className="font-display text-[0.72rem] font-black tabular-nums text-tea-950">{Math.round(value)}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-tea-950/10">
        <div
          className={cn("h-full rounded-full bg-gradient-to-r transition-all duration-700", tone)}
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export default function TamagotchiPanel({
  mushroom,
  onCare,
  busy,
}: {
  mushroom: MushroomDTO;
  onCare: (action: CareAction) => void;
  busy: string | null;
}) {
  const [talk, setTalk] = useState<{ text: string; emoji: string } | null>(null);

  // Питомец разговорчивый: реплика обновляется сама, без действий зрителей.
  useEffect(() => {
    const say = () => {
      const line = chatterFor(mushroom);
      setTalk({ text: line.text, emoji: line.emoji });
    };
    say();
    const t = setInterval(say, 22_000);
    return () => clearInterval(t);
  }, [mushroom]);

  const mood = MOOD_META[mushroom.mood];
  const isSpore = mushroom.stage === "spore" && !mushroom.hatchedAt;
  const sleeping = mushroom.sleeping;

  return (
    <div className="grib-card mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-leaf/80 to-tea-600 text-2xl">
          {isSpore ? "🥚" : mushroom.stage === "mythic" ? "👑" : mushroom.stage === "elder" ? "🎩" : "🍄"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-black leading-tight text-tea-950">
            {mushroom.name} <span className="text-[0.72rem] font-black uppercase tracking-wider text-tea-600">{mushroom.stage === "spore" ? "спора" : mushroom.lifePhase}</span>
          </p>
          <p className="mt-0.5 text-[0.74rem] font-semibold text-tea-900/55">
            {isSpore
              ? `Спора зреет: ${Math.round(mushroom.hatchProgress * 100)}%. Забота ускоряет вылупление.`
              : `Возраст ${mushroom.ageDays} дн · стадия «${mushroom.stage === "hatchling" ? "новорождённый" : mushroom.stage === "baby" ? "малыш" : mushroom.stage === "young" ? "юный гриб" : mushroom.stage === "mature" ? "зрелый SCOBY" : mushroom.stage === "elder" ? "старожил" : "мифический"}» · ${MOOD_META[mushroom.mood].label.toLowerCase()}`}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-[0.62rem] font-black uppercase tracking-wider",
            sleeping ? "bg-indigo-400/20 text-indigo-800" : mood.tone === "#3f9e57" ? "bg-leaf/15 text-[#3f6b28]" : "bg-amber-400/20 text-[#8a6208]",
          )}
        >
          {sleeping ? "спит" : mood.label}
        </span>
      </div>

      {talk && (
        <p className="mt-3 rounded-xl bg-cream-100/80 px-3 py-2 text-[0.8rem] font-bold italic leading-snug text-tea-900/75 ring-1 ring-tea-700/10">
          <span aria-hidden className="mr-1 not-italic">{talk.emoji}</span>
          «{talk.text}»
        </p>
      )}

      {isSpore && (
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-tea-950/10 ring-1 ring-tea-950/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-leaf"
            style={{ width: `${Math.round(mushroom.hatchProgress * 100)}%` }}
          />
        </div>
      )}

      {mushroom.ailments.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {mushroom.ailments.map((a) => (
            <span
              key={a.id}
              title={a.hint}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.66rem] font-black uppercase tracking-wider",
                a.severity >= 3 ? "bg-berry/15 text-berry" : "bg-amber-400/20 text-[#8a6208]",
              )}
            >
              <span aria-hidden>{a.emoji}</span>
              {a.label}
              <span className="rounded-full bg-black/10 px-1.5 text-[0.58rem]">−{a.severity * 1}% здоровья</span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Bar label="Сытость" value={mushroom.satiety} tone="from-amber-400 to-amber-600" hint="Сахар в банке — кормите чаем и сахаром" />
        <Bar label="Чистота" value={mushroom.cleanliness} tone="from-sky-400 to-sky-600" hint="Грязь копится сама, смывается кнопкой «Мыть»" />
        <Bar label="Бодрость" value={mushroom.energy} tone="from-lime-400 to-lime-600" hint="Тратится, пока гриб бодрствует. Сон восстанавливает" />
        <Bar label="Настроение" value={mushroom.happiness} tone="from-rose-400 to-rose-600" hint="Растёт от внимания, падает от грязи и токсичности" />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {CARE_BUTTONS.map((b) => (
          <button
            key={b.action}
            type="button"
            onClick={() => onCare(b.action)}
            disabled={busy !== null}
            title={b.hint}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-br px-2.5 py-2 text-[0.7rem] font-extrabold text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-50",
              b.tone,
            )}
          >
            {busy === b.action ? <Loader2 size={14} className="animate-spin" /> : b.icon}
            {b.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onCare(sleeping ? "wake" : "sleep")}
          disabled={busy !== null}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[0.7rem] font-extrabold text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-50",
            sleeping ? "bg-gradient-to-br from-amber-400 to-amber-600" : "bg-gradient-to-br from-indigo-400 to-indigo-600",
          )}
        >
          {busy === "sleep" || busy === "wake" ? <Loader2 size={14} className="animate-spin" /> : sleeping ? <Sun size={14} /> : <MoonStar size={14} />}
          {sleeping ? "Разбудить" : "Спать"}
        </button>
        <span className="ml-auto inline-flex items-center gap-1.5 self-center text-[0.66rem] font-bold text-tea-900/45">
          {sleeping ? <MoonStar size={12} /> : <Heart size={12} />}
          {sleeping ? "во сне гриб растёт быстрее" : "забота ускоряет рост"}
          <Sparkles size={12} className="text-amber-500" />
        </span>
      </div>
    </div>
  );
}
