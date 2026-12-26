import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Pencil, Plus, ShieldQuestion, Sparkles } from "lucide-react";
import { db } from "@/db";
import { influenceEvents, mushrooms } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { cn, formatAmount, stageMeta, TEA_TYPES } from "@/lib/game";
import MushroomTank from "@/components/MushroomTank";
import { ailmentsOf, petVitalsOf } from "@/lib/game";
import { ActiveToggle, DeleteButton } from "@/components/controls";
import Reveal from "@/components/Reveal";

export const metadata: Metadata = { title: "Мои грибы" };
export const dynamic = "force-dynamic";

function MiniBar({ label, value, bar }: { label: string; value: number; bar: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[0.62rem] font-black uppercase tracking-wider text-tea-800/60">
        <span>{label}</span>
        <span className="tabular-nums text-tea-900">{Math.round(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-tea-900/10">
        <div className={cn("meter-fill h-full rounded-full", bar)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

export default async function MushroomsPage() {
  await ensureSeed();
  const session = await getSession();

  const rows = await db.select().from(mushrooms).orderBy(desc(mushrooms.isActive), desc(mushrooms.createdAt));
  const [agg] = await db
    .select({
      events: sql<number>`count(*)::int`,
      donated: sql<number>`coalesce(sum(${influenceEvents.amount}), 0)::float`,
    })
    .from(influenceEvents);
  const [healthAgg] = await db
    .select({ avgHealth: sql<number>`coalesce(round(avg(${mushrooms.health})), 0)::int` })
    .from(mushrooms);

  const active = rows.find((m) => m.isActive) ?? rows[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      {/* heading */}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Культуры в банках</p>
          <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">Мои чайные грибы</h1>
          <p className="mt-3 max-w-xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
            Коллекция SCOBY для стрима. Создавай культуры, меняй чай и характер, выводи гриба в эфир и удаляй отжившие банки.
          </p>
        </div>
        {session ? (
          <Link
            href="/mushrooms/new"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99]"
          >
            <Plus size={18} strokeWidth={3} /> Новый гриб
          </Link>
        ) : (
          <Link
            href="/login?next=/mushrooms/new"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-tea-950 px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800 active:scale-[0.99]"
          >
            <ShieldQuestion size={18} /> Войти для управления
          </Link>
        )}
      </div>

      {/* stats */}
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Грибов в коллекции", value: String(rows.length), icon: "🍄" },
          { label: "В эфире", value: active?.name ?? "—", icon: "📡" },
          { label: "Среднее здоровье", value: `${healthAgg?.avgHealth ?? 0}/100`, icon: "❤️" },
          { label: "Донатов через эфир", value: formatAmount(agg?.donated ?? 0), icon: "💸" },
        ].map((s, i) => (
          <Reveal key={s.label} delay={i * 70}>
            <div className="grib-card flex items-center gap-3 px-5 py-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-tea-500/12 text-xl">{s.icon}</span>
              <div className="min-w-0">
                <p className="truncate font-display text-[1.05rem] font-black text-tea-950">{s.value}</p>
                <p className="text-[0.66rem] font-extrabold uppercase tracking-wide text-tea-800/55">{s.label}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>

      {/* grid */}
      {rows.length === 0 ? (
        <div className="grib-card mt-10 flex flex-col items-center gap-4 px-6 py-20 text-center">
          <Sparkles size={40} className="text-tea-400" />
          <h2 className="font-display text-xl font-black text-tea-950">Пока ни одного гриба</h2>
          <p className="max-w-sm text-sm font-semibold text-tea-900/60">Самое время вырастить первую культуру — это займёт минуту.</p>
          <Link href="/mushrooms/new" className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-tea-600 px-6 py-3 font-display text-sm font-black uppercase text-white transition hover:bg-tea-500">
            <Plus size={17} /> Создать гриба
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((m, i) => {
            const st = stageMeta(m.stage);
            return (
              <Reveal key={m.id} delay={(i % 3) * 90}>
                <article
                  className={cn(
                    "group relative flex h-full flex-col overflow-hidden rounded-[1.8rem] border bg-white/80 shadow-card backdrop-blur transition-all duration-300 hover:-translate-y-1.5 hover:shadow-soft",
                    m.isActive ? "border-leaf/40 ring-2 ring-leaf/25" : "border-tea-700/10 hover:border-tea-400/40",
                  )}
                >
                  {m.isActive && (
                    <span className="absolute left-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full bg-leaf px-3 py-1 text-[0.6rem] font-black uppercase tracking-[0.16em] text-white shadow-lg">
                      <span className="live-dot h-1.5 w-1.5 rounded-full bg-white" /> В эфире
                    </span>
                  )}
                  <Link href={`/mushrooms/${m.id}`} className="relative block bg-gradient-to-b from-cream-100/80 to-transparent px-6 pt-5" aria-label={`Открыть гриб ${m.name}`}>
                    <MushroomTank
                      lite
                      name={m.name}
                      teaType={m.teaType}
                      liquidColor={m.liquidColor}
                      growth={m.growth}
                      happiness={m.happiness}
                      stage={m.stage}
                      mutation={m.mutation}
                      look={m}
                      volumeMl={m.volumeMl}
                      cleanliness={m.cleanliness}
                      sleeping={m.sleeping}
                      hatchProgress={petVitalsOf(m).hatchProgress}
                      ageDays={petVitalsOf(m).ageDays}
                      ailments={ailmentsOf(m).map((a) => a.id)}
                      className="mx-auto h-auto w-full max-w-[190px] transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </Link>

                  <div className="flex flex-1 flex-col p-5 pt-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/mushrooms/${m.id}`} className="block truncate font-display text-lg font-black text-tea-950 transition hover:text-tea-600">
                          {m.name}
                        </Link>
                        <p className="mt-0.5 truncate text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-700/70">
                          {st.emoji} {st.label} · {TEA_TYPES[m.teaType]?.label ?? "Чай"}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-xl bg-tea-500/10 px-2.5 py-1 font-display text-[0.7rem] font-black text-tea-700">
                        {m.ageDays} дн
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5">
                      <MiniBar label="Здоровье" value={m.health} bar="bg-gradient-to-r from-[#4e7d33] to-[#9bd15f]" />
                      <MiniBar label="Рост" value={m.growth} bar="bg-gradient-to-r from-tea-700 to-tea-300" />
                      <MiniBar label="Настр." value={m.happiness} bar="bg-gradient-to-r from-[#e8890c] to-[#ffd166]" />
                      <MiniBar label="Брож." value={m.fermentation} bar="bg-gradient-to-r from-twitch-deep to-[#bda0ff]" />
                    </div>

                    {m.notes && <p className="mt-3 line-clamp-2 text-[0.78rem] font-semibold leading-relaxed text-tea-900/55">{m.notes}</p>}

                    <div className="mt-5 flex items-center gap-2 border-t border-tea-700/10 pt-4">
                      {session ? (
                        <>
                          <ActiveToggle id={m.id} active={m.isActive} />
                          <Link
                            href={`/mushrooms/${m.id}/edit`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-tea-700/20 bg-tea-500/[0.08] text-tea-700 transition hover:bg-tea-600 hover:text-white active:scale-95"
                            title="Редактировать"
                            aria-label={`Редактировать ${m.name}`}
                          >
                            <Pencil size={15} />
                          </Link>
                          <DeleteButton endpoint={`/api/mushrooms/${m.id}`} redirectTo="/mushrooms" compact />
                          <Link href={`/mushrooms/${m.id}`} className="ml-auto inline-flex items-center gap-1 text-[0.76rem] font-black text-tea-700 transition hover:gap-1.5 hover:text-tea-600">
                            Открыть <ArrowRight size={14} strokeWidth={2.8} />
                          </Link>
                        </>
                      ) : (
                        <Link href="/login?next=/mushrooms" className="inline-flex items-center gap-1.5 text-[0.78rem] font-black text-tea-700 hover:text-tea-600">
                          <ShieldQuestion size={15} /> Войдите, чтобы редактировать и удалять
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
