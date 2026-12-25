"use client";

import { useCallback, useEffect, useState } from "react";
import { Gift, Loader2, Plus, RefreshCw, Save, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/game";
import type { ChannelRewardView, RewardEffectPreset, RewardsStatus } from "@/lib/twitch-rewards";

type Row = { effectCode: string; title: string; cost: number; enabled: boolean; twitchRewardId: string };

type State = RewardsStatus & { presets?: RewardEffectPreset[] };

/**
 * Channel Points rewards card: the streamer picks effects, we create native
 * Twitch rewards through Helix and poll redemptions into the mushroom.
 */
export default function ChannelRewardsCard({ authed }: { authed: boolean }) {
  const [state, setState] = useState<State | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/channel-rewards", { cache: "no-store" });
      const j = (await res.json()) as State;
      setState(j);
      setRows(
        j.rewards.map((r: ChannelRewardView) => ({
          effectCode: r.effectCode,
          title: r.title,
          cost: r.cost,
          enabled: r.enabled,
          twitchRewardId: r.twitchRewardId,
        })),
      );
    } catch {
      setMessage({ tone: "err", text: "Не удалось загрузить награды за баллы." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (action: "save" | "sync" | "poll") => {
      setBusy(action);
      setMessage(null);
      try {
        const body: Record<string, unknown> = { action };
        if (action === "save") body.plan = rows;
        const res = await fetch("/api/channel-rewards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
        if (action === "save") {
          setMessage({ tone: "ok", text: "План наград сохранён. Теперь «Создать в Twitch»." });
          await load();
        } else if (action === "sync") {
          const created = Number(j.created ?? 0);
          const updated = Number(j.updated ?? 0);
          setMessage({
            tone: "ok",
            text: `Синхронизировано: создано ${created}, обновлено ${updated}. Награды видны зрителям в Twitch.`,
          });
          await load();
        } else {
          setMessage({
            tone: "ok",
            text: `Опрос: исполнено ${Number(j.processed ?? 0)}, пропущено ${Number(j.skipped ?? 0)}.`,
          });
        }
      } catch (e) {
        setMessage({ tone: "err", text: e instanceof Error ? e.message : "Ошибка запроса" });
      } finally {
        setBusy(null);
      }
    },
    [load, rows],
  );

  const addPreset = (preset: RewardEffectPreset) => {
    setRows((prev) =>
      prev.some((r) => r.effectCode === preset.effectCode)
        ? prev
        : [...prev, { effectCode: preset.effectCode, title: preset.title, cost: preset.cost, enabled: true, twitchRewardId: "" }],
    );
  };

  const saveDisabled = !authed || busy !== null;

  return (
    <div className="grib-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-twitch/12 text-twitch-deep">
          <Gift size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[1.02rem] font-black text-tea-950">Награды за баллы канала</h3>
          <p className="text-[0.7rem] font-bold text-tea-800/60">
            Зрители тратят Channel Points — гриб получает эффект. Нужен скоуп{" "}
            <span className="font-mono">channel:manage:redemptions</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void post("poll")}
          disabled={!authed || busy !== null}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-tea-700/15 bg-cream-50 px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-twitch/40 hover:text-twitch-deep disabled:opacity-50"
          title="Проверить невыполненные награды прямо сейчас"
        >
          {busy === "poll" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          Опрос
        </button>
      </div>

      {state && !state.canManage && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.75rem] font-bold text-[#8a5a10]">
          <TriangleAlert size={13} className="mr-1 inline" />
          {state.error ?? "Twitch ещё не готов к наградам."}
        </div>
      )}

      {state && state.canManage && (
        <p className="mt-2 text-[0.7rem] font-bold text-tea-800/60">
          Канал: <span className="font-mono text-tea-950">{state.login ?? "—"}</span>
          {state.lastSyncAt && ` · последняя синхронизация ${new Date(state.lastSyncAt).toLocaleString("ru-RU")}`}
        </p>
      )}

      <div className="mt-3.5 flex flex-col gap-2">
        {rows.length === 0 && (
          <p className="rounded-xl border border-dashed border-tea-700/20 px-3 py-3 text-center text-[0.74rem] font-bold text-tea-800/50">
            Пока пусто — добавьте пресеты ниже или создайте награду вручную.
          </p>
        )}
        {rows.map((row, idx) => (
          <div key={`${row.effectCode}-${idx}`} className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-50/80 p-2 ring-1 ring-tea-700/10">
            <span className="rounded-lg bg-twitch/10 px-2 py-1 font-mono text-[0.66rem] font-extrabold text-twitch-deep">
              {row.effectCode}
            </span>
            <input
              value={row.title}
              maxLength={45}
              onChange={(e) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))}
              className="min-w-[9rem] flex-1 rounded-lg border border-tea-700/12 bg-white px-2 py-1 text-[0.76rem] font-bold text-tea-950 outline-none focus:border-twitch/50"
              aria-label="Название награды"
            />
            <input
              type="number"
              min={1}
              max={100000}
              value={row.cost}
              onChange={(e) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, cost: Number(e.target.value) } : r)))}
              className="w-[5.5rem] rounded-lg border border-tea-700/12 bg-white px-2 py-1 text-[0.76rem] font-extrabold text-tea-950 outline-none focus:border-twitch/50"
              aria-label="Стоимость в баллах"
            />
            <label className="flex items-center gap-1 text-[0.68rem] font-extrabold text-tea-800/70">
              <input
                type="checkbox"
                checked={row.enabled}
                onChange={(e) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, enabled: e.target.checked } : r)))}
                className="accent-twitch"
              />
              вкл
            </label>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[0.6rem] font-black uppercase",
                row.twitchRewardId ? "bg-tea-500/15 text-tea-700" : "bg-amber-500/15 text-[#8a5a10]",
              )}
            >
              {row.twitchRewardId ? "создана" : "не создана"}
            </span>
            <button
              type="button"
              onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
              className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-tea-800/45 transition hover:bg-berry/10 hover:text-berry"
              aria-label="Удалить награду"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {(state?.presets ?? []).map((preset) => (
          <button
            key={preset.effectCode}
            type="button"
            onClick={() => addPreset(preset)}
            className="inline-flex items-center gap-1 rounded-full border border-twitch/25 bg-twitch/[0.07] px-2.5 py-1 text-[0.68rem] font-extrabold text-twitch-deep transition hover:bg-twitch hover:text-white"
          >
            <Plus size={12} /> {preset.title.replace("Гриб.TV: ", "")} · {preset.cost}
          </button>
        ))}
      </div>

      {message && (
        <p
          className={cn(
            "mt-3 rounded-xl px-3 py-2 text-[0.76rem] font-bold",
            message.tone === "ok" ? "bg-tea-500/12 text-tea-800" : "bg-berry/10 text-berry",
          )}
        >
          {message.text}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void post("save")}
          disabled={saveDisabled}
          className="inline-flex items-center gap-1.5 rounded-xl bg-tea-700 px-3.5 py-2 text-[0.76rem] font-extrabold text-cream-50 transition hover:bg-tea-600 disabled:opacity-50"
        >
          {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Сохранить план
        </button>
        <button
          type="button"
          onClick={() => void post("sync")}
          disabled={!authed || busy !== null}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-twitch to-twitch-deep px-3.5 py-2 text-[0.76rem] font-extrabold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          {busy === "sync" ? <Loader2 size={14} className="animate-spin" /> : <Gift size={14} />}
          Создать в Twitch
        </button>
      </div>

      {!authed && (
        <p className="mt-2 text-[0.7rem] font-bold text-berry">
          Войдите в аккаунт стримера, чтобы управлять наградами.
        </p>
      )}
      <p className="mt-2 text-[0.68rem] font-semibold leading-relaxed text-tea-800/55">
        {state?.pendingHint ??
          "Награды опрашиваются автоматически, пока приложение открыто на стриме. Каждое искупление выполняется один раз — повторный опрос не дублирует эффект."}
      </p>
    </div>
  );
}
