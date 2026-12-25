import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Radio, Database, Wand2 } from "lucide-react";
import RegisterForm from "@/components/RegisterForm";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Регистрация" };
export const dynamic = "force-dynamic";

const PERKS = [
  { icon: <Radio size={18} />, text: "Один клик до пульта Twitch-чата и донатов" },
  { icon: <Wand2 size={18} />, text: "Свои грибы, эффекты и правила мутаций" },
  { icon: <Database size={18} />, text: "Вся история воздействий сохраняется в PostgreSQL" },
];

export default async function RegisterPage() {
  const session = await getSession();
  if (session) redirect("/mushrooms");

  return (
    <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[0.98fr_1.02fr] lg:py-16">
      <div className="grib-card order-2 p-6 sm:p-10 lg:order-1">
        <h1 className="font-display text-2xl font-black text-tea-950 sm:text-[1.7rem]">Создай грибную студию</h1>
        <p className="mt-2 text-[0.9rem] font-semibold text-tea-900/60">
          Регистрация занимает 20 секунд. Зрители могут влиять на симулятор и без аккаунта.
        </p>
        <div className="mt-7">
          <RegisterForm />
        </div>
        <p className="mt-7 text-center text-[0.88rem] font-bold text-tea-900/60">
          Уже есть аккаунт?{" "}
          <Link href="/login" className="font-black text-tea-700 underline decoration-tea-400/60 underline-offset-4 transition hover:text-tea-600">
            Войти
          </Link>
        </p>
      </div>

      <div className="relative order-1 overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-tea-600 via-tea-500 to-amber-400 p-10 text-white shadow-2xl lg:order-2 lg:min-h-[560px]">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-tea-950/25 blur-3xl" />
        <div className="relative flex h-full flex-col">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-tea-950/25 px-4 py-1.5 text-[0.68rem] font-black uppercase tracking-[0.2em] ring-1 ring-white/25">
            <span className="live-dot h-2 w-2 rounded-full bg-red-300" /> Стрим-лаборатория
          </span>
          <h2 className="mt-6 font-display text-4xl font-black leading-[1.12]">
            Чат растит — <br /> ты <span className="text-tea-950">управляешь</span>
          </h2>
          <p className="mt-4 max-w-sm text-[0.92rem] font-semibold leading-relaxed text-white/90">
            Заведи коллекцию культур, задай эффекты для чата и донатов, подключи вебхуки — и выведи своего гриба в прямой эфир.
          </p>
          <ul className="mt-8 flex flex-col gap-4">
            {PERKS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 rounded-2xl bg-tea-950/20 px-4 py-3.5 ring-1 ring-white/15 backdrop-blur">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/20">{p.icon}</span>
                <span className="text-[0.88rem] font-extrabold leading-snug">{p.text}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-10 font-display text-[0.72rem] font-black uppercase tracking-[0.28em] text-tea-950/70">
            kombucha · twitch · donations
          </div>
        </div>
      </div>
    </div>
  );
}
