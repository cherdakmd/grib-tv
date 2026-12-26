"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Dna,
  Eye,
  FlaskConical,
  Loader2,
  NotebookPen,
  Palette,
  Radio,
  Save,
  Shuffle,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  ACCESSORIES,
  ART_STYLES,
  GROWTH_IDEAL_DAYS,
  GROWTH_PER_HOUR,
  hoursToNextStage,
  OFFLINE_GROWTH_FACTOR,
  NEON_ACCENTS,
  PIXEL_PALETTES,
  EYE_STYLES,
  JAR_SHAPES,
  LOOK_PRESETS,
  PATTERNS,
  SCOBY_TONES,
  TEA_OPTIONS,
  TEA_TYPES,
  cn,
  lookOf,
  stageForGrowth,
  stageMeta,
  type MushroomDTO,
  type MushroomLook,
} from "@/lib/game";
import MushroomTank from "./MushroomTank";

// ===========================================================================
// MushroomStudio — the full SCOBY editor: passport, look, character, stream
// flags and vitals, with the jar re-rendered live from the same component the
// simulator and the OBS overlay use.
// ===========================================================================

type FormState = {
  name: string;
  tagline: string;
  teaType: string;
  liquidColor: string;
  volumeMl: number;
  sugarGrams: number;
  ageDays: number;
  health: number;
  growth: number;
  happiness: number;
  fermentation: number;
  art: string;
  jarShape: string;
  scobyTone: string;
  eyeStyle: string;
  accessory: string;
  pattern: string;
  hat: string;
  clothes: string;
  jarSkin: string;
  replica: string;
  fizz: number;
  neonAccent: string;
  neonScan: boolean;
  pixelPalette: string;
  isActive: boolean;
  isPublic: boolean;
  notes: string;
};

type TabId = "passport" | "look" | "character" | "stream";

const TABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
  { id: "passport", label: "Паспорт", icon: <FlaskConical size={15} /> },
  { id: "look", label: "Внешность", icon: <Palette size={15} /> },
  { id: "character", label: "Характер", icon: <NotebookPen size={15} /> },
  { id: "stream", label: "Эфир", icon: <Radio size={15} /> },
];

function fromMushroom(m?: MushroomDTO | null): FormState {
  const look = lookOf(m);
  return {
    name: m?.name ?? "",
    tagline: look.tagline,
    teaType: m?.teaType ?? "black",
    liquidColor: m?.liquidColor ?? TEA_TYPES.black.liquid,
    volumeMl: m?.volumeMl ?? 1200,
    sugarGrams: m?.sugarGrams ?? 90,
    ageDays: m?.ageDays ?? 10,
    health: m?.health ?? 82,
    growth: m?.growth ?? 35,
    happiness: m?.happiness ?? 70,
    fermentation: m?.fermentation ?? 45,
    art: look.art,
    jarShape: look.jarShape,
    scobyTone: look.scobyTone,
    eyeStyle: look.eyeStyle,
    accessory: look.accessory,
    pattern: look.pattern,
    hat: look.hat,
    clothes: look.clothes,
    jarSkin: look.jarSkin,
    replica: look.replica,
    fizz: look.fizz,
    neonAccent: look.neonAccent,
    neonScan: look.neonScan,
    pixelPalette: look.pixelPalette,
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
        aria-label={label}
      />
    </div>
  );
}

function OptionChips<T extends { label: string; hint?: string }>({
  options,
  value,
  onChange,
  renderSwatch,
}: {
  options: Record<string, T>;
  value: string;
  onChange: (v: string) => void;
  renderSwatch?: (key: string, meta: T) => React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {Object.entries(options).map(([key, meta]) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-pressed={active}
            className={cn(
              "group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.98]",
              active
                ? "border-tea-500/60 bg-tea-500/10 ring-2 ring-tea-500/25"
                : "border-tea-700/12 bg-cream-50/70 hover:border-tea-400/50 hover:bg-cream-100/70",
            )}
          >
            {renderSwatch?.(key, meta)}
            <span className="min-w-0">
              <span className="block truncate text-[0.76rem] font-extrabold text-tea-900">{meta.label}</span>
              {meta.hint && <span className="block truncate text-[0.62rem] font-semibold text-tea-900/45">{meta.hint}</span>}
            </span>
            {active && <Check size={14} className="ml-auto shrink-0 text-tea-600" />}
          </button>
        );
      })}
    </div>
  );
}

