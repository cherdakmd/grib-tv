"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Headphones, Play, Radio, RotateCcw, SlidersHorizontal, Sparkles, Volume2, Waves } from "lucide-react";
import { cn } from "@/lib/game";
import {
  DONATION_TIERS,
  SOUND_CUES,
  SOUND_GROUPS,
  SOUND_PACKS,
  SOUND_PRESETS,
  SOUND_QUICK_PRESETS,
  bindingOptions,
  cueVolume,
  customBindingCount,
  resolveCue,
  soundSummary,
  type SoundBinding,
  type SoundBindings,
  type SoundCueId,
  type SoundGroup,
  type SoundPackChoice,
  type SoundSettings,
} from "@/lib/sound";
import { audioLevel, audioState, duckSfx, playCue, playSequence, primeAudio, unlockAudio } from "@/lib/sound-engine";
import { useSoundSettings } from "@/lib/use-sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import VoiceCard from "./VoiceCard";

// ===========================================================================
// SoundStudio — страница /sound: тембр, микшер, раскладка сигналов.
//
// • каждый сигнал можно послушать по кнопке и увидеть уровень на индикаторе;
// • «зал» (реверб), стерео и приглушение под голос — живые настройки движка;
// • свои привязки, группы и пресеты уходят в базу и localStorage, поэтому
//   пульт и оверлей в OBS звучат одинаково.
// ===========================================================================

const PACK_LIST: Array<{ id: SoundPackChoice; label: string; hint: string }> = [
  { id: "auto", label: "По стилю банки", hint: "Тембр подстраивается под графику гриба" },
  ...Object.entries(SOUND_PACKS).map(([id, p]) => ({ id: id as SoundPackChoice, label: p.label, hint: p.hint })),
];

/** Индикатор уровня: видно, что звук реально идёт, а не «где-то потерялся». */
function LevelMeter({ active }: { active: boolean }) {
  const [level, setLevel] = useState(0);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }
    const tick = () => {
      setLevel(audioLevel());
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [active]);

  return (
    <div className="flex items-center gap-2" aria-hidden>
      <div className="h-2 w-full overflow-hidden rounded-full bg-tea-950/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-tea-500 via-leaf to-tea-300 transition-[width] duration-75"
          style={{ width: `${Math.round(Math.min(1, level) * 100)}%` }}
        />
      </div>
      <span className="w-9 shrink-0 text-right font-mono text-[0.64rem] font-bold text-tea-800/60">
        {Math.round(Math.min(1, level) * 100)}
      </span>
    </div>
  );
}

