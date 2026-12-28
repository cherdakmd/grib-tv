import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { isUuid, toMushroomDTO } from "@/lib/server";
import MushroomStudio from "@/components/MushroomStudio";

export const metadata: Metadata = { title: "Редактировать гриб" };
export const dynamic = "force-dynamic";

export default async function EditMushroomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Битый id (не UUID) — это 404, а не падение Postgres.
  if (!isUuid(id)) notFound();
  const session = await getSession();
  if (!session) redirect(`/login?next=/mushrooms/${id}/edit`);

  const m = await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) });
  if (!m) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href={`/mushrooms/${m.id}`} className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> Вернуться к грибу
      </Link>
      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">Студия SCOBY</p>
      <h1 className="mt-2 font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">
        Редактировать «{m.name}»
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Паспорт, внешность и характер: переключите раздел справа, а банка слева обновится мгновенно. Изменения сразу
        увидит симулятор, коллекция и OBS-оверлей.
      </p>
      <div className="mt-8">
        <MushroomStudio mushroomId={m.id} initial={toMushroomDTO(m)} />
      </div>
    </div>
  );
}
