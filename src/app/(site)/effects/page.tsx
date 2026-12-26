import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, ShieldQuestion, Timer } from "lucide-react";
import { db } from "@/db";
import { effects } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { cn, formatAmount } from "@/lib/game";
import EffectIcon from "@/components/EffectIcon";
import { DeleteButton } from "@/components/controls";
import { DeltaChips } from "@/components/EventFeed";
import Reveal from "@/components/Reveal";

export const metadata: Metadata = { title: "Каталог эффектов" };
export const dynamic = "force-dynamic";

export default async function EffectsPage() {
  await ensureSeed();
  const session = await getSession();
  const rows = await db.select().from(effects).orderBy(effects.sortOrder, effects.code);

  const free = rows.filter((e) => e.source === "free");
  const paid = rows.filter((e) => e.source === "donation");

  const renderCard = (e: (typeof rows)[number], i: number) => (
    <Reveal key={e.id} delay={(i % 4) * 70}>
      <article
        className={cn(
          "group relative flex h-full flex-col rounded-3xl border bg-white/80 p-5 shadow-card backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:shadow-soft",
          e.enabled ? "border-tea-700/10 hover:border-tea-400/50" : "border-dashed border-tea-700/25 opacity-75",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              "grid h-12 w-12 place-items-center rounded-2xl text-white shadow-md transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6",
              e.source === "donation" ? "bg-gradient-to-br from-donate to-donate-deep" : "bg-gradient-to-br from-twitch to-twitch-deep",
            )}
          >
            <EffectIcon name={e.icon} size={22} />
          </span>
          <div className="flex items-center gap-1.5">
            {!e.enabled && <span className="rounded-full bg-black/10 px-2 py-1 text-[0.58rem] font-black uppercase tracking-wider text-tea-800">выкл</span>}
            {session && (
              <>
                <Link
                  href={`/effects/${e.id}/edit`}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-tea-700/20 bg-tea-500/[0.08] text-tea-700 transition hover:bg-tea-600 hover:text-white active:scale-95"
                  aria-label={`Редактировать ${e.label}`}
                >
                  <Pencil size={14} />
                </Link>
                <DeleteButton endpoint={`/api/effects/${e.id}`} redirectTo="/effects" compact />
              </>
            )}
          </div>
        </div>

        <h3 className="mt-3.5 font-display text-[0.98rem] font-extrabold leading-tight text-tea-950">{e.label}</h3>
        <p className="mt-0.5 font-mono text-[0.66rem] font-bold uppercase tracking-wider text-tea-700/50">{e.code}</p>
        <p className="mt-2 flex-1 text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">{e.description}</p>

        <DeltaChips deltas={(e.deltas ?? {}) as Record<string, number>} />

        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-tea-700/10 pt-3 text-[0.68rem] font-extrabold text-tea-800/65">
          {e.source === "donation" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-donate/10 px-2.5 py-1 text-donate-deep ring-1 ring-donate/20">
              от {formatAmount(e.minAmount)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-twitch/10 px-2.5 py-1 text-twitch-deep ring-1 ring-twitch/20">
              <Timer size={12} /> кулдаун {e.cooldownSeconds} c
            </span>
          )}
          {e.special && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-[#9a6a08] ring-1 ring-amber-500/25">
              ✦ {e.special}
            </span>
          )}
        </div>
      </article>
    </Reveal>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Правила воздействия</p>
          <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">Каталог эффектов</h1>
          <p className="mt-3 max-w-xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
            Кнопки пульта, награды за баллы канала и пороги DonationAlerts. Каждый эффект — это дельты характеристик, иконка,
            кулдаун и особое действие. Полный CRUD.
          </p>
        </div>
        {session ? (
          <Link
            href="/effects/new"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-twitch-deep via-twitch to-[#a879ff] px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(145,70,255,0.9)] transition hover:brightness-110 active:scale-[0.99]"
          >
            <Plus size={18} strokeWidth={3} /> Новый эффект
          </Link>
        ) : (
          <Link
            href="/login?next=/effects/new"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-tea-950 px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800"
          >
            <ShieldQuestion size={18} /> Войти для правки
          </Link>
        )}
      </div>

      <section className="mt-10">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-black text-tea-950">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-twitch/12 text-twitch-deep">
            <TwitchGlyph />
          </span>
          Бесплатные действия · Twitch и пульт
          <span className="rounded-full bg-twitch/10 px-2.5 py-0.5 text-[0.72rem] font-black text-twitch-deep">{free.length}</span>
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{free.map(renderCard)}</div>
      </section>

      <section className="mt-12">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-black text-tea-950">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-donate/12 text-donate-deep">
            <DonateGlyph />
          </span>
          Донат-эффекты · DonationAlerts
          <span className="rounded-full bg-donate/10 px-2.5 py-0.5 text-[0.72rem] font-black text-donate-deep">{paid.length}</span>
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{paid.map(renderCard)}</div>
      </section>

      {!session && (
        <p className="mt-10 rounded-2xl border border-dashed border-tea-700/25 bg-white/60 px-5 py-4 text-center text-[0.85rem] font-bold text-tea-800/70">
          Ты смотришь каталог как гость.{" "}
          <Link href="/login?next=/effects" className="text-tea-700 underline decoration-tea-400/60 underline-offset-4 hover:text-tea-600">
            Войди демо-аккаунтом
          </Link>
          , чтобы создавать, редактировать и удалять эффекты.
        </p>
      )}
    </div>
  );
}

function TwitchGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  );
}

function DonateGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2 4 6v6c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6l-8-4Zm-1.2 13.2-3-3 1.4-1.4 1.6 1.6 4-4 1.4 1.4-5.4 5.4Z" />
    </svg>
  );
}