// Фон миниатюр в галерее стилей: неону нужен тёмный, акварели — бумажный.
const ART_GALLERY_BG: Record<string, string> = {
  real: "bg-[#2a1909]",
  toon: "bg-[#f2e6cf]",
  pixel: "bg-[#f6ead3]",
  neon: "bg-[#08060f]",
  watercolor: "bg-[#f8f1e4]",
};

// Плашки-иконки для «Стиля графики»: у каждого рендера свой характер.
const ART_ICON: Record<string, string> = {
  real: "radial-gradient(circle at 35% 30%, #fff3d0, #d9b47c 60%, #8b6236)",
  toon: "linear-gradient(160deg,#fff3d0,#e8c89a)",
  pixel: "linear-gradient(160deg,#cdeaf7,#8fc9a8 70%,#6d9b5b)",
  neon: "radial-gradient(circle at 50% 40%, #2a1040, #0a0714)",
};

export default function MushroomStudio({ initial, mushroomId }: { initial?: MushroomDTO | null; mushroomId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(mushroomId);
  const [form, setForm] = useState<FormState>(() => fromMushroom(initial));
  const [tab, setTab] = useState<TabId>("passport");
  const [colorTouched, setColorTouched] = useState(Boolean(initial));
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  };

  const look: MushroomLook = useMemo(
    () => ({
      tagline: form.tagline,
      art: form.art,
      jarShape: form.jarShape,
      scobyTone: form.scobyTone,
      eyeStyle: form.eyeStyle,
      accessory: form.accessory,
      pattern: form.pattern,
      hat: form.hat,
      clothes: form.clothes,
      jarSkin: form.jarSkin,
      replica: form.replica,
      fizz: form.fizz,
      neonAccent: form.neonAccent,
      neonScan: form.neonScan,
      pixelPalette: form.pixelPalette,
    }),
    [
      form.tagline,
      form.art,
      form.jarShape,
      form.scobyTone,
      form.eyeStyle,
      form.accessory,
      form.pattern,
      form.hat,
      form.clothes,
      form.jarSkin,
      form.replica,
      form.fizz,
      form.neonAccent,
      form.neonScan,
      form.pixelPalette,
    ],
  );

  const previewStage = stageForGrowth(form.growth);
  const stage = stageMeta(previewStage);

  const applyPreset = (preset: (typeof LOOK_PRESETS)[number]) => {
    // Обычный пресет меняет внешность, но не отбирает выбранный стиль графики;
    // пресеты-«образы» (Аркада, Киберпанк) переключают и сам стиль.
    setForm((f) => ({ ...f, ...preset.look, art: preset.switchArt ? (preset.look.art ?? f.art) : f.art }));
    setSaved(false);
  };

  const randomize = () => {
    const pick = (keys: string[]): string => keys[Math.floor(Math.random() * keys.length)];
    setForm((f) => ({
      ...f,
      jarShape: pick(Object.keys(JAR_SHAPES)),
      scobyTone: pick(Object.keys(SCOBY_TONES)),
      eyeStyle: pick(Object.keys(EYE_STYLES)),
      accessory: pick(Object.keys(ACCESSORIES)),
      pattern: pick(Object.keys(PATTERNS)),
      fizz: Math.max(1, Math.min(10, Math.round(3 + Math.random() * 7))),
    }));
    setSaved(false);
  };

  const onTeaChange = (tea: string) => {
    setForm((f) => ({ ...f, teaType: tea, liquidColor: colorTouched ? f.liquidColor : TEA_TYPES[tea]?.liquid ?? f.liquidColor }));
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Дай грибу имя — минимум 2 символа.");
      setTab("passport");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(isEdit ? `/api/mushrooms/${mushroomId}` : "/api/mushrooms", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          tagline: form.tagline.trim(),
          notes: form.notes.trim() || null,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Не удалось сохранить (${res.status})`);
      if (!isEdit) {
        const id: string = j.mushroom?.id;
        router.push(`/mushrooms/${id}`);
        router.refresh();
        return;
      }
      setSaved(true);
      setPending(false);
      router.refresh();
      setTimeout(() => setSaved(false), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
      setPending(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
      {/* ------------------------------- PREVIEW ------------------------------ */}
      <section className="grib-card overflow-hidden lg:sticky lg:top-24">
        <div className="relative flex flex-col items-center gap-1 bg-gradient-to-b from-[#3a2410] via-[#2a1909] to-[#1b0e04] px-5 pb-5 pt-6">
          <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[0.6rem] font-black uppercase tracking-[0.18em] text-cream-100 ring-1 ring-white/15">
            <Eye size={12} /> Живой предпросмотр
          </span>
          <MushroomTank
            name={form.name.trim() || "Новый гриб"}
            teaType={form.teaType}
            liquidColor={form.liquidColor}
            growth={form.growth}
            happiness={form.happiness}
            stage={previewStage}
            mutation={initial?.mutation ?? 0}
            look={look}
            className="h-auto w-full max-w-[280px] drop-shadow-[0_28px_40px_rgba(0,0,0,0.5)]"
          />
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[0.62rem] font-extrabold text-cream-100 ring-1 ring-white/15">
              {stage.emoji} {stage.label}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[0.62rem] font-extrabold text-cream-100 ring-1 ring-white/15">
              {JAR_SHAPES[form.jarShape]?.label ?? "Банка"}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[0.62rem] font-extrabold text-cream-100 ring-1 ring-white/15">
              🫧 {form.fizz}/10
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 p-4">
          <p className="flex items-center gap-1.5 text-[0.68rem] font-black uppercase tracking-[0.16em] text-tea-600">
            <Wand2 size={13} /> Пресеты характера
          </p>
          <div className="flex flex-wrap gap-1.5">
            {LOOK_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                title={p.hint}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[0.7rem] font-extrabold transition active:scale-95",
                  p.switchArt
                    ? "border-tea-500/40 bg-tea-500/10 text-tea-900 hover:bg-tea-500/20"
                    : "border-tea-700/15 bg-cream-50 text-tea-800 hover:border-tea-400 hover:bg-cream-100",
                )}
              >
                {p.switchArt && p.look.art && <span aria-hidden>{ART_STYLES[p.look.art]?.icon}</span>}
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={randomize}
              className="inline-flex items-center gap-1 rounded-full border border-twitch/25 bg-twitch/[0.07] px-2.5 py-1.5 text-[0.7rem] font-extrabold text-twitch-deep transition hover:bg-twitch hover:text-white active:scale-95"
            >
              <Shuffle size={12} /> Рандом
            </button>
          </div>
          <p className="text-[0.68rem] font-semibold leading-relaxed text-tea-900/50">
            Пресеты меняют только внешность. «Ретро-кепка», «Аркада» и «Киберпанк» заодно переключают стиль графики.
            Имя, чай и характеристики остаются вашими.
          </p>
        </div>
      </section>

      {/* -------------------------------- FORM -------------------------------- */}
      <section className="grib-card flex flex-col gap-5 p-5 sm:p-7">
        {error && <div className="pop-in rounded-xl border border-berry/25 bg-berry/10 px-4 py-3 text-sm font-bold text-berry">{error}</div>}

        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-tea-700/10 bg-cream-50/70 p-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[0.76rem] font-extrabold transition",
                tab === t.id ? "bg-tea-950 text-cream-50 shadow-card" : "text-tea-800 hover:bg-tea-950/[0.06]",
              )}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {tab === "passport" && (
          <div className="flex flex-col gap-4">
            <div>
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
              <label className="field-label" htmlFor="m-tagline">
                Девиз на этикетке <span className="normal-case text-tea-900/40">· до 80 символов</span>
              </label>
              <input
                id="m-tagline"
                className="field-input"
                value={form.tagline}
                onChange={(e) => set("tagline", e.target.value)}
                maxLength={80}
                placeholder="Бабушка всех SCOBY"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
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
                <p className="mt-1 text-[0.7rem] font-semibold text-tea-900/45">{TEA_TYPES[form.teaType]?.note}</p>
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
                    aria-label="HEX цвет настоя"
                    onChange={(e) => {
                      setColorTouched(true);
                      set("liquidColor", e.target.value);
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setColorTouched(false);
                    set("liquidColor", TEA_TYPES[form.teaType]?.liquid ?? "#c07a2c");
                  }}
                  className="mt-1 text-[0.7rem] font-extrabold text-tea-600 underline decoration-tea-400/50 underline-offset-2 hover:text-tea-500"
                >
                  Вернуть цвет сорта
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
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
              <div>
                <label className="field-label" htmlFor="m-age">
                  Возраст, дней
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
          </div>
        )}

        {tab === "look" && (
          <div className="flex flex-col gap-5">
            <div>
              <p className="field-label">Стиль графики</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(ART_STYLES).map(([key, art]) => {
                  const active = key === form.art;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => set("art", key)}
                      aria-pressed={active}
                      title={art.hint}
                      className={cn(
                        "group overflow-hidden rounded-2xl border text-left transition active:scale-[0.98]",
                        active
                          ? "border-tea-500/70 ring-2 ring-tea-500/30"
                          : "border-tea-700/12 hover:border-tea-400/60",
                      )}
                    >
                      <span className={cn("flex h-[112px] items-end justify-center overflow-hidden", ART_GALLERY_BG[key] ?? "bg-cream-100")}>
                        <MushroomTank
                          name={form.name.trim() || "Гриб"}
                          teaType={form.teaType}
                          liquidColor={form.liquidColor}
                          growth={form.growth}
                          happiness={form.happiness}
                          stage={previewStage}
                          mutation={initial?.mutation ?? 0}
                          look={{ ...look, art: key }}
                          className="h-[150px] w-auto shrink-0"
                        />
                      </span>
                      <span className="flex items-center gap-1.5 bg-cream-50/80 px-2 py-1.5">
                        <span aria-hidden className="text-[0.72rem]">{art.icon}</span>
                        <span className="truncate text-[0.72rem] font-extrabold text-tea-950">{art.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[0.68rem] font-semibold leading-relaxed text-tea-900/50">
                {ART_STYLES[form.art]?.hint ?? "Выберите, как рисовать сцену."}
              </p>
            </div>

            {form.art === "pixel" && (
              <div>
                <p className="field-label">Палитра 8-битной сцены</p>
                <OptionChips
                  options={PIXEL_PALETTES}
                  value={form.pixelPalette}
                  onChange={(v) => set("pixelPalette", v)}
                  renderSwatch={(key) => (
                    <span className="flex shrink-0 gap-0.5">
                      {[PIXEL_PALETTES[key].ink, PIXEL_PALETTES[key].tea, PIXEL_PALETTES[key].glass, PIXEL_PALETTES[key].paper].map((c) => (
                        <span key={c} className="h-4 w-1.5 rounded-[2px] ring-1 ring-black/10" style={{ background: c }} />
                      ))}
                    </span>
                  )}
                />
              </div>
            )}

            {form.art === "neon" && (
              <div className="flex flex-col gap-3">
                <div>
                  <p className="field-label">Цвет неона</p>
                  <OptionChips
                    options={NEON_ACCENTS}
                    value={form.neonAccent}
                    onChange={(v) => set("neonAccent", v)}
                    renderSwatch={(key) => (
                      <span
                        className="h-5 w-5 shrink-0 rounded-full ring-1 ring-black/20"
                        style={{ background: `linear-gradient(135deg, ${NEON_ACCENTS[key].tube}, ${NEON_ACCENTS[key].sign})` }}
                      />
                    )}
                  />
                </div>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
                  <span className="text-[0.78rem] font-extrabold text-tea-900">
                    Сканлайн в чае
                    <span className="mt-0.5 block text-[0.66rem] font-semibold text-tea-800/60">
                      Бегущая световая полоса внутри банки
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={form.neonScan}
                    onChange={(e) => set("neonScan", e.target.checked)}
                    className="h-5 w-5 accent-tea-600"
                  />
                </label>
              </div>
            )}

            <div>
              <p className="field-label">Форма сосуда</p>
              <OptionChips options={JAR_SHAPES} value={form.jarShape} onChange={(v) => set("jarShape", v)} />
            </div>

            <div>
              <p className="field-label">Оттенок SCOBY</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {Object.entries(SCOBY_TONES).map(([key, tone]) => {
                  const active = key === form.scobyTone;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => set("scobyTone", key)}
                      aria-pressed={active}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2 transition active:scale-95",
                        active ? "border-tea-500/60 bg-tea-500/10 ring-2 ring-tea-500/25" : "border-tea-700/12 bg-cream-50/70 hover:border-tea-400/50",
                      )}
                    >
                      <span
                        className="h-7 w-7 rounded-full ring-1 ring-black/10"
                        style={{ background: `linear-gradient(160deg, ${tone.light}, ${tone.mid} 55%, ${tone.dark})` }}
                      />
                      <span className="text-[0.62rem] font-extrabold text-tea-800">{tone.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="field-label">Взгляд</p>
              <OptionChips options={EYE_STYLES} value={form.eyeStyle} onChange={(v) => set("eyeStyle", v)} />
            </div>

            <div>
              <p className="field-label">Аксессуар</p>
              <OptionChips options={ACCESSORIES} value={form.accessory} onChange={(v) => set("accessory", v)} />
            </div>

            <div>
              <p className="field-label">Узор на SCOBY</p>
              <OptionChips options={PATTERNS} value={form.pattern} onChange={(v) => set("pattern", v)} />
            </div>

            <SliderRow label="🫧 Интенсивность пузырьков" value={form.fizz} onChange={(v) => set("fizz", v)} min={1} max={10} suffix=" / 10" />
          </div>
        )}

        {tab === "character" && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 rounded-2xl border border-tea-700/10 bg-cream-50/70 p-4 sm:grid-cols-2">
              <SliderRow label="❤️ Здоровье" value={form.health} onChange={(v) => set("health", v)} />
              <SliderRow label="🧬 Рост SCOBY" value={form.growth} onChange={(v) => set("growth", v)} />
              <SliderRow label="✨ Настроение" value={form.happiness} onChange={(v) => set("happiness", v)} />
              <SliderRow label="🫧 Брожение" value={form.fermentation} onChange={(v) => set("fermentation", v)} />
            </div>
            <div className="rounded-2xl border border-tea-700/10 bg-white/60 p-4">
              <p className="flex items-center gap-1.5 text-[0.72rem] font-black uppercase tracking-wide text-tea-700">
                <Dna size={14} /> Стадия по росту
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {[
                  { id: "baby", label: "Малыш", min: 0 },
                  { id: "young", label: "Юный", min: 20 },
                  { id: "mature", label: "Зрелый", min: 45 },
                  { id: "elder", label: "Старожил", min: 70 },
                  { id: "mythic", label: "Мифический", min: 90 },
                ].map((s) => {
                  const active = previewStage === s.id;
                  return (
                    <span
                      key={s.id}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[0.66rem] font-extrabold",
                        active ? "bg-leaf text-white" : "bg-tea-950/[0.06] text-tea-800/60",
                      )}
                    >
                      {s.label} · {s.min}%
                    </span>
                  );
                })}
              </div>
              <p className="mt-2 text-[0.72rem] font-semibold text-tea-900/50">
                Стадия меняется сама по мере роста в эфире — донаты и награды за баллы ускоряют её.
              </p>
              <p className="mt-1.5 rounded-xl bg-tea-500/[0.07] px-3 py-2 text-[0.72rem] font-bold leading-relaxed text-tea-900/70">
                Гриб растёт непрерывно: <span className="font-mono">+{GROWTH_PER_HOUR}%</span> в час при хорошем уходе,
                полный путь — примерно <span className="font-mono">{GROWTH_IDEAL_DAYS} сут</span>.
                {hoursToNextStage(form.growth) !== null && (
                  <> До следующей стадии ≈ <span className="font-mono">{Math.round(Number(hoursToNextStage(form.growth)))} ч</span>.</>
                )}{" "}
                В тишине без гостей гриб не спит, но ползёт медленнее:{" "}
                <span className="font-mono">{Math.round(OFFLINE_GROWTH_FACTOR * 100)}%</span> скорости.
              </p>
            </div>
            <div>
              <label className="field-label" htmlFor="m-notes">
                Заметки лаборатории
              </label>
              <textarea
                id="m-notes"
                rows={4}
                className="field-input resize-none"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
                maxLength={500}
                placeholder="Характер, рецепт, история появления гриба…"
              />
            </div>
          </div>
        )}

        {tab === "stream" && (
          <div className="flex flex-col gap-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-leaf/25 bg-leaf/[0.06] px-4 py-3">
              <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} className="mt-0.5 h-5 w-5 accent-tea-600" />
              <span>
                <span className="block text-[0.86rem] font-extrabold text-tea-900">Вывести в эфир симулятора</span>
                <span className="block text-[0.72rem] font-semibold text-tea-900/55">
                  Этот гриб увидит чат на главной и в OBS-оверлее. Активным может быть только один.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-tea-700/15 bg-cream-50/80 px-4 py-3">
              <input type="checkbox" checked={form.isPublic} onChange={(e) => set("isPublic", e.target.checked)} className="mt-0.5 h-5 w-5 accent-tea-600" />
              <span>
                <span className="block text-[0.86rem] font-extrabold text-tea-900">Публичный гриб</span>
                <span className="block text-[0.72rem] font-semibold text-tea-900/55">Показывать в коллекции и витрине лаборатории.</span>
              </span>
            </label>
            <div className="rounded-2xl border border-dashed border-tea-700/20 bg-cream-50/60 p-4">
              <p className="flex items-center gap-1.5 text-[0.72rem] font-black uppercase tracking-wide text-tea-700">
                <Sparkles size={14} /> Что дальше
              </p>
              <ol className="mt-2 flex flex-col gap-1 text-[0.78rem] font-semibold text-tea-900/65">
                <li>1. Сохраните гриба — он появится в коллекции.</li>
                <li>2. Подключите Twitch и донаты в мастере настройки.</li>
                <li>3. Скопируйте ссылку оверлея в OBS и выходите в эфир.</li>
              </ol>
              <Link href="/setup" className="mt-2 inline-flex items-center gap-1 text-[0.76rem] font-black text-tea-700 underline decoration-tea-400/60 underline-offset-4">
                Открыть мастер настройки
              </Link>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-tea-700/10 pt-4 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-tea-600 via-tea-500 to-tea-400 px-6 py-3 font-display text-[0.82rem] font-black uppercase tracking-wide text-white shadow-[0_18px_44px_-16px_rgba(151,83,22,0.9)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {pending ? <Loader2 size={18} className="animate-spin" /> : saved ? <Check size={18} /> : isEdit ? <Save size={18} /> : <Sparkles size={18} />}
            {saved ? "Сохранено!" : isEdit ? "Сохранить изменения" : "Создать гриб"}
          </button>
          {isEdit && initial && (
            <Link
              href={`/mushrooms/${initial.id}`}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-tea-700/20 bg-cream-50 px-5 py-3 text-[0.8rem] font-extrabold text-tea-800 transition hover:border-tea-400 hover:text-tea-700"
            >
              <Eye size={16} /> Страница гриба
            </Link>
          )}
          <p className="text-[0.7rem] font-semibold text-tea-900/45 sm:ml-auto">
            {isEdit ? "Изменения сразу увидит симулятор и оверлей." : "Гриб сохранится в вашей коллекции."}
          </p>
        </div>
      </section>
    </form>
  );
}
