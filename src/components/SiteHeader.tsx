"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Menu, Plus, X } from "lucide-react";
import Logo from "./Logo";
import SoundToggle from "./SoundToggle";
import { cn, initials } from "@/lib/game";
import { desktopBridge } from "@/lib/desktop";
import { DEFAULT_SOUND, type SoundSettings } from "@/lib/sound";

export type HeaderSession = { id: string; username: string; displayName: string; role: string } | null;

const LINKS = [
  { href: "/", label: "Симулятор" },
  { href: "/mushrooms", label: "Грибы" },
  { href: "/effects", label: "Эффекты" },
  { href: "/history", label: "Журнал" },
  { href: "/goals", label: "Цели" },
  { href: "/stats", label: "Статистика" },
  { href: "/overlay-studio", label: "Оверлей" },
  { href: "/look", label: "Гардероб" },
  { href: "/sound", label: "Звук" },
  { href: "/setup", label: "Мастер" },
  { href: "/integrations", label: "Интеграции" },
  { href: "/download", label: "Скачать" },
];

export default function SiteHeader({
  session,
  sound = DEFAULT_SOUND,
}: {
  session: HeaderSession;
  sound?: SoundSettings;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);

  // In the Electron app the bridge is present → show the "ПК-версия" chip.
  useEffect(() => {
    const bridge = desktopBridge();
    if (bridge) {
      bridge
        .version()
        .then((v) => setDesktopVersion(v))
        .catch(() => setDesktopVersion(""));
    }
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <header className="sticky top-0 z-50">
      <div
        className={cn(
          "absolute inset-0 -z-10 border-b transition-all duration-300",
          scrolled || open
            ? "border-tea-700/10 bg-cream-50/85 shadow-[0_10px_36px_-20px_rgba(58,30,13,0.5)] backdrop-blur-xl"
            : "border-transparent bg-gradient-to-b from-cream-50/80 to-transparent",
        )}
      />
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="Гриб.ТВ — на главную" className="transition-transform hover:scale-[1.02] active:scale-95">
          <Logo />
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Основная навигация">
          {LINKS.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-2 text-[0.82rem] font-extrabold transition-all",
                  active ? "bg-tea-950 text-cream-50 shadow-[0_10px_24px_-12px_rgba(36,18,6,0.9)]" : "text-tea-900/60 hover:bg-tea-950/5 hover:text-tea-950",
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <SoundToggle initial={sound} />
          {desktopVersion !== null && (
            <span
              className="hidden items-center gap-1.5 rounded-full border border-leaf/30 bg-leaf/10 px-3 py-1.5 text-[0.68rem] font-black uppercase tracking-wider text-[#3f6b28] lg:inline-flex"
              title="Вы запустили приложение Гриб.TV для ПК"
            >
              ПК-версия{desktopVersion ? ` · ${desktopVersion}` : ""}
            </span>
          )}
          {session ? (
            <>
              <Link
                href="/mushrooms/new"
                className="hidden items-center gap-1.5 rounded-full bg-gradient-to-r from-tea-600 to-tea-400 px-4 py-2.5 text-[0.8rem] font-black text-white shadow-[0_12px_28px_-12px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-95 md:inline-flex"
              >
                <Plus size={16} strokeWidth={3} />
                Новый гриб
              </Link>
              <span className="hidden items-center gap-2 rounded-full border border-tea-700/15 bg-white/70 py-1 pl-1 pr-3 shadow-sm sm:inline-flex">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-twitch to-twitch-deep font-display text-[0.78rem] font-black text-white">
                  {initials(session.displayName || session.username)}
                </span>
                <span className="max-w-[120px] truncate text-[0.8rem] font-extrabold text-tea-950">
                  {session.displayName || session.username}
                </span>
              </span>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                title="Выйти из аккаунта"
                aria-label="Выйти из аккаунта"
                className="grid h-10 w-10 place-items-center rounded-full border border-berry/25 bg-berry/[0.07] text-berry transition hover:bg-berry hover:text-white active:scale-95 disabled:opacity-60"
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full px-3.5 py-2 text-[0.82rem] font-extrabold text-tea-900/70 transition hover:bg-tea-950/5 hover:text-tea-950 sm:px-4"
              >
                Войти
              </Link>
              <Link
                href="/register"
                className="hidden items-center gap-1.5 rounded-full bg-tea-950 px-4 py-2.5 text-[0.82rem] font-black text-cream-50 shadow-[0_12px_28px_-14px_rgba(36,18,6,1)] transition hover:bg-tea-800 active:scale-95 sm:inline-flex"
              >
                Регистрация
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? "Закрыть меню" : "Открыть меню"}
            aria-expanded={open}
            className="grid h-10 w-10 place-items-center rounded-full border border-tea-700/15 bg-white/80 text-tea-900 shadow-sm transition active:scale-95 lg:hidden"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="pop-in border-t border-tea-700/10 bg-cream-50/95 backdrop-blur-xl lg:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4" aria-label="Мобильная навигация">
            {LINKS.map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "flex items-center justify-between rounded-2xl px-4 py-3 text-[0.95rem] font-extrabold transition",
                    active ? "bg-tea-950 text-cream-50" : "text-tea-900/75 hover:bg-tea-950/5",
                  )}
                >
                  {l.label}
                  <span className="text-tea-400">→</span>
                </Link>
              );
            })}
            {!session && (
              <Link href="/register" className="mt-2 rounded-2xl bg-gradient-to-r from-tea-600 to-tea-400 px-4 py-3 text-center font-display text-sm font-black uppercase text-white">
                Создать аккаунт
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
