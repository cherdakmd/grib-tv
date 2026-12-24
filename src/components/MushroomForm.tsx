"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Save, Sparkles } from "lucide-react";
import { TEA_OPTIONS, TEA_TYPES, type MushroomDTO } from "@/lib/game";

type FormState = {
  name: string;
  teaType: string;
  liquidColor: string;
  volumeMl: number;
  sugarGrams: number;
  ageDays: number;
  health: number;
  growth: number;
  happiness: number;
  fermentation: number;
  isActive: boolean;
  isPublic: boolean;
  notes: string;
};

function fromMushroom(m?: MushroomDTO | null): FormState {
  return {
    name: m?.name ?? "",
    teaType: m?.teaType ?? "black",
    liquidColor: m?.liquidColor ?? TEA_TYPES.black.liquid,
    volumeMl: m?.volumeMl ?? 1200,
    sugarGrams: m?.sugarGrams ?? 90,
    ageDays: m?.ageDays ?? 10,
    health: m?.health ?? 82,
    growth: m?.growth ?? 35,
    happiness: m?.happiness ?? 70,
    fermentation: m?.fermentation ?? 45,
    isActive: m?.isActive ?? false,
    isPublic: m?.isPublic ?? true,
    notes: m?.notes ?? "",
  };
}

function SliderRow({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  suffix = "",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[0.78rem] font-extrabold text-tea-800">{label}</span>
        <span className="rounded-md bg-tea-500/12 px-2 py-0.5 font-display text-[0.72rem] font-black tabular-nums text-tea-700">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-tea-700/15 accent-tea-600"
      />
    </div>
  );
}

export default function MushroomForm({ initial, mushroomId }: { initial?: MushroomDTO | null; mushroomId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(mushroomId);
  const [form, setForm] = useState<FormState>(() => fromMushroom(initial));
  const [colorTouched, setColorTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const onTeaChange = (tea: string) => {
    setForm((f) => ({ ...f, teaType: tea, liquidColor: colorTouched ? f.liquidColor : TEA_TYPES[tea]?.liquid ?? f.liquidColor }));
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Дай грибу имя — минимум 2 символа.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(isEdit ? `/api/mushrooms/${mushroomId}` : "/api/mushrooms", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, name: form.name.trim(), notes: form.notes.trim() || null }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось сохранить (${res.status})`);
      const id: string = j.mushroom?.id ?? mushroomId;
      router.push(`/mushrooms/${id}`);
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
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="m-name">
            Имя гриба *
          </label>
          <input
            id="m-name"
            className="field-input"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            maxLength={60}
            placeholder="Например: Бабуля, Кефирчик, Ско-би"
            required
          />
        </div>

        <div>
          <label className="field-label" htmlFor="m-tea">
            Сорт чая
          </label>
          <select id="m-tea" className="field-input" value={form.teaType} onChange={(e) => onTeaChange(e.target.value)}>
            {TEA_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="m-color">
            Цвет настоя
          </label>
          <div className="flex items-center gap-2">
            <input
              id="m-color"
              type="color"
              value={form.liquidColor}
              onChange={(e) => {
                setColorTouched(true);
                set("liquidColor", e.target.value);
              }}
              className="h-[46px] w-14 cursor-pointer rounded-xl border border-tea-700/15 bg-white p-1"
            />
            <input
              className="field-input font-mono uppercase"
              value={form.liquidColor}
              maxLength={7}
              onChange={(e) => set("liquidColor", e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="field-label" htmlFor="m-volume">
            Объём банки, мл
          </label>
          <input
            id="m-volume"
            type="number"
            className="field-input"
            min={100}
            max={5000}
            step={50}
            value={form.volumeMl}
            onChange={(e) => set("volumeMl", Number(e.target.value))}
          />
        </div>

        <div>
          <label className="field-label" htmlFor="m-sugar">
            Сахар, грамм
          </label>
          <input
            id="m-sugar"
            type="number"
            className="field-input"
            min={0}
            max={500}
            value={form.sugarGrams}
            onChange={(e) => set("sugarGrams", Number(e.target.value))}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="m-age">
            Возраст культуры, дней
          </label>
          <input
            id="m-age"
            type="number"
            className="field-input"
            min={0}
            max={3650}
            value={form.ageDays}
            onChange={(e) => set("ageDays", Number(e.target.value))}
          />
        </div>
      </div>

      <div className="grid gap-4 rounded-2xl border border-tea-700/10 bg-cream-50/70 p-4 sm:grid-cols-2">
        <SliderRow label="❤️ Здоровье" value={form.health} onChange={(v) => set("health", v)} />
        <SliderRow label="🧬 Рост SCOBY" value={form.growth} onChange={(v) => set("growth", v)} />
        <SliderRow label="✨ Настроение" value={form.happiness} onChange={(v) => set("happiness", v)} />
        <SliderRow label="🫧 Брожение" value={form.fermentation} onChange={(v) => set("fermentation", v)} />
      </div>

      <div>
        <label className="field-label" htmlFor="m-notes">
          Заметки лаборатории
        </label>
        <textarea
          id="m-notes"
          rows={3}
          className="field-input resize-none"
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          maxLength={500}
          placeholder="Характер, рецепт, история появления гриба…"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-tea-700/15 bg-cream-50/80 px-3.5 py-2.5">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => set("isActive", e.target.checked)}
            className="h-4.5 w-4.5 accent-tea-600"
          />
          <span className="text-[0.82rem] font-extrabold text-tea-800">Вывести в эфир симулятора</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-tea-700/15 bg-cream-50/80 px-3.5 py-2.5">
          <input
            type="checkbox"
            checked={form.isPublic}
            onChange={(e) => set("isPublic", e.target.checked)}
            className="h-4.5 w-4.5 accent-tea-600"
          />
          <span className="text-[0.82rem] font-extrabold text-tea-800">Публичный гриб</span>
        </label>

        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 sm:ml-auto"
        >
          {pending ? <Loader2 size={18} className="animate-spin" /> : isEdit ? <Save size={18} /> : <Sparkles size={18} />}
          {isEdit ? "Сохранить изменения" : "Создать гриб"}
        </button>
      </div>
    </form>
  );
}
