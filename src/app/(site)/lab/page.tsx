import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import TankLab, { LAB_DEFAULTS, type LabState } from "@/components/TankLab";
import TankGallery from "@/components/TankGallery";

export const metadata: Metadata = {
  title: "Лаборатория гриба — Гриб.TV",
  description: "Живая банка с чайным грибом: меняйте рост, чай, болезни и смотрите, как SCOBY растёт и реагирует.",
};

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const num = (v: string | string[] | undefined, fallback: number) => {
  const n = Number(one(v));
  return Number.isFinite(n) && one(v) !== undefined && one(v) !== "" ? n : fallback;
};

// Параметры в адресе позволяют делиться состоянием банки: /lab?growth=80&jar=round&ails=mold
export default async function LabPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  const initial: Partial<LabState> = {
    growth: num(q.growth, LAB_DEFAULTS.growth),
    volume: num(q.volume, LAB_DEFAULTS.volume),
    happiness: num(q.happy, LAB_DEFAULTS.happiness),
    cleanliness: num(q.clean, LAB_DEFAULTS.cleanliness),
    fermentation: num(q.ferment, LAB_DEFAULTS.fermentation),
    fizz: num(q.fizz, LAB_DEFAULTS.fizz),
    ageDays: num(q.age, LAB_DEFAULTS.ageDays),
    mutation: num(q.mut, LAB_DEFAULTS.mutation),
    hatch: num(q.hatch, LAB_DEFAULTS.hatch),
    tea: one(q.tea) ?? LAB_DEFAULTS.tea,
    jar: one(q.jar) ?? LAB_DEFAULTS.jar,
    tone: one(q.tone) ?? LAB_DEFAULTS.tone,
    eyes: one(q.eyes) ?? LAB_DEFAULTS.eyes,
    accessory: one(q.acc) ?? LAB_DEFAULTS.accessory,
    pattern: one(q.pattern) ?? LAB_DEFAULTS.pattern,
    sleeping: one(q.sleep) === "1",
    spore: one(q.spore) === "1",
    ailments: (one(q.ails) ?? "").split(",").filter(Boolean),
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-20 pt-10 sm:px-6">
      <header className="mb-8 max-w-2xl">
        <p className="inline-flex items-center gap-2 rounded-full bg-tea-500/12 px-3 py-1 text-[0.7rem] font-black uppercase tracking-[0.18em] text-tea-700 ring-1 ring-tea-500/25">
          <FlaskConical size={14} /> Лаборатория
        </p>
        <h1 className="mt-3 font-display text-3xl font-black leading-tight text-tea-900 sm:text-4xl">Живой чайный гриб в банке</h1>
        <p className="mt-3 text-[0.95rem] font-semibold leading-relaxed text-tea-700/90">
          SCOBY растёт слоями, тянет дрожжевые нити, пузырится углекислотой и реагирует на заботу. Двигайте ползунки, меняйте банку и чай,
          вызывайте болезни — и смотрите, как гриб ведёт себя на каждой стадии.
        </p>
      </header>
      <TankLab initial={initial} />
      <TankGallery />
    </div>
  );
}
