"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Save, Sparkles } from "lucide-react";
import { cn, type EffectDTO } from "@/lib/game";
import EffectIcon, { ICON_CHOICES } from "./EffectIcon";

type State = {
  code: string;
  label: string;
  description: string;
  icon: string;
  source: string;
  minAmount: number;
  cooldownSeconds: number;
  globalCooldownSeconds: number;
  sortOrder: number;
  special: string;
  enabled: boolean;
  dHealth: number;
  dHappiness: number;
  dFermentation: number;
  dGrowth: number;
  dSugar: number;
  dToxicity: number;
};

function fromEffect(e?: EffectDTO | null): State {
  return {
    code: e?.code ?? "",
    label: e?.label ?? "",
    description: e?.description ?? "",
    icon: e?.icon ?? "Sparkles",
    source: e?.source ?? "free",
    minAmount: e?.minAmount ?? 0,
    cooldownSeconds: e?.cooldownSeconds ?? 3,
    globalCooldownSeconds: e?.globalCooldownSeconds ?? 0,
    sortOrder: e?.sortOrder ?? 100,
    special: e?.special ?? "",
    enabled: e?.enabled ?? true,
    dHealth: e?.deltas?.health ?? 0,
    dHappiness: e?.deltas?.happiness ?? 0,
    dFermentation: e?.deltas?.fermentation ?? 0,
    dGrowth: e?.deltas?.growth ?? 0,
    dSugar: e?.deltas?.sugarGrams ?? 0,
    dToxicity: e?.deltas?.toxicity ?? 0,
  };
}

function DeltaNumber({ label, value, onChange, tone }: { label: string; value: number; onChange: (v: number) => void; tone: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-700">{label}</span>
      <input
        type="number"
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn("field-input py-2 font-display text-sm font-black", tone)}
      />
    </label>
  );
}

