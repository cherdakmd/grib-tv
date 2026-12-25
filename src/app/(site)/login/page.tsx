import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, Sparkles } from "lucide-react";
import LoginForm from "@/components/LoginForm";
import MushroomTank from "@/components/MushroomTank";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Вход" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect("/mushrooms");

  return (
    <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:py-16">
      <div className="relative hidden min-h-[560px] flex-col justify-between overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#4a2c10] via-[#2c1908] to-[#160b03] p-10 shadow-2xl lg:flex">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-tea-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-twitch/25 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-[0.68rem] font-black uppercase tracking-[0.2em] text-tea-200 ring-1 ring-white/15">
            <Sparkles size={13} /> Грибная лаборатория
          </span>
          <h2 className="mt-6 max-w-md font-display text-4xl font-black leading-[1.12] text-cream-50">
            Твой SCOBY <span className="text-gradient-light">заждался</span>
          </h2>
          <p className="mt-4 max-w-sm text-[0.92rem] font-semibold leading-relaxed text-cream-200/70">
            Вход открывает пульт управления: грибы, каталог эффектов, вебхуки Twitch и DonationAlerts и полный журнал эфира.
          </p>
        </div>
        <div className="relative mx-auto -my-6 w-full max-w-[280px]">
          <MushroomTank
            name="Бабуля"
            teaType="black"
            liquidColor="#c07a2c"
            growth={54}
            happiness={81}
            stage="mature"
            mutation={0}
            look={{ tagline: "Бабушка всех SCOBY", jarShape: "classic", scobyTone: "cream", eyeStyle: "dot", accessory: "glasses", pattern: "rings", fizz: 5 }}
            className="h-auto w-full drop-shadow-2xl"
          />
        </div>
        <div className="relative flex items-center gap-2 text-[0.78rem] font-bold text-cream-200/60">
          <ShieldCheck size={16} className="text-[#a9e06b]" />
          Сессия защищена JWT в httpOnly-cookie. Демо-аккаунт: demo@grib.lab / demo1234
        </div>
      </div>

      <div className="grib-card p-6 sm:p-10">
        <h1 className="font-display text-2xl font-black text-tea-950 sm:text-[1.7rem]">С возвращением в лабораторию</h1>
        <p className="mt-2 text-[0.9rem] font-semibold text-tea-900/60">
          Войди, чтобы управлять грибами, эффектами и интеграциями стрима.
        </p>
        <div className="mt-7">
          <LoginForm />
        </div>
        <p className="mt-7 text-center text-[0.88rem] font-bold text-tea-900/60">
          Нет аккаунта?{" "}
          <Link href="/register" className="font-black text-tea-700 underline decoration-tea-400/60 underline-offset-4 transition hover:text-tea-600">
            Зарегистрироваться
          </Link>
        </p>
      </div>
    </div>
  );
}