export default function SoundStudio({
  initial,
  overlayHref,
  speech,
  replica,
  withVoice = false,
}: {
  initial: SoundSettings;
  overlayHref: string;
  /** Синтез речи: настройки голоса питомца (см. lib/speech.ts). */
  speech?: SpeechSettings;
  replica?: string;
  /**
   * Карточка голоса внутри студии. На отдельной странице /sound — да,
   * а в разделе «Звук» настроек — нет: там голос живёт в своём разделе,
   * иначе одна и та же карточка показывалась дважды.
   */
  withVoice?: boolean;
}) {
  const { settings, update } = useSoundSettings(initial);
  const [lastCue, setLastCue] = useState<SoundCueId | null>(null);
  const [audioHint, setAudioHint] = useState<string | null>(null);
  const [state, setState] = useState<"unsupported" | "suspended" | "running">("suspended");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setState(audioState());
    const tick = setInterval(() => setState(audioState()), 2000);
    return () => clearInterval(tick);
  }, []);

  const unlock = useCallback(async () => {
    setBusy(true);
    const ok = await unlockAudio();
    setState(audioState());
    setBusy(false);
    if (ok) {
      setAudioHint(null);
      playCue("stage", { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
    } else {
      setAudioHint("Браузер не отдал звук. Нажмите в любом месте страницы и попробуйте снова.");
    }
  }, [settings.pack, settings.volume, settings.reverb]);

  const test = useCallback(
    (cue: SoundCueId) => {
      primeAudio();
      const played = playCue(cue, {
        pack: settings.pack,
        volume: cueVolume(settings, cue) * 100,
        reverb: settings.reverb,
        force: true,
      });
      setLastCue(cue);
      if (!played || audioState() !== "running") {
        setAudioHint("Браузер разрешит звук после первого клика по странице — нажмите «Включить звук».");
      } else {
        setAudioHint(null);
      }
    },
    [settings],
  );

  const testAll = useCallback(() => {
    primeAudio();
    playSequence(
      SOUND_CUES.map((cue) => cue.id),
      { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, gapMs: 260 },
    );
    setAudioHint("Проигрываем все сигналы подряд — слушайте и отмечайте лишние.");
  }, [settings.pack, settings.volume, settings.reverb]);

  const demoDucking = useCallback(() => {
    primeAudio();
    playCue("mythicDonate", { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
    // Показываем, как сигналы уходят под голос: пауза, затем возврат.
    window.setTimeout(() => {
      duckSfx(2200);
      setAudioHint("Так сигналы приглушаются, пока гриб говорит. Уровень — ползунком «Под голос».");
    }, 700);
  }, [settings.pack, settings.volume, settings.reverb]);

  const setGroup = (group: SoundGroup, value: boolean) => update({ groups: { [group]: value } as SoundSettings["groups"] });
  const setGroupVolume = (group: SoundGroup, value: number) =>
    update({ groupVolume: { ...settings.groupVolume, [group]: value } as SoundSettings["groupVolume"] });

  // --- своя раскладка сигналов ---------------------------------------------
  const setBinding = (slot: SoundCueId, value: SoundBinding | "") => {
    const next: SoundBindings = { ...(settings.bindings ?? {}) };
    if (!value) delete next[slot];
    else next[slot] = value;
    update({ bindings: next });
    if (value && value !== "off") {
      primeAudio();
      playCue(value, { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
    }
  };

  const customCount = customBindingCount(settings);
  const OPTIONS = bindingOptions();
  const running = state === "running";
  const duckLevel = settings.duckVoice ? settings.duckLevel : 0;

  return (
    <div className="space-y-5">
      {withVoice && <VoiceCard initial={speech ?? DEFAULT_SPEECH} replica={replica} />}

      {/* ----------------------------- мастер-блок ----------------------------- */}
      <div className="grib-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-tea-600 to-tea-400 text-white">
              <Volume2 size={20} />
            </span>
            <div>
              <p className="font-display text-[1rem] font-black text-tea-950">Общий звук</p>
              <p className="mt-1 max-w-xl text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">
                Сигналы собираются прямо в браузере из осцилляторов — никаких mp3, всё работает офлайн и в
                десктоп-приложении. Дальше — мастер-шина с лимитером, «залом» и приглушением под голос.
              </p>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-tea-700/15 bg-cream-50 px-3.5 py-2.5">
            <input
              type="checkbox"
              className="size-4 accent-[#5d9a3a]"
              checked={settings.enabled}
              onChange={(e) => {
                primeAudio();
                update({ enabled: e.target.checked });
              }}
            />
            <span className="text-[0.78rem] font-extrabold text-tea-950">{settings.enabled ? "включён" : "выключен"}</span>
          </label>
        </div>

        {/* --------------------------- быстрый выбор --------------------------- */}
        <div className="mt-4">
          <p className="text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/70">
            Быстрый выбор — начните отсюда
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {SOUND_QUICK_PRESETS.map((preset) => {
              // Пресет активен, когда всё, что он задаёт (громкость, зал, группы), уже совпадает.
              const active = JSON.stringify({ ...settings, ...preset.patch }) === JSON.stringify(settings);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    primeAudio();
                    update(preset.patch);
                    setAudioHint(`Пресет «${preset.label}» применён: ${preset.hint.toLowerCase()}.`);
                  }}
                  aria-pressed={active}
                  title={preset.hint}
                  className={cn(
                    "rounded-xl border p-3 text-left transition active:scale-[0.98]",
                    active
                      ? "border-tea-600 bg-tea-600 text-white shadow-[0_16px_36px_-20px_rgba(151,83,22,0.9)]"
                      : "border-tea-700/15 bg-cream-50 hover:border-tea-400",
                  )}
                >
                  <span className="flex items-center gap-1.5 font-display text-[0.84rem] font-black">
                    <span aria-hidden>{preset.emoji}</span>
                    {preset.label}
                    {active && <Check size={13} className="ml-auto" />}
                  </span>
                  <span
                    className={cn(
                      "mt-1 block text-[0.68rem] font-semibold leading-snug",
                      active ? "text-white/85" : "text-tea-900/55",
                    )}
                  >
                    {preset.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[0.72rem] font-semibold text-tea-800/55">
            Пресет меняет только громкость, зал и набор звучащих групп — свои привязки и тембр остаются. Сейчас:{" "}
            {soundSummary(settings)}.
          </p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <div className="flex items-center justify-between text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/70">
              <span>Громкость</span>
              <span className="font-mono">{settings.volume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.volume}
              onChange={(e) => update({ volume: Number(e.target.value) })}
              onPointerUp={() => {
                primeAudio();
                playCue("chat", { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
              }}
              className="mt-1.5 w-full accent-tea-600"
              aria-label="Громкость звука"
            />
            <div className="mt-2">
              <LevelMeter active={running && settings.enabled} />
            </div>
            <p className="mt-1 text-[0.7rem] font-semibold text-tea-800/50">
              На эфире советуем 40–60%: звук не должен перекрывать голос. Сейчас: {soundSummary(settings)}.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {!running ? (
              <button
                type="button"
                onClick={() => void unlock()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-tea-600 px-4 py-2.5 text-[0.8rem] font-extrabold text-white transition hover:bg-tea-700 active:scale-95 disabled:opacity-60"
              >
                <Play size={15} /> Включить звук
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  primeAudio();
                  playCue("bigDonate", { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.8rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95"
              >
                <Play size={15} /> Проверить громкость
              </button>
            )}
            <button
              type="button"
              onClick={testAll}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-tea-700/20 bg-cream-50 px-4 py-2 text-[0.74rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95"
            >
              <Sparkles size={14} /> Все сигналы подряд
            </button>
          </div>
        </div>
        {audioHint && (
          <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">{audioHint}</p>
        )}
        {state === "unsupported" && (
          <p className="mt-3 rounded-lg bg-berry/10 px-3 py-2 text-[0.74rem] font-bold text-berry">
            Этот браузер не умеет Web Audio — звук работать не будет. Обновите браузер или используйте приложение
            Гриб.TV.
          </p>
        )}
      </div>

      {/* -------------------------------- микшер -------------------------------- */}
      <div className="grib-card p-5">
        <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
          <SlidersHorizontal size={16} className="text-tea-600" /> Микшер
        </p>
        <p className="mt-1 max-w-2xl text-[0.78rem] font-semibold leading-relaxed text-tea-900/55">
          Зал делает звук «дороже», стерео разводит слои по сторонам, а приглушение уводит сигналы вниз, пока гриб
          говорит, — голос всегда остаётся разборчивым.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/70">
              <span>Зал (реверб)</span>
              <span className="font-mono">{settings.reverb}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.reverb}
              onChange={(e) => update({ reverb: Number(e.target.value) })}
              onPointerUp={() => {
                primeAudio();
                playCue("heal", { pack: settings.pack, volume: settings.volume, reverb: settings.reverb, force: true });
              }}
              className="mt-1.5 w-full accent-tea-600"
              aria-label="Количество зала"
            />
            <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">
              0% — сухой звук для наушников, 50–70% — «кинозал».
            </p>
          </div>

          <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/70">
              <span>Панорама</span>
              <span className="font-mono">{settings.stereo ? "стерео" : "моно"}</span>
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {[
                { value: true, label: "Стерео" },
                { value: false, label: "Моно" },
              ].map((option) => (
                <button
                  key={String(option.value)}
                  type="button"
                  onClick={() => {
                    primeAudio();
                    update({ stereo: option.value });
                    playCue("donate", {
                      pack: settings.pack,
                      volume: settings.volume,
                      reverb: settings.reverb,
                      force: true,
                    });
                  }}
                  aria-pressed={settings.stereo === option.value}
                  className={cn(
                    "flex-1 rounded-lg border px-2 py-1.5 text-[0.72rem] font-extrabold transition",
                    settings.stereo === option.value
                      ? "border-tea-600 bg-tea-600 text-white"
                      : "border-tea-700/15 bg-white text-tea-800 hover:border-tea-400",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">
              Если OBS сводит звук в моно, стерео-развод только мешает — выберите «Моно».
            </p>
          </div>

          <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[#5d9a3a]"
                  checked={settings.duckVoice}
                  onChange={(e) => update({ duckVoice: e.target.checked })}
                />
                <span className="text-[0.78rem] font-extrabold text-tea-950">Приглушать сигналы, пока гриб говорит</span>
              </label>
              <button
                type="button"
                onClick={demoDucking}
                className="inline-flex items-center gap-1.5 rounded-lg border border-tea-700/15 bg-white px-2.5 py-1.5 text-[0.68rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                <Waves size={12} /> Послушать
              </button>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.duckLevel}
                disabled={!settings.duckVoice}
                onChange={(e) => update({ duckLevel: Number(e.target.value) })}
                className="w-full accent-tea-600 disabled:opacity-40"
                aria-label="Глубина приглушения под голос"
              />
              <span className="w-12 shrink-0 text-right font-mono text-[0.7rem] font-bold text-tea-800/60">
                {duckLevel}%
              </span>
            </div>
            <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">
              Работает с нейроголосом Piper и системным голосом. 0% — не приглушать совсем; 40–60% — сигналы слышно, но
              речь впереди.
            </p>
          </div>
        </div>
      </div>

      {/* -------------------------------- тембры -------------------------------- */}
      <div className="grib-card p-5">
        <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
          <Headphones size={16} className="text-tea-600" /> Тембр
        </p>
        <p className="mt-1 text-[0.78rem] font-semibold text-tea-900/55">
          «По стилю банки» подхватывает графику гриба: пиксельная сцена звучит квадратом с октавой, неон — пилой и
          большим залом, акварель — мягкими синусами. Клик по карточке сразу проигрывает пример.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PACK_LIST.map((pack) => {
            const active = settings.pack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  primeAudio();
                  update({ pack: pack.id });
                  playCue("stage", { pack: pack.id, volume: settings.volume, reverb: settings.reverb, force: true });
                }}
                className={cn(
                  "rounded-xl border p-3 text-left transition",
                  active
                    ? "border-tea-600 bg-tea-600 text-white shadow-[0_16px_36px_-20px_rgba(151,83,22,0.9)]"
                    : "border-tea-700/15 bg-cream-50 hover:border-tea-400",
                )}
              >
                <span className="flex items-center gap-1.5 font-display text-[0.84rem] font-black">
                  {active && <Check size={13} />}
                  {pack.label}
                </span>
                <span className={cn("mt-1 block text-[0.7rem] font-semibold", active ? "text-white/80" : "text-tea-900/55")}>
                  {pack.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ------------------------------ что звучит ------------------------------ */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="grib-card p-5">
          <p className="font-display text-[1rem] font-black text-tea-950">Группы событий</p>
          <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">Выключите то, что не нужно слышать в эфире.</p>
          <div className="mt-3 space-y-2">
            {(Object.keys(SOUND_GROUPS) as SoundGroup[]).map((group) => {
              const gain = settings.groupVolume?.[group] ?? 100;
              const off = settings.groups[group] === false;
              return (
                <div key={group} className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[#5d9a3a]"
                      checked={!off}
                      onChange={(e) => setGroup(group, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-[0.78rem] font-extrabold text-tea-950">{SOUND_GROUPS[group].label}</span>
                        <span className={cn("font-mono text-[0.7rem] font-bold", gain === 0 ? "text-berry" : "text-tea-800/60")}>
                          {gain}%
                        </span>
                      </span>
                      <span className="block text-[0.68rem] font-semibold text-tea-800/55">{SOUND_GROUPS[group].hint}</span>
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={gain}
                    disabled={off}
                    onChange={(e) => setGroupVolume(group, Number(e.target.value))}
                    className="mt-1.5 w-full accent-tea-600 disabled:opacity-40"
                    aria-label={`Громкость группы «${SOUND_GROUPS[group].label}»`}
                  />
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[0.68rem] font-semibold leading-relaxed text-tea-900/45">
            Громкость группы — доля от общей: донаты можно оставить громкими, а уход и болтовню сделать тише, не
            выключая их совсем.
          </p>
        </div>

        <div className="grib-card p-5">
          <p className="font-display text-[1rem] font-black text-tea-950">Сигналы</p>
          <p className="mt-1 text-[0.76rem] font-semibold text-tea-900/55">
            Каждое событие журнала озвучивается своим сигналом. Нажмите, чтобы услышать — громкость берётся из группы.
          </p>
          <div className="mt-3 space-y-3">
            {(Object.keys(SOUND_GROUPS) as SoundGroup[]).map((group) => {
              const cues = SOUND_CUES.filter((cue) => cue.group === group);
              if (cues.length === 0) return null;
              const muted = settings.groups[group] === false;
              return (
                <div key={group}>
                  <p className="flex items-center gap-2 text-[0.66rem] font-black uppercase tracking-[0.14em] text-tea-800/55">
                    {SOUND_GROUPS[group].label}
                    {muted && <span className="text-[0.6rem] normal-case tracking-normal text-berry">выключено</span>}
                  </p>
                  <div className={cn("mt-1.5 grid gap-1.5 sm:grid-cols-2", muted && "opacity-45")}>
                    {cues.map((cue) => (
                      <button
                        key={cue.id}
                        type="button"
                        onClick={() => test(cue.id)}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition",
                          lastCue === cue.id
                            ? "border-tea-500 bg-tea-500/10"
                            : "border-tea-700/12 bg-cream-50/70 hover:border-tea-400",
                        )}
                      >
                        <span aria-hidden className="text-base leading-none">
                          {cue.emoji}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[0.76rem] font-extrabold text-tea-900">{cue.label}</span>
                        <Play size={13} className="shrink-0 text-tea-700/60" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 rounded-xl bg-tea-500/[0.07] px-3 py-2 text-[0.72rem] font-bold leading-relaxed text-tea-900/70">
            Донаты звучат по сумме: {DONATION_TIERS.filter((t) => t.min > 0)
              .slice()
              .reverse()
              .map((t) => `${t.min}+ ₽`)
              .join(" · ")}{" "}
            — всё богаче с каждым порогом, мелочь до 100 ₽ звенит монеткой. Частые события (чат, разговор) приходят не
            чаще раза в секунду — иначе эфир превращается в пулемёт.
          </p>
        </div>
      </div>

      {/* ---------------------------- свои звуки ------------------------------- */}
      <div className="grib-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-tea-500/15 text-tea-700">
              <SlidersHorizontal size={17} />
            </span>
            <div>
              <p className="font-display text-[1rem] font-black text-tea-950">Свои звуки</p>
              <p className="mt-1 max-w-2xl text-[0.78rem] font-semibold leading-relaxed text-tea-900/60">
                Каждому событию можно назначить любой сигнал из каталога — или тишину. Например, на «подлили чая» поставить
                монетку, а «погладили» выключить совсем. Настройка действует в пульте, на всех страницах и в OBS.
              </p>
            </div>
          </div>
          {customCount > 0 && (
            <button
              type="button"
              onClick={() => update({ bindings: {} })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-cream-50 px-3 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95"
            >
              <RotateCcw size={13} /> Сбросить ({customCount})
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SOUND_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                primeAudio();
                update(preset.patch);
              }}
              title={preset.hint}
              className="rounded-xl border border-tea-700/15 bg-cream-50/80 px-3 py-2 text-left transition hover:border-tea-400 active:scale-95"
            >
              <span className="block text-[0.74rem] font-extrabold text-tea-950">{preset.label}</span>
              <span className="block text-[0.64rem] font-semibold text-tea-800/55">{preset.hint}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3.5">
          {(Object.keys(SOUND_GROUPS) as SoundGroup[]).map((group) => {
            const slots = SOUND_CUES.filter((c) => c.group === group);
            if (slots.length === 0) return null;
            return (
              <div key={group}>
                <p className="text-[0.64rem] font-black uppercase tracking-[0.14em] text-tea-800/55">{SOUND_GROUPS[group].label}</p>
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {slots.map((slot) => {
                    const binding = settings.bindings?.[slot.id] ?? "";
                    const resolved = resolveCue(settings, slot.id);
                    const custom = Boolean(binding);
                    return (
                      <div
                        key={slot.id}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border px-2.5 py-1.5",
                          custom ? "border-tea-500/50 bg-tea-500/[0.07]" : "border-tea-700/12 bg-cream-50/70",
                        )}
                      >
                        <span aria-hidden className="text-base leading-none">
                          {slot.emoji}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.74rem] font-extrabold text-tea-900">{slot.label}</span>
                          <span className="block truncate text-[0.62rem] font-semibold text-tea-800/50">
                            {resolved ? `звучит: ${SOUND_CUES.find((c) => c.id === resolved)?.label ?? resolved}` : "молчит"}
                          </span>
                        </span>
                        <select
                          aria-label={`Звук для события «${slot.label}»`}
                          value={binding}
                          onChange={(e) => setBinding(slot.id, e.target.value as SoundBinding | "")}
                          className="max-w-[8.5rem] shrink-0 rounded-lg border border-tea-700/20 bg-white px-1.5 py-1 text-[0.66rem] font-bold text-tea-900 outline-none focus:border-tea-500"
                        >
                          {OPTIONS.map((o) => (
                            <option key={o.value || "native"} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            primeAudio();
                            const cue = resolved ?? slot.id;
                            playCue(cue, {
                              pack: settings.pack,
                              volume: cueVolume(settings, cue) * 100,
                              reverb: settings.reverb,
                              force: true,
                            });
                            setLastCue(cue);
                          }}
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-tea-700 transition hover:bg-tea-600 hover:text-white active:scale-95"
                          aria-label={`Послушать «${slot.label}»`}
                        >
                          <Play size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-3 rounded-xl bg-tea-500/[0.07] px-3 py-2 text-[0.72rem] font-bold leading-relaxed text-tea-900/70">
          Свои привязки важнее родных сигналов и работают вместе с группами: если группа выключена, слот молчит всё равно.
          «Без звука» глушит одно событие, не трогая остальные.
        </p>
      </div>

      {/* --------------------------------- OBS ---------------------------------- */}
      <div className="grib-card p-5">
        <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
          <Radio size={16} className="text-tea-600" /> Звук в OBS
        </p>
        <ol className="mt-2 space-y-2 text-[0.8rem] font-semibold leading-relaxed text-tea-900/70">
          <li>
            <b>1.</b> В OBS источник <span className="font-mono">Браузер</span> открывает одну постоянную ссылку — ту же,
            что и картинка. Менять её для звука не нужно:
          </li>
          <li className="rounded-lg bg-tea-950 px-3 py-2 font-mono text-[0.7rem] break-all text-[#ffe3d8]">{overlayHref}</li>
          <li>
            <b>2.</b> В редакторе сцены откройте вкладку <b>«Звук и голос»</b> и включите <b>«Звук событий»</b> и{" "}
            <b>«Голос гриба»</b>. Там же их можно сделать громче или тише только для OBS.
          </li>
          <li>
            <b>3.</b> Громкость, тембр, зал и раскладка сигналов берутся из этой страницы — и применяются в OBS сразу,
            как только вы отпустите ползунок.
          </li>
          <li>
            <b>4.</b> Включите в свойствах источника <b>«Управление звуком через OBS»</b> — тогда громкость банки
            появится в микшере отдельной дорожкой.
          </li>
          <li>
            <b>5.</b> Если звука нет — нажмите на источник в предпросмотре OBS один раз: браузер внутри OBS включает звук
            после взаимодействия.
          </li>
        </ol>
        <p className="mt-2 text-[0.7rem] font-semibold text-tea-800/50">
          В обычном браузере звук пульта включается после первого клика по странице — это политика автозапуска, обойти её
          нельзя.
        </p>
      </div>
    </div>
  );
}
