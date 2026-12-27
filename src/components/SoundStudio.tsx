"use client";

import { useCallback, useState } from "react";
import { Check, Headphones, Play, Radio, RotateCcw, SlidersHorizontal, Volume2 } from "lucide-react";
import { cn } from "@/lib/game";
import {
  DONATION_TIERS,
  SOUND_CUES,
  SOUND_GROUPS,
  SOUND_PACKS,
  bindingOptions,
  customBindingCount,
  resolveCue,
  type SoundBinding,
  type SoundBindings,
  type SoundCueId,
  type SoundGroup,
  type SoundPackChoice,
  type SoundSettings,
} from "@/lib/sound";
import { audioState, playCue, primeAudio } from "@/lib/sound-engine";
import { useSoundSettings } from "@/lib/use-sound";
import { DEFAULT_SPEECH, type SpeechSettings } from "@/lib/speech";
import VoiceCard from "./VoiceCard";

// ===========================================================================
// SoundStudio — страница /sound: набор сигналов, громкость и проверка каждого
// звука по кнопке. Настройки уходят в базу и localStorage, поэтому пульт и
// оверлей в OBS звучат одинаково.
// ===========================================================================

const PACK_LIST: Array<{ id: SoundPackChoice; label: string; hint: string }> = [
  { id: "auto", label: "По стилю банки", hint: "Тембр подстраивается под графику гриба" },
  ...Object.entries(SOUND_PACKS).map(([id, p]) => ({ id: id as SoundPackChoice, label: p.label, hint: p.hint })),
];

export default function SoundStudio({
  initial,
  overlayHref,
  speech,
  replica,
}: {
  initial: SoundSettings;
  overlayHref: string;
  /** Синтез речи: настройки голоса питомца (см. lib/speech.ts). */
  speech?: SpeechSettings;
  replica?: string;
}) {
  const { settings, update } = useSoundSettings(initial);
  const [lastCue, setLastCue] = useState<SoundCueId | null>(null);
  const [audioHint, setAudioHint] = useState<string | null>(null);

  const test = useCallback(
    (cue: SoundCueId) => {
      primeAudio();
      const played = playCue(cue, { pack: settings.pack, volume: settings.volume });
      setLastCue(cue);
      if (!played || audioState() !== "running") {
        setAudioHint("Браузер разрешит звук после первого клика по странице — нажмите ещё раз.");
      } else {
        setAudioHint(null);
      }
    },
    [settings.pack, settings.volume],
  );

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
      playCue(value, { pack: settings.pack, volume: settings.volume });
    }
  };

  const customCount = customBindingCount(settings);
  const OPTIONS = bindingOptions();

  const PRESETS: Array<{ id: string; label: string; hint: string; apply: () => void }> = [
    {
      id: "native",
      label: "Всё родное",
      hint: "Сбросить свои привязки и вернуть авторские сигналы",
      apply: () => update({ bindings: {}, groups: { care: true, chat: true, donations: true, growth: true, health: true } }),
    },
    {
      id: "money",
      label: "Только деньги",
      hint: "Донаты и баллы звучат, уход и чат — тихо",
      apply: () => update({ bindings: {}, groups: { care: false, chat: false, donations: true, growth: true, health: true } }),
    },
    {
      id: "calm",
      label: "Спокойный эфир",
      hint: "Крупные донаты и рост — громко, мелочь и уход — без звука",
      apply: () =>
        update({
          groups: { care: true, chat: false, donations: true, growth: true, health: true },
          bindings: { coin: "off", donate: "off", tea: "off", sugar: "off", wash: "off", play: "off", talk: "off" },
        }),
    },
  ];

  return (
    <div className="space-y-5">
      <VoiceCard initial={speech ?? DEFAULT_SPEECH} replica={replica} />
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
                десктоп-приложении. Звук включается после первого клика: так требуют браузеры.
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
                playCue("chat", { pack: settings.pack, volume: Number(settings.volume) });
              }}
              className="mt-1.5 w-full accent-tea-600"
              aria-label="Громкость звука"
            />
            <p className="mt-1 text-[0.7rem] font-semibold text-tea-800/50">
              На эфире советуем 40–60%: звук не должен перекрывать голос.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              primeAudio();
              playCue("bigDonate", { pack: settings.pack, volume: settings.volume });
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.8rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95"
          >
            <Play size={15} /> Проверить громкость
          </button>
        </div>
        {audioHint && (
          <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">{audioHint}</p>
        )}
      </div>

      {/* -------------------------------- тембры -------------------------------- */}
      <div className="grib-card p-5">
        <p className="flex items-center gap-2 font-display text-[1rem] font-black text-tea-950">
          <Headphones size={16} className="text-tea-600" /> Тембр
        </p>
        <p className="mt-1 text-[0.78rem] font-semibold text-tea-900/55">
          «По стилю банки» подхватывает графику гриба: пиксельная сцена звучит квадратом, неон — пилой, акварель —
          мягкими синусами. Клик по карточке сразу проигрывает пример.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PACK_LIST.map((pack) => {
            const active = settings.pack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  primeAudio();
                  update({ pack: pack.id });
                  playCue("stage", { pack: pack.id, volume: settings.volume });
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
            Каждое событие журнала озвучивается своим сигналом. Нажмите, чтобы услышать.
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
            — всё богаче с каждым порогом, мелочь до 100 ₽ звенит монеткой.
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
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                primeAudio();
                preset.apply();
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
                            playCue(cue, { pack: settings.pack, volume: settings.volume });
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
            <b>1.</b> В OBS откройте свойства вашего источника <span className="font-mono">Браузер</span> и вставьте
            ссылку с параметром <span className="font-mono">sound=1</span>:
          </li>
          <li className="rounded-lg bg-tea-950 px-3 py-2 font-mono text-[0.7rem] break-all text-[#ffe3d8]">{overlayHref}</li>
          <li>
            <b>2.</b> Включите в свойствах источника <b>«Управление звуком через OBS»</b> — тогда громкость банки
            появится в микшере отдельной дорожкой.
          </li>
          <li>
            <b>3.</b> Громкость и тембр берутся из этой страницы. Можно переопределить в ссылке:{" "}
            <span className="font-mono">&amp;vol=70&amp;pack=pixel</span>.
          </li>
          <li>
            <b>4.</b> Если звука нет — нажмите на источник в предпросмотре OBS один раз: браузер внутри OBS включает звук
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
