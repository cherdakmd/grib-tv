import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { effects } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { isUuid, toEffectDTO } from "@/lib/server";
import EffectForm from "@/components/EffectForm";

export const metadata: Metadata = { title: "Редактировать эффект" };
export const dynamic = "force-dynamic";

export default async function EditEffectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Битый id (не UUID) — это 404, а не падение Postgres.
  if (!isUuid(id)) notFound();
  const session = await getSession();
  if (!session) redirect(`/login?next=/effects/${id}/edit`);

  const e = await db.query.effects.findFirst({ where: eq(effects.id, id) });
  if (!e) notFound();

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/effects" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К каталогу
      </Link>
      <h1 className="mt-4 font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">Редактировать «{e.label}»</h1>
      <p className="mt-3 text-[0.92rem] font-semibold text-tea-900/60">
        Изменения дельт, иконки и порогов сразу применяются к новым воздействиям. Код эффекта изменить нельзя.
      </p>
      <div className="mt-8">
        <EffectForm effectId={e.id} initial={toEffectDTO(e)} />
      </div>
    </div>
  );
}
