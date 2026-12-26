import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MonitorPlay } from "lucide-react";
import { getSession } from "@/lib/auth";
import OverlayStudio from "@/components/OverlayStudio";

export const metadata: Metadata = { title: "Студия оверлея" };
export const dynamic = "force-dynamic";

export default async function OverlayStudioPage() {
  const session = await getSession();

  return (
    <section className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
      <Link href="/integrations#obs" className="inline-flex items-center gap-1.5 text-[0.76rem] font-extrabold text-tea-700 transition hover:text-tea-500">
        <ArrowLeft size={14} /> К интеграциям
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-tea-700 to-tea-500 text-white">
          <MonitorPlay size={20} />
        </span>
        <div>
          <p className="font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">OBS · Browser Source</p>
          <h1 className="font-display text-2xl font-black text-tea-950 sm:text-3xl">Студия оверлея</h1>
        </div>
      </div>
      <p className="mt-2 max-w-3xl text-[0.88rem] font-semibold leading-relaxed text-tea-900/60">
        Соберите виджет под свой эфир: включите нужные элементы, задайте цвета, прозрачность, размер и
        поведение. Ссылка обновляется сразу — её можно вставить в OBS или сохранить пресетом.
      </p>
      <div className="mt-6">
        <OverlayStudio authed={Boolean(session)} />
      </div>
    </section>
  );
}
