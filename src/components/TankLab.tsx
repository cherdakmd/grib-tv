"use client";

import { useState } from "react";
import {
  ACCESSORIES,
  DEFAULT_EFFECTS,
  EYE_STYLES,
  JAR_SHAPES,
  PATTERNS,
  SCOBY_TONES,
  TEA_TYPES,
  cn,
  stageForGrowth,
} from "@/lib/game";
import MushroomTank from "./MushroomTank";
import type { TankFxEvent } from "./tank/fx-kinds";

export type LabState = {
  name: string;
  growth: number;
  volume: number;
  happiness: number;
  cleanliness: number;
  fermentation: number;
  fizz: number;
  ageDays: number;
  tea: string;
  jar: string;
  tone: string;
  eyes: string;
  accessory: string;
  pattern: string;
  mutation: number;
  sleeping: boolean;
  spore: boolean;
  hatch: number;
  ailments: string[];
  tagline: string;
};

export const LAB_DEFAULTS: LabState = {
  name: "Бабуля",
  growth: 54,
  volume: 1500,
  happiness: 80,
  cleanliness: 85,
  fermentation: 60,
  fizz: 6,
  ageDays: 9,
  tea: "black",
  jar: "classic",
  tone: "cream",
  eyes: "none",
  accessory: "none",
  pattern: "plain",
  mutation: 0,
  sleeping: false,
  spore: false,
  hatch: 0.4,
  ailments: [],
  tagline: "Бабушка всех SCOBY",
};

const GROW_PRESETS = [
  { label: "Спора", patch: { spore: true, growth: 0, ageDays: 0 } },
  { label: "Малыш", patch: { spore: false, growth: 8, ageDays: 1 } },
  { label: "Юный", patch: { spore: false, growth: 28, ageDays: 3 } },
  { label: "Зрелый", patch: { spore: false, growth: 55, ageDays: 9 } },
  { label: "Старожил", patch: { spore: false, growth: 78, ageDays: 20 } },
  { label: "Мифический", patch: { spore: false, growth: 100, ageDays: 40, mutation: 3 } },
] satisfies Array<{ label: string; patch: Partial<LabState> }>;

const AILMENTS = [
  { id: "mold", label: "Плесень" },
  { id: "sour", label: "Кислинка" },
  { id: "dry", label: "Пересыхание" },
];

const FX_BUTTONS = DEFAULT_EFFECTS.filter((e) => e.source === "free").map((e) => ({ code: e.code, label: e.label }));

