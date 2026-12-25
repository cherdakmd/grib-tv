import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import EffectForm from "@/components/EffectForm";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Новый эффект" };
export const dynamic = "force-dynamic";

export default async function NewEffectPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/effects/new");

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/effects" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К каталогу
      </Link>
      <h1 className="mt-4 font-display text-3xl font-black leading-tight text-tea-950 sm:text-4xl">Новый эффект</h1>
      <p className="mt-3 text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Задай код для движка, выбери иконку и опиши дельты характеристик. Эффект сразу появится в пульте симулятора и в
        сопоставлении донатов по сумме.
      </p>
      <div className="mt-8">
        <EffectForm />
      </div>
    </div>
  );
}
