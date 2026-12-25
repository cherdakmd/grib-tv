"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound, Loader2, Lock, Mail, UserPlus, User as UserIcon } from "lucide-react";

export default function RegisterForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (username.trim().length < 3) return setError("Ник должен быть не короче 3 символов.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Похоже, email указан с опечаткой.");
    if (password.length < 6) return setError("Пароль должен быть не короче 6 символов.");
    if (password !== confirm) return setError("Пароли не совпадают.");

    setPending(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), email: email.trim(), password }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Не удалось создать аккаунт");
      router.push("/mushrooms");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка регистрации");
      setPending(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && (
        <div className="pop-in rounded-xl border border-berry/25 bg-berry/10 px-4 py-3 text-sm font-bold text-berry">{error}</div>
      )}

      <div>
        <label className="field-label" htmlFor="reg-username">
          Ник стримера / зрителя
        </label>
        <div className="relative">
          <UserIcon size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
          <input id="reg-username" className="field-input pl-11" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="grib_fan_2026" maxLength={24} autoComplete="username" required />
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="reg-email">
          Email
        </label>
        <div className="relative">
          <Mail size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
          <input id="reg-email" type="email" className="field-input pl-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@twitch.tv" autoComplete="email" required />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="reg-password">
            Пароль
          </label>
          <div className="relative">
            <KeyRound size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
            <input id="reg-password" type="password" className="field-input pl-11" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Минимум 6 символов" autoComplete="new-password" required />
          </div>
        </div>
        <div>
          <label className="field-label" htmlFor="reg-confirm">
            Повтори пароль
          </label>
          <div className="relative">
            <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-tea-700/50" />
            <input id="reg-confirm" type="password" className="field-input pl-11" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Ещё разок" autoComplete="new-password" required />
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3.5 font-display text-[0.85rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
      >
        {pending ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
        Создать аккаунт
      </button>
    </form>
  );
}
