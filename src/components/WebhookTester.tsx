"use client";

import { useState } from "react";
import { Loader2, Send, Terminal } from "lucide-react";
import { cn } from "@/lib/game";

export default function WebhookTester({
  kind,
  endpoint,
  token,
  tone = "dark",
}: {
  kind: "da" | "twitch" | "generic";
  endpoint: string;
  token?: string;
  tone?: "dark" | "light";
}) {
  const [pending, setPending] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  // DA form
  const [username, setUsername] = useState("TestDonator");
  const [amount, setAmount] = useState(1500);
  const [message, setMessage] = useState("Тестовый донат! Мутируй Бабулю");

  // Twitch form: тестовый выкуп награды за баллы канала
  const [viewer, setViewer] = useState("test_viewer");
  const [rewardTitle, setRewardTitle] = useState("Гриб.TV: подкормить гриб");

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setResponse(null);
    try {
      const body =
        kind === "generic"
          ? {
              id: `test-${Date.now()}`,
              username,
              message,
              amount: Number(amount),
              currency: "RUB",
            }
          : kind === "da"
          ? {
              id: `test-${Date.now()}`,
              name: "donation",
              username,
              message,
              message_type: "text",
              amount: Number(amount),
              currency: "RUB",
              is_shown: 1,
            }
          : {
              subscription: { type: "channel.channel_points_custom_reward_redemption.add" },
              event: {
                id: `test-redemption-${Date.now()}`,
                user_name: viewer,
                user_login: viewer,
                user_input: "Тестовая награда из панели",
                status: "UNFULFILLED",
                reward: { title: rewardTitle, cost: 300, prompt: "" },
              },
            };

      const url = kind === "generic" && token ? `${endpoint}?token=${encodeURIComponent(token)}` : endpoint;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setStatus(res.status);
      const text = await res.text();
      try {
        setResponse(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponse(text);
      }
    } catch (err) {
      setStatus(0);
      setResponse(err instanceof Error ? err.message : "Network error");
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={send}
      className={cn(
        "mt-4 flex flex-col gap-3 rounded-2xl border p-4",
        tone === "dark" ? "border-white/15 bg-black/15" : "border-tea-700/15 bg-cream-100/70",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-2 text-[0.72rem] font-black uppercase tracking-[0.16em]",
          tone === "dark" ? "text-white/85" : "text-tea-700",
        )}
      >
        <Terminal size={14} /> Тестовый запрос на вебхук
      </p>

      {kind === "da" || kind === "generic" ? (
        <div className="grid gap-2.5 sm:grid-cols-[1fr_130px]">
          <input className="field-input py-2 text-sm" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username донатера" />
          <input className="field-input py-2 text-sm" type="number" min={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} placeholder="amount" />
          <input className="field-input py-2 text-sm sm:col-span-2" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="message" />
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-[180px_1fr]">
          <input className="field-input py-2 text-sm" value={viewer} onChange={(e) => setViewer(e.target.value)} placeholder="user_name" />
          <input
            className="field-input py-2 text-sm"
            value={rewardTitle}
            onChange={(e) => setRewardTitle(e.target.value)}
            placeholder="Название награды за баллы"
          />
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-tea-950 px-5 py-2.5 text-[0.78rem] font-black uppercase tracking-wide text-cream-50 transition hover:bg-tea-800 active:scale-95 disabled:opacity-60"
      >
        {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        Отправить {kind === "twitch" ? "выкуп награды" : "донат"}
      </button>

      {response !== null && (
        <pre className="max-h-56 overflow-auto rounded-xl bg-tea-950 p-3.5 font-mono text-[0.68rem] leading-relaxed text-[#b9f0c8]">
          {status !== null && (
            <span className={status < 300 ? "text-[#9bd15f]" : "text-[#ff8fa8]"}>{`HTTP ${status}\n`}</span>
          )}
          {response}
        </pre>
      )}
    </form>
  );
}
