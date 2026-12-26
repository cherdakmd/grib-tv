"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Eye, Loader2, RotateCcw, Save, Trash2 } from "lucide-react";
import { ART_STYLES, NEON_ACCENTS, PIXEL_PALETTES, cn } from "@/lib/game";
import {
  DEFAULT_OVERLAY,
  OVERLAY_POSITIONS,
  STAT_METRICS,
  overlayQuery,
  type OverlayBackground,
  type OverlayConfig,
  type StatMetricId,
} from "@/lib/overlay";

type Preset = { id: string; name: string; config: OverlayConfig; query: string; updatedAt: string };

const TOGGLES: Array<{ key: keyof OverlayConfig; label: string; hint: string }> = [
  { key: "jar", label: "Банка с грибом", hint: "Сам питомец — основа виджета" },
  { key: "name", label: "Имя", hint: "Подпись с именем" },
  { key: "badge", label: "Стадия и чай", hint: "Плашка «Зрелый SCOBY · чёрный чай»" },
  { key: "age", label: "Возраст", hint: "«12 дн · зрелость»" },
  { key: "mood", label: "Настроение", hint: "Плашка настроения" },
  { key: "ailments", label: "Болезни", hint: "Показывать чипы болезней" },
  { key: "stats", label: "Шкалы", hint: "Показатели выбранных метрик" },
  { key: "chat", label: "Лента событий", hint: "Последние донаты и награды за баллы" },
  { key: "alerts", label: "Алерты донатов", hint: "Всплывашка при донате" },
  { key: "goals", label: "Цель эфира", hint: "Полоса прогресса цели" },
  { key: "speech", label: "Болтовня", hint: "Пузырь с репликой питомца" },
  { key: "floaters", label: "Цифры эффектов", hint: "+5 НАСТР и подобное" },
  { key: "shadow", label: "Тень панелей", hint: "Мягкая тень под плашками" },
  { key: "sound", label: "Звук событий", hint: "Сигналы ухода, донатов и роста (нужно «Управление звуком через OBS»)" },
];

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
        {label}
        <b className="font-display text-[0.76rem] tabular-nums text-tea-950">
          {value}
          {suffix}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-tea-600"
      />
    </label>
  );
}