function Slider({ label, value, min, max, step = 1, onChange, suffix = "" }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[0.7rem] font-extrabold uppercase tracking-[0.12em] text-tea-700">
        {label}
        <span className="tabular-nums text-tea-900">
          {Math.round(value * 100) / 100}
          {suffix}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#c9852f]" />
    </label>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-[0.7rem] font-extrabold uppercase tracking-[0.12em] text-tea-700">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-tea-200 bg-white px-3 py-2 text-sm font-bold text-tea-900 outline-none focus:border-tea-400"
      >
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

const stamp = () => Date.now();

export default function TankLab({ initial }: { initial?: Partial<LabState> }) {
  const [s, setS] = useState<LabState>({ ...LAB_DEFAULTS, ...initial });
  const [fx, setFx] = useState<TankFxEvent | null>(null);
  const set = <K extends keyof LabState>(k: K, v: LabState[K]) => setS((p) => ({ ...p, [k]: v }));
  const stage = stageForGrowth(s.growth, !s.spore);
  const liquid = TEA_TYPES[s.tea]?.liquid ?? "#c07a2c";

  const fire = (code: string, amount?: number) => setFx({ code, nonce: stamp(), amount: amount ?? null });
  const toggleAilment = (id: string) => set("ailments", s.ailments.includes(id) ? s.ailments.filter((a) => a !== id) : [...s.ailments, id]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="relative overflow-hidden rounded-[2rem] border border-tea-950/60 shadow-[0_40px_90px_-40px_rgba(36,18,6,0.85)]">
        <div className="absolute inset-0 bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04]" />
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-tea-400/25 blur-3xl" />
        <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-300/10 blur-3xl" />
        <div className="relative px-4 pb-6 pt-8">
          <MushroomTank
            name={s.name}
            teaType={s.tea}
            liquidColor={liquid}
            growth={s.growth}
            happiness={s.happiness}
            stage={stage}
            mutation={s.mutation}
            look={{ tagline: s.tagline, jarShape: s.jar, scobyTone: s.tone, eyeStyle: s.eyes, accessory: s.accessory, pattern: s.pattern, fizz: s.fizz }}
            volumeMl={s.volume}
            cleanliness={s.cleanliness}
            sleeping={s.sleeping}
            hatchProgress={s.spore ? s.hatch : 1}
            ageDays={s.ageDays}
            ailments={s.ailments}
            fermentation={s.fermentation}
            fx={fx}
            className="mx-auto h-auto w-full max-w-[440px] drop-shadow-[0_30px_40px_rgba(0,0,0,0.45)]"
          />
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {FX_BUTTONS.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => fire(b.code)}
                className="rounded-full bg-white/10 px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-100 ring-1 ring-white/15 transition hover:bg-white/20"
              >
                {b.label}
              </button>
            ))}
            <button type="button" onClick={() => fire("mythic_mutate", 1500)} className="rounded-full bg-[#7b3ff2]/40 px-3 py-1.5 text-[0.7rem] font-extrabold text-white ring-1 ring-white/20 transition hover:bg-[#7b3ff2]/60">
              ✨ Мутация
            </button>
            <button type="button" onClick={() => fire("donation_boost", 300)} className="rounded-full bg-donate/40 px-3 py-1.5 text-[0.7rem] font-extrabold text-white ring-1 ring-white/20 transition hover:bg-donate/60">
              💛 Донат
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-[2rem] border border-tea-200/70 bg-white/70 p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap gap-1.5">
          {GROW_PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => setS((prev) => ({ ...prev, mutation: 0, ...p.patch }))} className="rounded-full bg-tea-100 px-3 py-1.5 text-xs font-extrabold text-tea-800 ring-1 ring-tea-200 transition hover:bg-tea-200">
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Slider label="Рост SCOBY" value={s.growth} min={0} max={100} suffix="%" onChange={(v) => set("growth", v)} />
          <Slider label="Объём чая" value={s.volume} min={300} max={2000} step={50} suffix=" мл" onChange={(v) => set("volume", v)} />
          <Slider label="Настроение" value={s.happiness} min={0} max={100} onChange={(v) => set("happiness", v)} />
          <Slider label="Чистота" value={s.cleanliness} min={0} max={100} onChange={(v) => set("cleanliness", v)} />
          <Slider label="Брожение" value={s.fermentation} min={0} max={100} onChange={(v) => set("fermentation", v)} />
          <Slider label="Газировка" value={s.fizz} min={1} max={10} onChange={(v) => set("fizz", v)} />
          <Slider label="Возраст" value={s.ageDays} min={0} max={60} suffix=" дн" onChange={(v) => set("ageDays", v)} />
          <Slider label="Мутации" value={s.mutation} min={0} max={6} onChange={(v) => set("mutation", v)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Чай" value={s.tea} options={Object.entries(TEA_TYPES).map(([k, v]) => [k, v.label])} onChange={(v) => set("tea", v)} />
          <Select label="Банка" value={s.jar} options={Object.entries(JAR_SHAPES).map(([k, v]) => [k, v.label])} onChange={(v) => set("jar", v)} />
          <Select label="Оттенок SCOBY" value={s.tone} options={Object.entries(SCOBY_TONES).map(([k, v]) => [k, v.label])} onChange={(v) => set("tone", v)} />
          <Select label="Глаза" value={s.eyes} options={Object.entries(EYE_STYLES).map(([k, v]) => [k, v.label])} onChange={(v) => set("eyes", v)} />
          <Select label="Аксессуар" value={s.accessory} options={Object.entries(ACCESSORIES).map(([k, v]) => [k, v.label])} onChange={(v) => set("accessory", v)} />
          <Select label="Узор" value={s.pattern} options={Object.entries(PATTERNS).map(([k, v]) => [k, v.label])} onChange={(v) => set("pattern", v)} />
        </div>
        {s.spore && <Slider label="Вылупление" value={s.hatch} min={0} max={0.99} step={0.01} onChange={(v) => set("hatch", v)} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => set("sleeping", !s.sleeping)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-extrabold ring-1 transition", s.sleeping ? "bg-[#2f3f8f] text-white ring-[#2f3f8f]" : "bg-white text-tea-800 ring-tea-200 hover:bg-tea-50")}>
            🌙 Спит
          </button>
          <button type="button" onClick={() => set("spore", !s.spore)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-extrabold ring-1 transition", s.spore ? "bg-tea-600 text-white ring-tea-600" : "bg-white text-tea-800 ring-tea-200 hover:bg-tea-50")}>
            🥚 Спора
          </button>
          {AILMENTS.map((a) => (
            <button key={a.id} type="button" onClick={() => toggleAilment(a.id)} className={cn("rounded-full px-3.5 py-1.5 text-xs font-extrabold ring-1 transition", s.ailments.includes(a.id) ? "bg-[#c0443a] text-white ring-[#c0443a]" : "bg-white text-tea-800 ring-tea-200 hover:bg-tea-50")}>
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
