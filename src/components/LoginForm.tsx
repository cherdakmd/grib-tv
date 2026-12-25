"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound, Loader2, LogIn, Mail, Sparkles } from "lucide-react";

export default function LoginForm() {
  const router = useRouter();
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doLogin = async (acc: string, pw: string) => {
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: acc, password: pw }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Не удалось войти");
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next && next.startsWith("/") ? next : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка входа");
      setPending(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void doLogin(account, password);
  };

  const fillDemo = () => {
    setAccount("demo@grib.lab");
    setPassword("demo1234");
    void doLogin("demo@grib.lab", "demo1234");
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && (
        <div className="pop-in rounded-xl border border-berry/25 bg-berry/10 px-4 py-3 text-sm font-bold text-berry">{error}</div>
      )}

      <div>
        <label className="field-label" htmlFor="login-account">
          Email или ник
        </label>
        <div className="relative">
          <Mail size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
          <input
            id="login-account"
            className="field-input pl-11"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            placeholder="demo@grib.lab"
            autoComplete="username"
            required
          />
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="login-password">
          Пароль
        </label>
        <div className="relative">
          <KeyRound size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
          <input
            id="login-password"
            type="password"
            className="field-input pl-11"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            required
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3.5 font-display text-[0.85rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
      >
        {pending ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
        Войти в лабораторию
      </button>

      <button
        type="button"
        onClick={fillDemo}
        disabled={pending}
        className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-twitch/40 bg-twitch/[0.06] px-6 py-3 text-[0.82rem] font-extrabold text-twitch-deep transition hover:border-twitch hover:bg-twitch hover:text-white active:scale-[0.99] disabled:opacity-60"
      >
        <Sparkles size={17} />
        Демо-вход в один клик (demo / demo1234)
      </button>
    </form>
  );
}