export default function EffectForm({ initial, effectId }: { initial?: EffectDTO | null; effectId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(effectId);
  const [form, setForm] = useState<State>(() => fromEffect(initial));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof State>(k: K, v: State[K]) => setForm((f) => ({ ...f, [k]: v }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[a-z0-9_]{3,40}$/.test(form.code)) {
      setError("Код эффекта: латиница, цифры и нижнее подчёркивание (3–40 символов).");
      return;
    }
    if (form.label.trim().length < 2) {
      setError("Укажи название эффекта.");
      return;
    }
    setPending(true);
    const payload = {
      code: form.code,
      label: form.label.trim(),
      description: form.description.trim(),
      icon: form.icon,
      source: form.source,
      minAmount: Number(form.minAmount) || 0,
      cooldownSeconds: Number(form.cooldownSeconds) || 0,
      globalCooldownSeconds: Number(form.globalCooldownSeconds) || 0,
      sortOrder: Number(form.sortOrder) || 0,
      special: form.special || null,
      enabled: form.enabled,
      deltas: {
        health: Number(form.dHealth) || 0,
        happiness: Number(form.dHappiness) || 0,
        fermentation: Number(form.dFermentation) || 0,
        growth: Number(form.dGrowth) || 0,
        sugarGrams: Number(form.dSugar) || 0,
        toxicity: Number(form.dToxicity) || 0,
      },
    };
    try {
      const res = await fetch(isEdit ? `/api/effects/${effectId}` : "/api/effects", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось сохранить (${res.status})`);
      router.push("/effects");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
      setPending(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="grib-card flex flex-col gap-5 p-5 sm:p-7">
      {error && (
        <div className="pop-in rounded-xl border border-berry/25 bg-berry/10 px-4 py-3 text-sm font-bold text-berry">{error}</div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="e-code">
            Код (движок) *
          </label>
          <input
            id="e-code"
            className="field-input font-mono"
            value={form.code}
            onChange={(e) => set("code", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            placeholder="my_cool_effect"
            maxLength={40}
            disabled={isEdit}
          />
          {isEdit && <p className="mt-1 text-[0.68rem] font-bold text-tea-800/50">Код нельзя изменить после создания.</p>}
        </div>
        <div>
          <label className="field-label" htmlFor="e-label">
            Название *
          </label>
          <input id="e-label" className="field-input" value={form.label} onChange={(e) => set("label", e.target.value)} maxLength={60} placeholder="Подлить чая" />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="e-desc">
            Описание
          </label>
          <textarea
            id="e-desc"
            rows={2}
            className="field-input resize-none"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={200}
            placeholder="Что эффект делает с грибом?"
          />
        </div>
      </div>

      <div>
        <span className="field-label">Иконка</span>
        <div className="grid grid-cols-9 gap-1.5 max-sm:grid-cols-6">
          {ICON_CHOICES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => set("icon", name)}
              aria-label={name}
              className={cn(
                "grid aspect-square place-items-center rounded-xl border transition active:scale-90",
                form.icon === name
                  ? "border-tea-500 bg-tea-500 text-white shadow-md"
                  : "border-tea-700/15 bg-cream-50/80 text-tea-700 hover:border-tea-400/60 hover:text-tea-600",
              )}
            >
              <EffectIcon name={name} size={18} />
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="field-label" htmlFor="e-source">
            Источник
          </label>
          <select id="e-source" className="field-input" value={form.source} onChange={(e) => set("source", e.target.value)}>
            <option value="free">Бесплатный (чат / кнопки)</option>
            <option value="donation">Донат (DonationAlerts)</option>
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="e-min">
            Мин. донат, ₽
          </label>
          <input id="e-min" type="number" min={0} className="field-input" value={form.minAmount} onChange={(e) => set("minAmount", Number(e.target.value))} disabled={form.source !== "donation"} />
        </div>
        <div>
          <label className="field-label" htmlFor="e-cd">
            Кулдаун, сек
          </label>
          <input id="e-cd" type="number" min={0} max={3600} className="field-input" value={form.cooldownSeconds} onChange={(e) => set("cooldownSeconds", Number(e.target.value))} />
        </div>
        <div>
          <label className="field-label" htmlFor="e-gcd">
            Общий кулдаун (канал), сек
          </label>
          <input id="e-gcd" type="number" min={0} max={3600} className="field-input" value={form.globalCooldownSeconds} onChange={(e) => set("globalCooldownSeconds", Number(e.target.value))} />
        </div>
        <div>
          <label className="field-label" htmlFor="e-sort">
            Порядок
          </label>
          <input id="e-sort" type="number" className="field-input" value={form.sortOrder} onChange={(e) => set("sortOrder", Number(e.target.value))} />
        </div>
        <div>
          <label className="field-label" htmlFor="e-special">
            Спец-действие
          </label>
          <select id="e-special" className="field-input" value={form.special} onChange={(e) => set("special", e.target.value)}>
            <option value="">Нет</option>
            <option value="mutate">Мутация окраски + стадия</option>
            <option value="rainbow">Радуга (как мутация)</option>
            <option value="rename">Переименование</option>
            <option value="reset">Сброс гриба</option>
          </select>
        </div>
        <div className="flex items-end pb-1">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input type="checkbox" checked={form.enabled} onChange={(e) => set("enabled", e.target.checked)} className="h-5 w-5 accent-tea-600" />
            <span className="text-[0.82rem] font-extrabold text-tea-800">Эффект включён</span>
          </label>
        </div>
      </div>

      <div>
        <span className="field-label">Изменения характеристик (дельты)</span>
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-tea-700/10 bg-cream-50/70 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <DeltaNumber label="Здоровье" value={form.dHealth} onChange={(v) => set("dHealth", v)} tone="text-[#3f6b28]" />
          <DeltaNumber label="Рост" value={form.dGrowth} onChange={(v) => set("dGrowth", v)} tone="text-tea-700" />
          <DeltaNumber label="Настроение" value={form.dHappiness} onChange={(v) => set("dHappiness", v)} tone="text-[#b06f0c]" />
          <DeltaNumber label="Брожение" value={form.dFermentation} onChange={(v) => set("dFermentation", v)} tone="text-twitch-deep" />
          <DeltaNumber label="Сахар, г" value={form.dSugar} onChange={(v) => set("dSugar", v)} tone="text-[#b5476a]" />
          <DeltaNumber label="Токсичность" value={form.dToxicity} onChange={(v) => set("dToxicity", v)} tone="text-[#6f8f3a]" />
        </div>
        <p className="mt-1.5 text-[0.7rem] font-semibold text-tea-800/55">Отрицательные значения уменьшают показатель. Итоговые значения аккуратно ограничиваются движком (0–100).</p>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3.5 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
      >
        {pending ? <Loader2 size={18} className="animate-spin" /> : isEdit ? <Save size={18} /> : <Sparkles size={18} />}
        {isEdit ? "Сохранить эффект" : "Создать эффект"}
      </button>
    </form>
  );
}