export default function OverlayStudio({ authed }: { authed: boolean }) {
  const [config, setConfig] = useState<OverlayConfig>({ ...DEFAULT_OVERLAY });
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState("Мой оверлей");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const query = useMemo(() => overlayQuery(config), [config]);
  const previewSrc = `/overlay${query ? `?${query}` : ""}`;
  const fullUrl = typeof window !== "undefined" ? `${window.location.origin}${previewSrc}` : previewSrc;

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/overlay-presets", { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (Array.isArray(j.presets)) setPresets(j.presets as Preset[]);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = <K extends keyof OverlayConfig>(key: K, value: OverlayConfig[K]) => setConfig((c) => ({ ...c, [key]: value }));

  const toggleMetric = (id: StatMetricId) => {
    setConfig((c) => {
      const has = c.statsMetrics.includes(id);
      const next = has ? c.statsMetrics.filter((m) => m !== id) : [...c.statsMetrics, id];
      return { ...c, statsMetrics: next.length ? next : c.statsMetrics };
    });
  };

  const save = async () => {
    setBusy("save");
    setNotice(null);
    try {
      const res = await fetch("/api/overlay-presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, config }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      setPresets(j.presets as Preset[]);
      setNotice({ tone: "ok", text: "Пресет сохранён. В OBS можно вставить ссылку с ?preset=…" });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось сохранить" });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(`del:${id}`);
    try {
      const res = await fetch(`/api/overlay-presets?id=${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(j.presets)) setPresets(j.presets as Preset[]);
    } finally {
      setBusy(null);
    }
  };

  const applyPreset = (p: Preset) => {
    setConfig(p.config);
    setName(p.name);
    setNotice({ tone: "ok", text: `Загружен пресет «${p.name}»` });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice({ tone: "err", text: "Браузер не дал доступ к буферу — скопируйте ссылку вручную." });
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      {/* -------------------------- CONTROLS -------------------------- */}
      <div className="flex flex-col gap-4">
        <section className="grib-card p-5">
          <h2 className="font-display text-lg font-black text-tea-950">Элементы</h2>
          <p className="mt-1 text-[0.74rem] font-semibold text-tea-900/55">Каждый блок виджета можно убрать — в OBS останется только то, что нужно.</p>
          <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {TOGGLES.map((t) => {
              const active = Boolean(config[t.key]);
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => set(t.key, !active as OverlayConfig[typeof t.key])}
                  title={t.hint}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition",
                    active ? "border-tea-500 bg-tea-500/10 text-tea-950" : "border-tea-700/15 bg-white/60 text-tea-900/55 hover:border-tea-400",
                  )}
                >
                  <span className="text-[0.78rem] font-extrabold">{t.label}</span>
                  <span className={cn("h-4 w-7 rounded-full p-0.5 transition", active ? "bg-tea-600" : "bg-tea-950/15")}>
                    <span className={cn("block h-3 w-3 rounded-full bg-white transition", active && "translate-x-3")} />
                  </span>
                </button>
              );
            })}
          </div>
          {config.stats && (
            <div className="mt-3 rounded-xl border border-tea-700/15 bg-white/60 p-2.5">
              <p className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/55">Метрики на шкалах</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {STAT_METRICS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMetric(m.id)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[0.7rem] font-extrabold transition",
                      config.statsMetrics.includes(m.id) ? "bg-tea-700 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/60 hover:bg-tea-950/10",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="grib-card p-5">
          <h2 className="font-display text-lg font-black text-tea-950">Место и размер</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Угол</span>
              <select
                value={config.pos}
                onChange={(e) => set("pos", e.target.value as OverlayConfig["pos"])}
                className="field-input mt-1"
              >
                {OVERLAY_POSITIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <Slider label="Масштаб" value={config.scale} min={40} max={260} suffix="%" onChange={(v) => set("scale", v)} />
            <Slider label="Ширина банки" value={config.width} min={180} max={720} suffix=" px" onChange={(v) => set("width", v)} />
            <Slider label="Строк ленты" value={config.chatLines} min={1} max={14} onChange={(v) => set("chatLines", v)} />
            <Slider label="Алерт, сек" value={config.alertSeconds} min={2} max={20} onChange={(v) => set("alertSeconds", v)} />
            <Slider label="Реплика, сек" value={config.speechSeconds} min={5} max={180} onChange={(v) => set("speechSeconds", v)} />
          </div>
        </section>

        <section className="grib-card p-5">
          <h2 className="font-display text-lg font-black text-tea-950">Стиль</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Акцент</span>
              <input type="color" value={config.accent} onChange={(e) => set("accent", e.target.value)} className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-tea-700/20 bg-white" />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Текст</span>
              <input type="color" value={config.textColor} onChange={(e) => set("textColor", e.target.value)} className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-tea-700/20 bg-white" />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Фон</span>
              <select value={config.background} onChange={(e) => set("background", e.target.value as OverlayBackground)} className="field-input mt-1">
                <option value="transparent">Прозрачный</option>
                <option value="dark">Тёмный</option>
                <option value="cream">Светлый</option>
              </select>
            </label>
            <Slider label="Прозрачность панелей" value={config.panel} min={0} max={100} suffix="%" onChange={(v) => set("panel", v)} />
            <Slider label="Радиус" value={config.radius} min={0} max={48} suffix=" px" onChange={(v) => set("radius", v)} />
            <Slider label="Шрифт" value={config.fontScale} min={60} max={200} suffix="%" onChange={(v) => set("fontScale", v)} />
          </div>

          <div className="mt-4 border-t border-tea-700/10 pt-4">
            <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Стиль графики в сцене</p>
            <p className="mt-1 text-[0.7rem] font-semibold leading-relaxed text-tea-900/55">
              «Как у гриба» — берёт оформление из студии SCOBY. Выберите другое — и эта сцена в OBS будет рисовать
              гриба иначе, не меняя самого питомца. Настройки сохраняются в пресете.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {[{ id: "auto", label: "Как у гриба", icon: "↺" }, ...Object.entries(ART_STYLES).map(([id, art]) => ({ id, label: art.label, icon: art.icon }))].map(
                (opt) => {
                  const active = config.art === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => set("art", opt.id)}
                      aria-pressed={active}
                      className={
                        active
                          ? "flex items-center gap-1.5 rounded-xl border border-tea-500/60 bg-tea-500/10 px-2 py-1.5 text-[0.72rem] font-extrabold text-tea-900 ring-2 ring-tea-500/20"
                          : "flex items-center gap-1.5 rounded-xl border border-tea-700/12 bg-cream-50/70 px-2 py-1.5 text-[0.72rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                      }
                    >
                      <span aria-hidden>{opt.icon}</span>
                      {opt.label}
                    </button>
                  );
                },
              )}
            </div>

            {config.art === "neon" && (
              <div className="mt-2">
                <p className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/50">Цвет неона</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {[{ id: "auto", label: "Как у гриба" }, ...Object.entries(NEON_ACCENTS).map(([id, a]) => ({ id, label: a.label, tube: a.tube, sign: a.sign }))].map((opt) => {
                    const active = config.neonAccent === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => set("neonAccent", opt.id)}
                        aria-pressed={active}
                        className={
                          active
                            ? "inline-flex items-center gap-1.5 rounded-full border border-tea-500/60 bg-tea-500/10 px-2 py-1 text-[0.7rem] font-extrabold text-tea-900"
                            : "inline-flex items-center gap-1.5 rounded-full border border-tea-700/12 bg-cream-50 px-2 py-1 text-[0.7rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                        }
                      >
                        {"tube" in opt && opt.tube && (
                          <span className="h-3 w-3 rounded-full" style={{ background: `linear-gradient(135deg, ${opt.tube}, ${opt.sign})` }} />
                        )}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {config.art === "pixel" && (
              <div className="mt-2">
                <p className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/50">Палитра</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {[{ id: "auto", label: "Как у гриба" }, ...Object.entries(PIXEL_PALETTES).map(([id, p]) => ({ id, label: p.label, ink: p.ink, tea: p.tea, glass: p.glass }))].map((opt) => {
                    const active = config.pixelPalette === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => set("pixelPalette", opt.id)}
                        aria-pressed={active}
                        className={
                          active
                            ? "inline-flex items-center gap-1.5 rounded-full border border-tea-500/60 bg-tea-500/10 px-2 py-1 text-[0.7rem] font-extrabold text-tea-900"
                            : "inline-flex items-center gap-1.5 rounded-full border border-tea-700/12 bg-cream-50 px-2 py-1 text-[0.7rem] font-extrabold text-tea-800 hover:border-tea-400/50"
                        }
                      >
                        {"ink" in opt && opt.ink && (
                          <span className="flex gap-0.5">
                            {[opt.ink, opt.tea, opt.glass].map((c) => (
                              <span key={c} className="h-3 w-1 rounded-[1px]" style={{ background: c }} />
                            ))}
                          </span>
                        )}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="grib-card p-5">
          <h2 className="font-display text-lg font-black text-tea-950">Пресеты</h2>
          <p className="mt-1 text-[0.74rem] font-semibold text-tea-900/55">
            Сохранённый пресет открывается короткой ссылкой <span className="font-mono">/overlay?preset=…</span> — удобно вставить в OBS и не терять настройки.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="field-input min-w-[10rem] flex-1" aria-label="Название пресета" />
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy !== null || !authed}
              className="inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.78rem] font-extrabold text-cream-50 transition hover:bg-tea-800 disabled:opacity-50"
            >
              {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Сохранить
            </button>
          </div>
          {!authed && <p className="mt-2 text-[0.72rem] font-bold text-[#8a6208]">Войдите, чтобы сохранять пресеты.</p>}
          {presets.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {presets.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-1.5 ring-1 ring-tea-700/10">
                  <button type="button" onClick={() => applyPreset(p)} className="min-w-0 flex-1 truncate text-left text-[0.78rem] font-extrabold text-tea-950 hover:text-tea-600">
                    {p.name}
                  </button>
                  <span className="shrink-0 text-[0.66rem] font-semibold text-tea-900/40">{new Date(p.updatedAt).toLocaleDateString("ru-RU")}</span>
                  <button
                    type="button"
                    onClick={() => void remove(p.id)}
                    disabled={busy !== null}
                    className="shrink-0 rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry disabled:opacity-50"
                    aria-label={`Удалить пресет ${p.name}`}
                  >
                    {busy === `del:${p.id}` ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* --------------------------- PREVIEW --------------------------- */}
      <div className="flex flex-col gap-3">
        {notice && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-[0.78rem] font-bold",
              notice.tone === "ok" ? "border-leaf/30 bg-leaf/10 text-[#3f6b28]" : "border-berry/30 bg-berry/10 text-berry",
            )}
          >
            {notice.text}
          </div>
        )}

        <div className="grib-card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-tea-700/10 bg-cream-100/70 px-4 py-2.5">
            <Eye size={15} className="text-tea-600" />
            <p className="text-[0.72rem] font-black uppercase tracking-wider text-tea-800/60">Живой предпросмотр</p>
            <button
              type="button"
              onClick={() => void copy()}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-tea-700/20 bg-white px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              {copied ? <Check size={13} className="text-leaf" /> : <Copy size={13} />}
              {copied ? "Скопировано" : "Скопировать ссылку"}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfig({ ...DEFAULT_OVERLAY });
                setNotice({ tone: "ok", text: "Настройки сброшены к стандартным." });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-tea-700/20 bg-white px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              <RotateCcw size={13} /> Сбросить
            </button>
          </div>
          <div className="relative bg-[radial-gradient(circle_at_30%_20%,#3a2410,#140a04)]">
            <iframe
              key={previewSrc}
              src={previewSrc}
              title="Предпросмотр оверлея"
              className="h-[520px] w-full border-0"
            />
          </div>
          <div className="border-t border-tea-700/10 bg-cream-100/50 px-3 py-2">
            <code className="block break-all font-mono text-[0.66rem] text-tea-800/70">{fullUrl}</code>
          </div>
        </div>

        <div className="grib-card p-5">
          <h2 className="font-display text-[1rem] font-black text-tea-950">Как вставить в OBS</h2>
          <ol className="mt-2 flex flex-col gap-1.5 text-[0.78rem] font-semibold text-tea-900/70">
            <li>1. В OBS: «Источники» → «+» → «Браузер».</li>
            <li>2. Ширина 1920, высота 1080, ссылка — из поля выше.</li>
            <li>3. Поставьте галочку «Прозрачный фон» (если фон оставлен прозрачным) и обновите источник.</li>
            <li>4. Настройки применяются сразу: меняете ползунок — OBS подхватывает после «Обновить» (или через 30 секунд сам).</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
