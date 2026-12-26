import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Shirt } from "lucide-react";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms, users } from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { getSession } from "@/lib/auth";
import { toMushroomDTO } from "@/lib/server";
import Wardrobe from "@/components/Wardrobe";

export const metadata: Metadata = { title: "Гардероб" };
export const dynamic = "force-dynamic";

// ===========================================================================
// /look — витрина коллекции. Предметы открываются прогрессом питомца, а не
// покупками: коллекция показывает, что гриб уже пережил вместе со зрителями.
// ===========================================================================

export default async function LookPage() {
  let mushroom = null as ReturnType<typeof toMushroomDTO> | null;
  let plan = "free";
  try {
    await ensureSeed();
    const session = await getSession();
    if (session) {
      const row = await db.query.users.findFirst({ where: eq(users.id, session.id) });
      plan = row?.plan ?? "free";
    }
    const active = await db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) });
    const row =
      active ??
      (await db.query.mushrooms.findFirst({ orderBy: [desc(mushrooms.createdAt)] }));
    if (row) mushroom = toMushroomDTO(row);
  } catch {
    /* без базы страница покажет пустое состояние */
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>

      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
        Коллекция · Шляпки · Наряды · Стёкла · Реплики
      </p>
      <h1 className="mt-2 flex items-center gap-3 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        <Shirt className="shrink-0 text-tea-600" size={30} /> Гардероб
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Шляпки надеваются на крышку банки, наряды — на стекло, а реплика становится любимой фразой гриба. Всё
        открывается по прогрессу питомца: рост, стадия, мутации, возраст. Надетое видно и в пульте, и в оверлее OBS.
      </p>

      <div className="mt-6">
        {mushroom ? (
          <Wardrobe mushroom={mushroom} plan={plan} />
        ) : (
          <div className="grib-card p-6">
            <h2 className="font-display text-lg font-black text-tea-950">Сначала нужен гриб</h2>
            <p className="mt-1 text-[0.86rem] font-semibold text-tea-900/60">
              Гардероб открывается вместе с питомцем — создайте SCOBY, и коллекция начнёт расти вместе с ним.
            </p>
            <Link
              href="/mushrooms/new"
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.8rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
            >
              Создать гриба
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
