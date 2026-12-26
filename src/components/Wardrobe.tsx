"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Lock, Loader2, Sparkles } from "lucide-react";
import { cn, lookOf, type MushroomDTO } from "@/lib/game";
import {
  CATEGORY_META,
  COSMETICS,
  RARITY_META,
  cosmeticById,
  collectionProgress,
  isUnlocked,
  unlockText,
  type CosmeticCategory,
  type Cosmetic,
  type UnlockProgress,
} from "@/lib/cosmetics";
import MushroomTank from "./MushroomTank";

// ===========================================================================
// Wardrobe.tsx — витрина коллекции: шляпки, наряды, стёкла и реплики.
//
// Предметы открываются прогрессом самого гриба (рост, стадия, мутации,
// возраст), поэтому коллекция — это летопись эфира, а не магазин. Надетый
// предмет сохраняется в look питомца и сразу виден в пульте и в OBS.
// ===========================================================================

type OwnProps = { mushroom: MushroomDTO; plan?: string };

const FIELD: Record<CosmeticCategory, "hat" | "clothes" | "jarSkin" | "replica"> = {
  hat: "hat",
  clothes: "clothes",
  jarSkin: "jarSkin",
  replica: "replica",
};

export default function Wardrobe({ mushroom, plan = "free" }: OwnProps) {
  const [mushroomState, setMushroomState] = useState(mushroom);
  const [tab, setTab] = useState<CosmeticCategory>("hat");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const look = useMemo(() => lookOf(mushroomState), [mushroomState]);
  const progress: UnlockProgress = useMemo(
    () => ({
      growth: mushroomState.growth,
      stage: mushroomState.stage,
      mutation: mushroomState.mutation,
      ageDays: mushroomState.ageDays,
      plan,
    }),
    [mushroomState.growth, mushroomState.stage, mushroomState.mutation, mushroomState.ageDays, plan],
  );
  const collection = useMemo(() => collectionProgress(progress), [progress]);

  const equippedId = look[FIELD[tab]];
  const items = COSMETICS.filter((c) => c.category === tab);

  const equip = async (item: Cosmetic) => {
    if (!isUnlocked(item, progress)) {
      setNotice({ tone: "err", text: `«${item.label}» ещё закрыт: ${unlockText(item.unlock)}.` });
      return;
    }
    if (mushroomState.dead) {
      setNotice({ tone: "err", text: "Гриб засох — отпойте его, потом наряжайте." });
      return;
    }
    setBusy(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/mushrooms/${mushroomState.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [FIELD[tab]]: item.id }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      if (j.mushroom) setMushroomState(j.mushroom as MushroomDTO);
      setNotice({ tone: "ok", text: `Надето: ${item.label}.` });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось надеть" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-start">
      {/* ------------------------------ ПРЕВЬЮ ------------------------------ */}
      <section className="grib-card overflow-hidden lg:sticky lg:top-24">
        <div className="relative flex flex-col items-center bg-gradient-to-b from-[#3a2410] via-[#2a1909] to-[#1b0e04] px-5 pb-4 pt-6">
          <MushroomTank
            name={mushroomState.name}
            teaType={mushroomState.teaType}
            liquidColor={mushroomState.liquidColor}
            growth={mushroomState.growth}
            happiness={mushroomState.happiness}
            stage={mushroomState.stage}
            mutation={mushroomState.mutation}
            look={look}
            volumeMl={mushroomState.volumeMl}
            cleanliness={mushroomState.cleanliness}
            sleeping={mushroomState.sleeping}
            hatchProgress={mushroomState.hatchProgress}
            ageDays={mushroomState.ageDays}
            ailments={mushroomState.ailments.map((a) => a.id)}
            dead={mushroomState.dead}
            className="h-auto w-full max-w-[260px]"
          />
        </div>
        <div className="px-4 py-3">
          <div className="flex items-baseline justify-between">
            <p className="font-display text-[0.68rem] font-black uppercase tracking-[0.2em] text-tea-800/60">Коллекция</p>
            <b className="font-display text-[0.8rem] text-tea-950">
              {collection.unlocked} / {collection.total}
            </b>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-tea-950/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-tea-500 to-[#a9e06b] transition-[width] duration-500"
              style={{ width: `${Math.round((collection.unlocked / collection.total) * 100)}%` }}
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 text-[0.68rem] font-bold text-tea-900/60">
            {(Object.keys(CATEGORY_META) as CosmeticCategory[]).map((c) => (
              <span key={c}>
                {CATEGORY_META[c].emoji} {CATEGORY_META[c].label}: {collection.byCategory[c].unlocked}/{collection.byCategory[c].total}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[0.7rem] font-semibold leading-relaxed text-tea-900/50">
            Предметы открываются прогрессом гриба: рост, стадия, мутации, возраст. Ничего покупать не нужно.
          </p>
          <Link
            href={`/mushrooms/${mushroomState.id}/edit`}
            className="mt-2 inline-flex text-[0.74rem] font-extrabold text-tea-700 hover:text-tea-500"
          >
            Полный редактор внешности →
          </Link>
        </div>
      </section>

      {/* ----------------------------- КАТАЛОГ ----------------------------- */}
      <div className="flex flex-col gap-4">
        {notice && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-[0.78rem] font-bold",
              notice.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
            )}
          >
            {notice.text}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(CATEGORY_META) as CosmeticCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setTab(c)}
              aria-pressed={tab === c}
              className={cn(
                "rounded-full px-3.5 py-2 text-[0.78rem] font-extrabold transition",
                tab === c ? "bg-tea-700 text-cream-50 shadow" : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
              )}
            >
              {CATEGORY_META[c].emoji} {CATEGORY_META[c].label}
            </button>
          ))}
          <span className="ml-auto self-center text-[0.7rem] font-semibold text-tea-900/45">{CATEGORY_META[tab].hint}</span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const unlocked = isUnlocked(item, progress);
            const active = equippedId === item.id;
            const rarity = RARITY_META[item.rarity];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void equip(item)}
                disabled={busy !== null}
                aria-pressed={active}
                className={cn(
                  "group relative flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition disabled:opacity-60",
                  active
                    ? "border-tea-500 bg-tea-500/10 ring-2 ring-tea-500/30"
                    : unlocked
                      ? "border-tea-700/15 bg-white/70 hover:border-tea-400"
                      : "border-tea-700/10 bg-cream-100/50",
                )}
              >
                <span className="flex w-full items-start gap-1.5">
                  <b className="min-w-0 flex-1 text-[0.86rem] font-black leading-tight text-tea-950">{item.label}</b>
                  {active ? (
                    <Check size={15} className="shrink-0 text-leaf" />
                  ) : !unlocked ? (
                    <Lock size={14} className="shrink-0 text-tea-900/35" />
                  ) : busy === item.id ? (
                    <Loader2 size={14} className="shrink-0 animate-spin text-tea-600" />
                  ) : null}
                </span>
                <span className="text-[0.72rem] font-semibold leading-snug text-tea-900/55">
                  {item.phrase ? `«${item.phrase}»` : item.hint}
                </span>
                <span className={cn("mt-0.5 inline-flex items-center gap-1 text-[0.64rem] font-black uppercase tracking-[0.16em]", rarity.tone)}>
                  <Sparkles size={10} /> {rarity.label}
                </span>
                <span
                  className={cn(
                    "text-[0.68rem] font-bold",
                    unlocked ? "text-[#3f6b28]" : "text-[#8a6208]",
                  )}
                >
                  {unlocked ? (active ? "Надето" : "Открыто") : unlockText(item.unlock)}
                </span>
                {item.colors && (
                  <span className="absolute right-3 top-9 flex gap-1" aria-hidden>
                    <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: item.colors.main }} />
                    <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: item.colors.accent }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="text-[0.74rem] font-semibold leading-relaxed text-tea-900/50">
          Всего в коллекции {COSMETICS.length} предметов: {COSMETICS.filter((c) => c.category === "hat").length} шляпок,{" "}
          {COSMETICS.filter((c) => c.category === "clothes").length} нарядов,{" "}
          {COSMETICS.filter((c) => c.category === "jarSkin").length} стёкол и{" "}
          {COSMETICS.filter((c) => c.category === "replica").length} реплик. Реплика звучит в пузыре оверлея и голосом
          питомца на странице <Link href="/sound" className="font-extrabold text-tea-700 hover:text-tea-500">звука</Link>.
        </p>
      </div>
    </div>
  );
}

/** Подпись надетого предмета — для пульта и списка грибов. */
export function equippedLabel(id: string | null | undefined): string {
  return cosmeticById(id)?.label ?? "";
}
