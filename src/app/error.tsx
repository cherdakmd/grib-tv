"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Home, RefreshCw, TriangleAlert } from "lucide-react";

// ===========================================================================
// error.tsx — граница ошибок для всего приложения.
//
// Без неё любой сбой рендера превращался в английское «Application error:
// a client-side exception has occurred» на системном фоне. Теперь стример
// видит по-русски, что случилось, может повторить попытку и уйти на главную.
// ===========================================================================

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // В консоль — для диагностики в десктоп-приложении, где нет DevTools.
    console.error("Ошибка рендера:", error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:py-32">
      <span className="grid h-20 w-20 place-items-center rounded-3xl bg-berry/10 text-berry">
        <TriangleAlert size={38} />
      </span>
      <p className="mt-8 font-display text-[0.72rem] font-black uppercase tracking-[0.3em] text-tea-500">
        Что-то сломалось
      </p>
      <h1 className="mt-3 font-display text-4xl font-black leading-tight text-tea-950 sm:text-5xl">
        Гриб поперхнулся
      </h1>
      <p className="mt-4 max-w-md text-[0.95rem] font-semibold leading-relaxed text-tea-900/60">
        Страница не смогла открыться. Чаще всего помогает повторить — данные и настройки не потеряны.
        Если ошибка повторяется, откройте «Настройки → Данные и приложение → Здоровье сервера».
      </p>
      {error.digest && (
        <p className="mt-3 rounded-xl bg-tea-950/[0.05] px-3 py-1.5 font-mono text-[0.7rem] font-bold text-tea-800/60">
          код ошибки: {error.digest}
        </p>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 to-tea-400 px-7 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-lg transition hover:brightness-105 active:scale-95"
        >
          <RefreshCw size={17} /> Попробовать снова
        </button>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-tea-950/15 bg-white/70 px-7 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-tea-950 transition hover:border-tea-950/40 active:scale-95"
        >
          <Home size={17} /> На главную
        </Link>
      </div>
    </div>
  );
}
