import Link from "next/link";
import { Home, Search } from "lucide-react";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:py-32">
      <div className="wiggle-hover">
        <LogoMark size={96} />
      </div>
      <p className="mt-8 font-display text-[0.72rem] font-black uppercase tracking-[0.3em] text-tea-500">Ошибка 404</p>
      <h1 className="mt-3 font-display text-4xl font-black leading-tight text-tea-950 sm:text-5xl">Гриб уполз со страницы</h1>
      <p className="mt-4 max-w-md text-[0.95rem] font-semibold leading-relaxed text-tea-900/60">
        Такой страницы не нашлось — возможно, SCOBY съел ссылку. Вернись в лабораторию или открой симулятор эфира.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 to-tea-400 px-7 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-lg transition hover:brightness-105 active:scale-95"
        >
          <Home size={17} /> На главную
        </Link>
        <Link
          href="/mushrooms"
          className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-tea-950/15 bg-white/70 px-7 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-tea-950 transition hover:border-tea-950/40 active:scale-95"
        >
          <Search size={17} /> К грибам
        </Link>
      </div>
    </div>
  );
}
