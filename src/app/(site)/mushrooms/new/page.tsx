import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import MushroomForm from "@/components/MushroomForm";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Новый гриб" };
export const dynamic = "force-dynamic";

export default async function NewMushroomPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/mushrooms/new");

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/mushrooms" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> Все грибы
      </Link>
      <h1 className="mt-4 font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">Вырасти нового гриба</h1>
      <p className="mt-3 text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Заполни паспорт культуры: имя, сорт чая, стартовые показатели и характер. После создания гриб появится в коллекции, а
        кнопка «В эфир» выведет его в симулятор.
      </p>
      <div className="mt-8">
        <MushroomForm />
      </div>
    </div>
  );
}
