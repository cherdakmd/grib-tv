import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Candy, CupSoda, Dna, Pencil, ScrollText } from "lucide-react";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { influenceEvents, mushrooms } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { isUuid, listEventRows, toEventDTO } from "@/lib/server";
import {
  cn,
  formatAmount,
  hoursToNextStage,
  isLiveNow,
  nextStage,
  OFFLINE_GROWTH_FACTOR,
  stageMeta,
  STAGES,
  TEA_TYPES,
} from "@/lib/game";
import MushroomTank from "@/components/MushroomTank";
import { ailmentsOf, petVitalsOf } from "@/lib/game";
import EventFeed from "@/components/EventFeed";
import { ActiveToggle, DeleteButton } from "@/components/controls";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) return { title: "Гриб не найден" };
  const m = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  return { title: m ? m.name : "Гриб не найден" };
}

function DetailBar({ label, value, bar, valueText }: { label: string; value: number; bar: string; valueText?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[0.74rem] font-extrabold uppercase tracking-wide text-tea-800/70">{label}</span>
        <span className="font-display text-[0.78rem] font-black tabular-nums text-tea-950">{valueText ?? Math.round(value)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-tea-900/10">
        <div className={cn("meter-fill h-full rounded-full", bar)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

export default async function MushroomDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const m = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  if (!m) notFound();

  const session = await getSession();
  const eventRows = await listEventRows(m.id, 40);
  const events = eventRows.map(toEventDTO);
  const donationSum = eventRows.filter((e) => e.source === "donation_alerts").reduce((s, e) => s + (e.amount ?? 0), 0);
  const st = stageMeta(m.stage);
  const vitals = petVitalsOf(m);
  const next = nextStage(m.growth);
  const etaHours = hoursToNextStage(m.growth, vitals.ageDays);
  const lastInfluence = await db
    .select({ createdAt: influenceEvents.createdAt })
    .from(influenceEvents)
    .where(eq(influenceEvents.mushroomId, m.id))
    .orderBy(desc(influenceEvents.createdAt))
    .limit(1);
  const liveNow = isLiveNow(lastInfluence[0]?.createdAt ?? null);
  const offlinePct = Math.round(OFFLINE_GROWTH_FACTOR * 100);
  const etaLabel =
    m.stage === "spore"
      ? "вылупится сам или быстрее — с заботой"
      : !next
        ? "вырос до легенды стрима"
        : etaHours === null
          ? "—"
          : etaHours < 1
            ? `меньше часа при хорошем уходе`
            : etaHours < 24
              ? `≈ ${Math.round(etaHours)} ч при хорошем уходе`
              : `≈ ${(etaHours / 24).toFixed(1)} сут при хорошем уходе`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/mushrooms" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
          <ArrowLeft size={16} strokeWidth={2.8} /> Все грибы
        </Link>
        {session && (
          <div className="flex items-center gap-2">
            <ActiveToggle id={m.id} active={m.isActive} />
            <Link
              href={`/mushrooms/${m.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-tea-500/[0.08] px-3.5 py-2 text-[0.78rem] font-extrabold text-tea-700 transition hover:bg-tea-600 hover:text-white active:scale-95"
            >
              <Pencil size={15} /> Редактировать
            </Link>
            <DeleteButton endpoint={`/api/mushrooms/${m.id}`} redirectTo="/mushrooms" />
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        {/* Stage card */}
        <div className="relative overflow-hidden rounded-[2rem] border border-tea-950/50 bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04] p-6 shadow-2xl">
          <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-tea-400/20 blur-3xl" />
          {m.isActive && (
            <span className="absolute left-6 top-6 z-10 inline-flex items-center gap-2 rounded-full bg-leaf px-3 py-1.5 text-[0.62rem] font-black uppercase tracking-[0.18em] text-white shadow-lg">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-white" /> В прямом эфире
            </span>
          )}
          <div className="relative mx-auto max-w-[320px]">
            <MushroomTank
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
              className="h-auto w-full drop-shadow-2xl"
            />
          </div>
          <div className="relative mt-2 flex flex-wrap justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold text-cream-100/85 ring-1 ring-white/10">
              {st.emoji} {st.label}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold text-cream-100/85 ring-1 ring-white/10">
              <CupSoda size={13} className="text-tea-200" /> {TEA_TYPES[m.teaType]?.label ?? "Чай"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold text-cream-100/85 ring-1 ring-white/10">
              <CalendarDays size={13} /> {m.ageDays} дней
            </span>
          </div>
        </div>

        {/* Info + vitals */}
        <div className="grib-card flex flex-col gap-5 p-6 sm:p-8">
          <div>
            <h1 className="font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">{m.name}</h1>
            <p className="mt-2 text-[0.88rem] font-bold text-tea-800/60">
              Постоянная культура лаборатории · создана {new Date(m.createdAt).toLocaleDateString("ru-RU")}
            </p>
          </div>

          {m.notes && (
            <blockquote className="rounded-2xl border-l-4 border-tea-400 bg-tea-50/70 px-4 py-3 text-[0.9rem] font-semibold italic leading-relaxed text-tea-900/75">
              «{m.notes}»
            </blockquote>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <DetailBar label="Здоровье" value={m.health} bar="bg-gradient-to-r from-[#4e7d33] via-[#6fae45] to-[#9bd15f]" />
            <DetailBar
              label={next ? `Рост SCOBY · до «${next.label}»` : "Рост SCOBY"}
              value={m.growth}
              bar="bg-gradient-to-r from-tea-700 via-tea-500 to-tea-300"
              valueText={`${Math.round(m.growth * 10) / 10}%`}
            />
            <DetailBar label="Настроение" value={m.happiness} bar="bg-gradient-to-r from-[#e8890c] via-[#f2a93b] to-[#ffd166]" />
            <DetailBar label="Брожение" value={m.fermentation} bar="bg-gradient-to-r from-twitch-deep via-twitch to-[#bda0ff]" />
          </div>

          {/* Лестница стадий: видно, где гриб сейчас и куда растёт */}
          <div className="rounded-2xl border border-tea-700/12 bg-cream-50/70 px-4 py-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[0.68rem] font-black uppercase tracking-[0.16em] text-tea-600">Путь роста</p>
              <p className="text-[0.74rem] font-bold text-tea-800/65">{etaLabel}</p>
            </div>
            <ol className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-2">
              {STAGES.filter((x) => x.min >= 0).map((step) => {
                const reached = m.growth >= step.min && m.stage !== "spore";
                const current = step.id === m.stage;
                return (
                  <li key={step.id} className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-extrabold ring-1",
                        current
                          ? "bg-tea-600 text-white ring-tea-700/30"
                          : reached
                            ? "bg-leaf/15 text-[#3f6b28] ring-leaf/30"
                            : "bg-white/60 text-tea-800/45 ring-tea-700/10",
                      )}
                    >
                      <span aria-hidden>{step.emoji}</span>
                      {step.label}
                      <span className="font-mono text-[0.62rem] opacity-70">{step.min}%</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] font-semibold text-tea-800/60">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.62rem] font-black uppercase tracking-[0.12em] ring-1",
                  liveNow ? "bg-leaf/20 text-[#3f6b28] ring-leaf/40" : "bg-tea-700/10 text-tea-700 ring-tea-700/20",
                )}
              >
                <span className={cn("size-1.5 rounded-full", liveNow ? "bg-[#5d9a3a]" : "bg-tea-700/50")} />
                {liveNow ? "эфир" : "тишина"}
              </span>
              {liveNow
                ? "100% скорости — в банке есть жизнь."
                : `${offlinePct}% скорости — гриб ждёт гостей; уход и донаты ускоряют рост.`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { icon: <CupSoda size={15} />, label: "Объём", value: `${m.volumeMl} мл` },
              { icon: <Candy size={15} />, label: "Сахар", value: `${m.sugarGrams} г` },
              { icon: <Dna size={15} />, label: "Мутации", value: String(m.mutation) },
              { icon: <ScrollText size={15} />, label: "События", value: String(events.length) },
            ].map((x) => (
              <div key={x.label} className="rounded-2xl border border-tea-700/10 bg-cream-50/80 px-3 py-3 text-center">
                <span className="mx-auto grid h-8 w-8 place-items-center rounded-lg bg-tea-500/12 text-tea-700">{x.icon}</span>
                <p className="mt-1.5 font-display text-[0.82rem] font-black text-tea-950">{x.value}</p>
                <p className="text-[0.6rem] font-black uppercase tracking-wider text-tea-800/50">{x.label}</p>
              </div>
            ))}
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-donate/[0.09] to-amber-400/[0.08] px-5 py-4 ring-1 ring-donate/15">
            <span className="text-2xl">💸</span>
            <div>
              <p className="font-display text-lg font-black leading-none text-donate-deep">{formatAmount(donationSum)}</p>
              <p className="mt-1 text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/60">Донатов получено этой культурой в журнале</p>
            </div>
            <Link href="/history" className="ml-auto text-[0.8rem] font-black text-tea-700 underline decoration-tea-400/60 underline-offset-4 hover:text-tea-600">
              Весь журнал →
            </Link>
          </div>
        </div>
      </div>

      {/* History for this mushroom */}
      <section className="mt-12">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-tea-950 text-cream-50">
            <ScrollText size={20} />
          </span>
          <div>
            <h2 className="font-display text-2xl font-black text-tea-950">История воздействий</h2>
            <p className="text-[0.82rem] font-bold text-tea-900/55">Последние {events.length} событий с этой культурой</p>
          </div>
        </div>
        <EventFeed events={events} emptyText="С этой культурой ещё ничего не происходило — открой симулятор!" />
      </section>
    </div>
  );
}
