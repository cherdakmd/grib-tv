import { JAR_SHAPES, TEA_TYPES, stageForGrowth, stageMeta } from "@/lib/game";
import MushroomTank from "./MushroomTank";

const STAGES = [
  { label: "Спора", growth: 0, age: 0, volume: 1300, spore: true, hatch: 0.55, tone: "cream" },
  { label: "Новорождённый", growth: 4, age: 1, volume: 1300, spore: false, hatch: 1, tone: "cream" },
  { label: "Малыш", growth: 14, age: 2, volume: 1400, spore: false, hatch: 1, tone: "cream" },
  { label: "Юный", growth: 32, age: 4, volume: 1450, spore: false, hatch: 1, tone: "honey" },
  { label: "Зрелый", growth: 58, age: 9, volume: 1500, spore: false, hatch: 1, tone: "cream" },
  { label: "Старожил", growth: 82, age: 22, volume: 1550, spore: false, hatch: 1, tone: "peach" },
] as const;

const JARS = [
  { jar: "classic", tea: "black", growth: 60, tone: "cream" },
  { jar: "tall", tea: "green", growth: 55, tone: "mint" },
  { jar: "round", tea: "oolong", growth: 62, tone: "honey" },
  { jar: "flask", tea: "hibiscus", growth: 48, tone: "lilac" },
  { jar: "pot", tea: "herbal", growth: 66, tone: "peach" },
] as const;

export default function TankGallery() {
  return (
    <div className="mt-14 space-y-14">
      <section id="stages">
        <h2 className="font-display text-2xl font-black text-tea-900">Как растёт гриб</h2>
        <p className="mt-2 max-w-2xl text-sm font-semibold text-tea-700/90">
          От споры на поверхности чая до массивного слоистого «блина», который заполняет всю банку.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {STAGES.map((s) => {
            const stage = stageForGrowth(s.growth, !s.spore);
            return (
              <figure key={s.label} className="rounded-3xl bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04] px-2 pb-3 pt-4 text-center ring-1 ring-tea-950/40">
                <MushroomTank
                  lite
                  name={s.label}
                  teaType="black"
                  liquidColor={TEA_TYPES.black.liquid}
                  growth={s.growth}
                  happiness={78}
                  stage={stage}
                  mutation={0}
                  look={{ scobyTone: s.tone, eyeStyle: "none", tagline: "" }}
                  volumeMl={s.volume}
                  ageDays={s.age}
                  hatchProgress={s.spore ? s.hatch : 1}
                  className="h-auto w-full"
                />
                <figcaption className="mt-1 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-tea-200/90">
                  {stageMeta(stage).emoji} {s.label} · {s.growth}%
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>

      <section id="jars">
        <h2 className="font-display text-2xl font-black text-tea-900">Сосуды и сорта чая</h2>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {JARS.map((j) => (
            <figure key={j.jar} className="rounded-3xl bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04] px-2 pb-3 pt-4 text-center ring-1 ring-tea-950/40">
              <MushroomTank
                lite
                name={JAR_SHAPES[j.jar].label.split(" ")[0]}
                teaType={j.tea}
                liquidColor={TEA_TYPES[j.tea].liquid}
                growth={j.growth}
                happiness={80}
                stage={stageForGrowth(j.growth)}
                mutation={0}
                look={{ jarShape: j.jar, scobyTone: j.tone, eyeStyle: "none", tagline: "" }}
                volumeMl={1500}
                ageDays={8}
                className="h-auto w-full"
              />
              <figcaption className="mt-1 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-tea-200/90">
                {JAR_SHAPES[j.jar].label} · {TEA_TYPES[j.tea].label}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    </div>
  );
}
