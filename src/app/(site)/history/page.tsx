import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { Coins, Radio, ScrollText, Trash2, Users } from "lucide-react";
import { db } from "@/db";
import { influenceEvents, mushrooms } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { cn, formatAmount, timeAgo, type EventDTO } from "@/lib/game";
import { toEventDTO } from "@/lib/server";
import { DeltaChips } from "@/components/EventFeed";
import { DeleteButton } from "@/components/controls";
import { DonationAlertsMark, TwitchIcon } from "@/components/BrandIcons";

export const metadata: Metadata = { title: "Журнал эфира" };
export const dynamic = "force-dynamic";

const SOURCE_TABS = [
  { key: "", label: "Все события" },
  { key: "channel_points", label: "Баллы канала" },
  { key: "twitch_pubsub", label: "Биты Twitch" },
  { key: "donation_alerts", label: "DonationAlerts" },
  { key: "web", label: "Пульт / веб" },
];

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; mushroom?: string }>;
}) {
  await ensureSeed();
  const session = await getSession();
  const sp = await searchParams;
  const source = SOURCE_TABS.some((t) => t.key === sp.source) ? sp.source : "";
  const mushroomId = typeof sp.mushroom === "string" ? sp.mushroom : "";

  const conditions = [];
  if (source) conditions.push(eq(influenceEvents.source, source));
  if (mushroomId) conditions.push(eq(influenceEvents.mushroomId, mushroomId));

  const rows = await db
    .select()
    .from(influenceEvents)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(influenceEvents.createdAt))
    .limit(150);

  const mushroomRows = await db.select({ id: mushrooms.id, name: mushrooms.name }).from(mushrooms).orderBy(mushrooms.name);
  const mushroomName = new Map(mushroomRows.map((m) => [m.id, m.name]));

  const [stats] = await db
    .select({
      total: sql<number>`count(*)::int`,
      donors: sql<number>`count(distinct ${influenceEvents.actorName})::int`,
      donated: sql<number>`coalesce(sum(case when ${influenceEvents.source} = 'donation_alerts' then ${influenceEvents.amount} else 0 end), 0)::float`,
      donations: sql<number>`count(*) filter (where ${influenceEvents.source} = 'donation_alerts')::int`,
    })
    .from(influenceEvents);

  const events: EventDTO[] = rows.map(toEventDTO);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Архив влияния</p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">Журнал эфира</h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Каждое сообщение чата, кнопка и донат, изменившие гриба. Данные хранятся в PostgreSQL — можно удалить любую запись.
      </p>

      {/* stats */}
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: <ScrollText size={18} />, label: "Событий", value: String(stats?.total ?? 0) },
          { icon: <Users size={18} />, label: "Участников", value: String(stats?.donors ?? 0) },
          { icon: <Coins size={18} />, label: "Донатов", value: String(stats?.donations ?? 0) },
          { icon: <DonationAlertsMark size={18} />, label: "Сумма донатов", value: formatAmount(stats?.donated ?? 0) },
        ].map((s) => (
          <div key={s.label} className="grib-card flex items-center gap-3 px-5 py-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-tea-500/12 text-tea-700">{s.icon}</span>
            <div className="min-w-0">
              <p className="truncate font-display text-[1.02rem] font-black text-tea-950">{s.value}</p>
              <p className="text-[0.64rem] font-extrabold uppercase tracking-wide text-tea-800/55">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* filters */}
      <div className="mt-8 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1.5">
          {SOURCE_TABS.map((t) => {
            const active = source === t.key;
            const href = t.key ? `/history?source=${t.key}${mushroomId ? `&mushroom=${mushroomId}` : ""}` : `/history${mushroomId ? `?mushroom=${mushroomId}` : ""}`;
            return (
              <Link
                key={t.key}
                href={href}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[0.78rem] font-black transition active:scale-95",
                  active ? "bg-tea-950 text-cream-50 shadow" : "border border-tea-700/15 bg-white/70 text-tea-800/70 hover:border-tea-400/50 hover:text-tea-950",
                )}
              >
                {(t.key === "channel_points" || t.key === "twitch_pubsub") && <TwitchIcon size={14} />}
                {t.key === "donation_alerts" && <DonationAlertsMark size={15} />}
                {t.label}
              </Link>
            );
          })}
        </div>

        <form method="get" className="flex items-center gap-2 lg:ml-auto">
          {source && <input type="hidden" name="source" value={source} />}
          <select name="mushroom" defaultValue={mushroomId} className="field-input w-auto py-2 text-[0.82rem] font-bold" aria-label="Фильтр по грибу">
            <option value="">Все грибы</option>
            {mushroomRows.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-xl bg-tea-600 px-4 py-2.5 text-[0.8rem] font-black text-white transition hover:bg-tea-500 active:scale-95">
            Фильтр
          </button>
        </form>
      </div>

      {/* list */}
      <div className="mt-6 flex flex-col gap-2.5">
        {events.length === 0 && (
          <div className="grib-card flex flex-col items-center gap-3 px-6 py-16 text-center">
            <Radio size={34} className="text-tea-400" />
            <p className="max-w-sm text-sm font-bold text-tea-800/70">Под выбранные фильтры событий не найдено. Загляни в симулятор и повлияй на гриба!</p>
            <Link href="/#sim" className="mt-1 rounded-2xl bg-tea-600 px-6 py-3 font-display text-[0.8rem] font-black uppercase text-white transition hover:bg-tea-500">
              Открыть симулятор
            </Link>
          </div>
        )}

        {events.map((e) => {
          const isDonation = e.source === "donation_alerts" && typeof e.amount === "number";
          const isTwitch = e.source === "channel_points" || e.source === "twitch_pubsub";
          return (
            <article
              key={e.id}
              className={cn(
                "pop-in flex gap-3 rounded-2xl border p-3.5 transition hover:shadow-card",
                isDonation ? "border-donate/25 bg-gradient-to-br from-donate/[0.07] to-amber-400/[0.05]" : "border-tea-700/10 bg-white/80",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1",
                  isDonation ? "bg-donate/12 text-donate-deep ring-donate/25" : isTwitch ? "bg-twitch/12 text-twitch-deep ring-twitch/25" : "bg-tea-500/12 text-tea-700 ring-tea-500/25",
                )}
              >
                {isDonation ? <DonationAlertsMark size={20} /> : isTwitch ? <TwitchIcon size={18} /> : <ScrollText size={18} />}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={cn("text-[0.88rem] font-black", isDonation ? "text-donate-deep" : isTwitch ? "text-twitch-deep" : "text-tea-800")}>
                    {e.actorName}
                  </span>
                  <span className="text-[0.72rem] font-bold text-tea-800/50">
                    · {e.effectLabel} · {mushroomName.get(e.mushroomId) ?? "гриб"} · {timeAgo(e.createdAt)}
                  </span>
                  {isDonation && (
                    <span className="rounded-md bg-donate px-2 py-0.5 font-display text-[0.72rem] font-black text-white">
                      {formatAmount(e.amount as number, e.currency)}
                    </span>
                  )}
                  {session && (
                    <span className="ml-auto">
                      <DeleteButton endpoint={`/api/events/${e.id}`} compact label="Удалить запись" />
                    </span>
                  )}
                </div>
                {e.message && <p className="mt-1.5 break-words rounded-xl bg-tea-950/[0.045] px-3 py-1.5 text-[0.86rem] font-semibold text-tea-950/85">{e.message}</p>}
                {e.reaction && <p className="mt-1.5 text-[0.78rem] font-semibold italic leading-snug text-tea-700">🍄 {e.reaction}</p>}
                <DeltaChips deltas={e.deltas} />
              </div>
            </article>
          );
        })}
      </div>

      {!session && events.length > 0 && (
        <p className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-tea-700/25 bg-white/60 px-5 py-4 text-center text-[0.84rem] font-bold text-tea-800/70">
          <Trash2 size={16} />
          <Link href="/login?next=/history" className="text-tea-700 underline decoration-tea-400/60 underline-offset-4 hover:text-tea-600">
            Войди
          </Link>
          , чтобы удалять записи журнала.
        </p>
      )}
    </div>
  );
}
