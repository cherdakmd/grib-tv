"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, Save } from "lucide-react";

export type SettingsFormInitial = {
  twitchChannel: string;
  twitchBotEnabled: boolean;
  twitchRelayEnabled: boolean;
  daCurrency: string;
  mutateThreshold: number;
  superFeedThreshold: number;
  chatRateLimit: number;
  donationGoalAmount: number;
  donationGoalTitle: string;
  hasSecret: boolean;
};

export default function SettingsForm({ initial }: { initial: SettingsFormInitial }) {
  const router = useRouter();
  const [twitchChannel, setTwitchChannel] = useState(initial.twitchChannel);
  const [twitchBotEnabled, setTwitchBotEnabled] = useState(initial.twitchBotEnabled);
  const [twitchRelayEnabled, setTwitchRelayEnabled] = useState(initial.twitchRelayEnabled);
  const [daCurrency, setDaCurrency] = useState(initial.daCurrency);
  const [mutateThreshold, setMutateThreshold] = useState(initial.mutateThreshold);
  const [superFeedThreshold, setSuperFeedThreshold] = useState(initial.superFeedThreshold);
  const [chatRateLimit, setChatRateLimit] = useState(initial.chatRateLimit ?? 6);
  const [donationGoalAmount, setDonationGoalAmount] = useState(initial.donationGoalAmount ?? 0);
  const [donationGoalTitle, setDonationGoalTitle] = useState(initial.donationGoalTitle ?? "");
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/integrations/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          twitchChannel,
          twitchBotEnabled,
          twitchRelayEnabled,
          daCurrency,
          mutateThreshold: Number(mutateThreshold),
          superFeedThreshold: Number(superFeedThreshold),
          chatRateLimit: Number(chatRateLimit),
          donationGoalAmount: Number(donationGoalAmount),
          donationGoalTitle,
          ...(secret.trim() ? { daWebhookSecret: secret.trim() } : {}),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Не удалось сохранить");
      setSecret("");
      setSaved(true);
      router.refresh();
      setTimeout(() => setSaved(false), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={onSave} className="flex flex-col gap-4">
      {error && <div className="rounded-xl border border-berry/25 bg-berry/10 px-4 py-2.5 text-sm font-bold text-berry">{error}</div>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="set-channel">
            Twitch-канал
          </label>
          <input id="set-channel" className="field-input" value={twitchChannel} onChange={(e) => setTwitchChannel(e.target.value.replace(/^@/, ""))} maxLength={40} placeholder="grib_lab_tv" />
        </div>
        <div>
          <label className="field-label" htmlFor="set-currency">
            Валюта донатов
          </label>
          <select id="set-currency" className="field-input" value={daCurrency} onChange={(e) => setDaCurrency(e.target.value)}>
            <option value="RUB">RUB — ₽</option>
            <option value="USD">USD — $</option>
            <option value="EUR">EUR — €</option>
            <option value="KZT">KZT — ₸</option>
            <option value="UAH">UAH — ₴</option>
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="set-super">
            Порог «Царской подачи», ₽
          </label>
          <input id="set-super" type="number" min={1} className="field-input" value={superFeedThreshold} onChange={(e) => setSuperFeedThreshold(Number(e.target.value))} />
        </div>
        <div>
          <label className="field-label" htmlFor="set-mutate">
            Порог мифической мутации, ₽
          </label>
          <input id="set-mutate" type="number" min={1} className="field-input" value={mutateThreshold} onChange={(e) => setMutateThreshold(Number(e.target.value))} />
        </div>
        <div>
          <label className="field-label" htmlFor="set-ratelimit">
            Антиспам: команд в минуту с одного зрителя
          </label>
          <input
            id="set-ratelimit"
            type="number"
            min={0}
            max={120}
            className="field-input"
            value={chatRateLimit}
            onChange={(e) => setChatRateLimit(Number(e.target.value))}
          />
          <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">0 — без лимита. Действует вместе с кулдаунами команд.</p>
        </div>
        <div>
          <label className="field-label" htmlFor="set-goal-amount">
            Цель донатов за эфир, {daCurrency === "RUB" ? "₽" : daCurrency}
          </label>
          <input
            id="set-goal-amount"
            type="number"
            min={0}
            className="field-input"
            value={donationGoalAmount}
            onChange={(e) => setDonationGoalAmount(Number(e.target.value))}
          />
          <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">0 — цель скрыта. Прогресс и топ донатеров считаются автоматически.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="set-goal-title">
            Название цели
          </label>
          <input
            id="set-goal-title"
            className="field-input"
            maxLength={120}
            placeholder="Например: Новый SCOBY к пятнице"
            value={donationGoalTitle}
            onChange={(e) => setDonationGoalTitle(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="set-secret">
            Секрет вебхука DonationAlerts {initial.hasSecret && <span className="normal-case text-leaf">· задан (оставь пустым, чтобы не менять)</span>}
          </label>
          <input id="set-secret" type="password" className="field-input font-mono" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={initial.hasSecret ? "••••••••••••" : "необязательно — проверка x-webhook-secret"} autoComplete="off" />
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-twitch/20 bg-twitch/[0.06] px-4 py-3">
          <input type="checkbox" checked={twitchBotEnabled} onChange={(e) => setTwitchBotEnabled(e.target.checked)} className="h-5 w-5 accent-[#9146ff]" />
          <span className="text-[0.85rem] font-extrabold text-twitch-deep">Слушать Twitch-чат (симулятор команд включён)</span>
        </label>
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-tea-700/15 bg-cream-50/80 px-4 py-3">
          <input type="checkbox" checked={twitchRelayEnabled} onChange={(e) => setTwitchRelayEnabled(e.target.checked)} className="h-5 w-5 accent-tea-600" />
          <span className="text-[0.85rem] font-bold text-tea-800">
            Подключиться к настоящему чату Twitch (IRC-релей, работает без API-ключей)
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center justify-center gap-2 self-start rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-7 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
      >
        {pending ? <Loader2 size={18} className="animate-spin" /> : saved ? <Check size={18} /> : <Save size={18} />}
        {saved ? "Сохранено!" : "Сохранить настройки"}
      </button>
    </form>
  );
}
