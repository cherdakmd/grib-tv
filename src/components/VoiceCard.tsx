"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Cpu,
  Loader2,
  MessageCircle,
  Mic,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/game";
import {
  DEFAULT_SPEECH,
  MAX_PROFILES,
  SPEECH_EVENTS,
  normalizeSpeechSettings,
  signaturePhrase,
  speechForEvent,
  type SpeechSettings,
  type VoiceProfile,
} from "@/lib/speech";
import { useSpeech } from "@/lib/use-speech";
import {
  DEFAULT_VOICE_ID,
  VOICE_CATALOG,
  catalogVoice,
  parseVoice,
  resolveVoiceParams,
  voiceString,
  voicesByGroup,
  type VoiceGroup,
} from "@/lib/voice/catalog";

// ===========================================================================
// VoiceCard — «Голос гриба».
//
// Два движка на выбор:
//   • свой (Грибофон) — eSpeak-NG в WASM внутри приложения: настоящий движок с
//     русским словарём, 20 голосов каталога, ничего не скачивается и не зависит
//     от системных голосов;
//   • системный — Web Speech API браузера.
// Дальше — свои реплики на события, свои болталки и профили голоса.
// ===========================================================================

const SAMPLES: Array<{ id: string; label: string; text: string }> = [
  { id: "hello", label: "Знакомство", text: "Привет, я чайный гриб. Брожу тут потихоньку." },
  {
    id: "donate",
    label: "Донат",
    text:
      speechForEvent({ effectCode: "big_feed", actorName: "Аня", amount: 500, source: "donation_alerts" }) ??
      "Спасибо за донат!",
  },
  { id: "mood", label: "Настроение", text: "Брожение — это и есть жизнь." },
];

const VOICE_PRESETS: Array<{ id: string; label: string; hint: string; rate: number; pitch: number }> = [
  { id: "baritone", label: "Баритон", hint: "Солидный гриб-старожил", rate: 0.9, pitch: 0.7 },
  { id: "normal", label: "Обычный", hint: "Нейтральный голос", rate: 1, pitch: 1.05 },
  { id: "kid", label: "Малыш", hint: "Тонкий и быстрый", rate: 1.2, pitch: 1.6 },
  { id: "narrator", label: "Диктор", hint: "Спокойно и размеренно", rate: 0.95, pitch: 0.95 },
];

type TabId = "voice" | "phrases" | "profiles";

export default function VoiceCard({ initial = DEFAULT_SPEECH, replica }: { initial?: SpeechSettings; replica?: string }) {
  const [settings, setSettings] = useState<SpeechSettings>(() => normalizeSpeechSettings(initial));
  const { voices, supported, speak } = useSpeech({ ...settings, enabled: true }, 400);
  const [tab, setTab] = useState<TabId>("voice");
  const [group, setGroup] = useState<VoiceGroup | "все">("все");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [profileName, setProfileName] = useState("");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const seq = useRef(0);

  const engine = parseVoice(settings.voice).engine;
  const activeId = engine === "gribo" ? catalogVoice(parseVoice(settings.voice).id).id : "";
  const active = engine === "gribo" ? catalogVoice(activeId) : null;
  const resolved = useMemo(() => resolveVoiceParams(activeId || DEFAULT_VOICE_ID, settings.tune), [activeId, settings.tune]);

  const persist = useCallback(async (next: SpeechSettings) => {
    setBusy(true);
    try {
      const res = await fetch("/api/integrations/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speech: next }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      setNotice(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить голос");
    } finally {
      setBusy(false);
    }
  }, []);

  const update = (patch: Partial<SpeechSettings>) => {
    setSettings((prev) => {
      const next = normalizeSpeechSettings({ ...prev, ...patch });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void persist(next), 450);
      return next;
    });
  };

  // Плеер создаём один раз в эффекте: так его видно и в уборке, и в обработчике.
  useEffect(() => {
    const el = new Audio();
    audio.current = el;
    return () => {
      el.pause();
      el.removeAttribute("src");
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const say = (text: string) => {
    if (!settings.enabled) {
      setNotice("Сначала включите голос — иначе он молчит.");
      return;
    }
    speak(text);
  };

  /** Прослушать голос каталога его собственной фразой, не меняя настройку. */
  const previewVoice = async (id: string, text: string) => {
    setPreviewing(id);
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: voiceString(id),
          rate: settings.rate,
          pitch: settings.pitch,
          tune: settings.tune,
        }),
      });
      if (!res.ok) throw new Error(`Ошибка ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const player = audio.current;
      if (!player) {
        URL.revokeObjectURL(url);
        return;
      }
      player.src = url;
      player.volume = Math.min(1, Math.max(0, settings.volume / 100));
      player.onended = () => URL.revokeObjectURL(url);
      await player.play();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось проиграть образец");
    } finally {
      setPreviewing(null);
    }
  };

  /**
   * Ползунки не «прыгают»: при первом касании фиксируем все три значения от
   * текущего голоса, дальше каждое живёт само.
   */
  const touchTune = (key: "pitch" | "rate" | "range", value: number) => {
    const base = {
      pitch: settings.tune.pitch || resolved.pitch,
      rate: settings.tune.rate || resolved.rate,
      range: settings.tune.range || resolved.range,
    };
    update({ tune: { ...base, [key]: value } });
  };

  const phraseCodes = useMemo(() => Object.keys(settings.phrases ?? {}), [settings.phrases]);

  const setPhrase = (code: string, text: string) => {
    const next = { ...(settings.phrases ?? {}) };
    if (text.trim()) next[code] = text.slice(0, 180);
    else delete next[code];
    update({ phrases: next });
  };

  const saveProfile = () => {
    const label = (profileName || "").trim() || `Голос ${(settings.profiles?.length ?? 0) + 1}`;
    if ((settings.profiles?.length ?? 0) >= MAX_PROFILES) {
      setNotice(`Больше ${MAX_PROFILES} голосов не сохраню — удалите лишний.`);
      return;
    }
    const profile: VoiceProfile = {
      id: `voice-${seq.current++}`,
      label: label.slice(0, 40),
      voice: settings.voice,
      rate: settings.rate,
      pitch: settings.pitch,
      tune: settings.tune,
    };
    update({ profiles: [...(settings.profiles ?? []), profile] });
    setProfileName("");
    setNotice(`Голос «${profile.label}» сохранён.`);
  };

  const groups = voicesByGroup();
  const shown = group === "все" ? VOICE_CATALOG : VOICE_CATALOG.filter((v) => v.group === group);

  return (
    <section className="grib-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-[#7b3ff2] to-[#3ef2ff] text-white">
            <Mic size={20} />
          </span>
          <div>
            <p className="font-display text-[1rem] font-black text-tea-950">Голос гриба</p>
            <p className="mt-1 max-w-xl text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">
              Два движка: <b>свой</b> — eSpeak-NG внутри программы, 20 голосов и русский словарь, без интернета и
              без системных голосов, — и <b>системный</b> (Web Speech API). Здесь же свои реплики на события и
              профили голоса.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => update({ enabled: !settings.enabled })}
          aria-pressed={settings.enabled}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[0.78rem] font-extrabold transition",
            settings.enabled ? "bg-tea-700 text-cream-50 hover:bg-tea-600" : "bg-tea-950/[0.07] text-tea-800/70 hover:bg-tea-950/10",
          )}
        >
          <Volume2 size={15} /> {settings.enabled ? "Голос включён" : "Включить голос"}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {[
          { id: "voice" as const, label: "Движок и голос" },
          { id: "phrases" as const, label: "Свои реплики" },
          { id: "profiles" as const, label: "Профили голоса" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
            className={cn(
              "rounded-full px-3 py-1.5 text-[0.74rem] font-extrabold transition",
              tab === t.id ? "bg-tea-700 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ------------------------- ДВИЖОК И ГОЛОС ------------------------- */}
      {tab === "voice" && (
        <div className="mt-4 space-y-4">
          {/* Выбор движка */}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => update({ voice: voiceString(activeId || DEFAULT_VOICE_ID) })}
              aria-pressed={engine === "gribo"}
              className={cn(
                "rounded-2xl border p-3 text-left transition",
                engine === "gribo"
                  ? "border-transparent bg-gradient-to-br from-[#f4ecff] to-[#e8fbff] ring-2 ring-[#7b3ff2]/50"
                  : "border-tea-700/15 bg-white/60 hover:border-tea-400",
              )}
            >
              <span className="flex items-center gap-2">
                <Cpu size={15} className="text-[#7b3ff2]" />
                <b className="font-display text-[0.86rem] font-black text-tea-950">Свой движок · Грибофон</b>
                {engine === "gribo" && <Check size={14} className="ml-auto text-leaf" />}
              </span>
              <span className="mt-1 block text-[0.72rem] font-semibold leading-snug text-tea-900/60">
                eSpeak-NG (WASM) с русским словарём — настоящий синтезатор, а не имитация: 20 голосов каталога,
                три ползунка под себя. Ничего не скачивается, работает даже там, где в системе нет русского голоса,
                и звучит одинаково в пульте, в OBS и в десктопе.
              </span>
            </button>
            <button
              type="button"
              onClick={() => update({ voice: "" })}
              aria-pressed={engine === "system"}
              className={cn(
                "rounded-2xl border p-3 text-left transition",
                engine === "system"
                  ? "border-transparent bg-tea-100 ring-2 ring-tea-500"
                  : "border-tea-700/15 bg-white/60 hover:border-tea-400",
              )}
            >
              <span className="flex items-center gap-2">
                <Waves size={15} className="text-tea-700" />
                <b className="font-display text-[0.86rem] font-black text-tea-950">Системный · Web Speech</b>
                {engine === "system" && <Check size={14} className="ml-auto text-leaf" />}
              </span>
              <span className="mt-1 block text-[0.72rem] font-semibold leading-snug text-tea-900/60">
                Голоса операционной системы: их набор зависит от Windows / macOS / Linux. Плюс — живая интонация,
                минус — на Linux их часто нет вовсе, а «по имени» голос всё равно должен быть установлен.
              </span>
            </button>
          </div>

          {engine === "system" && !supported && (
            <p className="rounded-xl border border-berry/25 bg-berry/10 px-3 py-2 text-[0.76rem] font-bold text-berry">
              Этот браузер не умеет системный синтез. Переключитесь на «Свой движок» — он работает везде.
            </p>
          )}

          {/* Каталог своего движка */}
          {engine === "gribo" && (
            <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                  Каталог голосов · {VOICE_CATALOG.length}
                </p>
                <span className="rounded-full bg-leaf/15 px-2 py-0.5 text-[0.64rem] font-black uppercase tracking-wide text-[#3f6b28]">
                  всё внутри, скачивать нечего
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {(["все", ...groups.map((g) => g.group)] as Array<VoiceGroup | "все">).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroup(g)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[0.68rem] font-extrabold transition",
                      group === g ? "bg-tea-950 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
                    )}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {shown.map((v) => {
                  const selected = v.id === activeId;
                  return (
                    <li key={v.id}>
                      <div
                        className={cn(
                          "flex items-start gap-2 rounded-xl border px-2.5 py-2 transition",
                          selected ? "border-tea-600 bg-tea-100" : "border-tea-700/12 bg-cream-50/70 hover:border-tea-400",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => update({ voice: voiceString(v.id) })}
                          className="min-w-0 flex-1 text-left"
                          aria-pressed={selected}
                        >
                          <span className="flex items-center gap-1.5">
                            <b className="text-[0.82rem] font-black text-tea-950">{v.label}</b>
                            <span className="text-[0.6rem] font-black uppercase tracking-wide text-tea-900/35">
                              {v.group}
                            </span>
                            {selected && <Check size={12} className="text-leaf" />}
                          </span>
                          <span className="mt-0.5 block text-[0.68rem] font-semibold leading-snug text-tea-900/55">
                            {v.tagline}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void previewVoice(v.id, v.sample)}
                          aria-label={`Послушать голос ${v.label}`}
                          className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-tea-700 ring-1 ring-tea-700/15 transition hover:bg-tea-100"
                        >
                          {previewing === v.id ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {active && (
                <p className="mt-2 rounded-xl bg-tea-950/[0.04] px-2.5 py-2 text-[0.7rem] font-semibold leading-snug text-tea-900/60">
                  <b className="text-tea-950">{active.label}</b>: {active.tagline}. Образец — «{active.sample}»
                </p>
              )}
            </div>
          )}

          {/* Системный голос */}
          {engine === "system" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Голос из системы</span>
                <select value={settings.voice} onChange={(e) => update({ voice: e.target.value })} className="field-input mt-1">
                  <option value="">Автоматически (русский)</option>
                  {voices.map((v) => (
                    <option key={`${v.name}-${v.lang}`} value={v.name}>
                      {v.lang || "—"} · {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Свой голос по имени</span>
                <input
                  value={settings.voice}
                  onChange={(e) => update({ voice: e.target.value })}
                  placeholder="например, Microsoft Irina"
                  className="field-input mt-1"
                />
                <span className="mt-1 block text-[0.66rem] font-semibold leading-snug text-tea-900/45">
                  Имя можно вписать руками, если голоса нет в списке. Новые голоса ставятся в системе: Windows —
                  «Параметры → Время и язык → Речь», macOS — «Системные настройки → Специальные возможности → Речь».
                </span>
              </label>
              {supported && voices.length === 0 && (
                <p className="rounded-xl border border-[#b8860b]/25 bg-[#b8860b]/10 px-3 py-2 text-[0.76rem] font-bold text-[#8a6208] sm:col-span-2">
                  Голоса ещё не загрузились (браузер подтягивает их лениво). Нажмите любую кнопку-образец — список
                  появится.
                </p>
              )}
            </div>
          )}

          {/* Тембр своего движка */}
          {engine === "gribo" && (
            <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                  Голос под себя · поверх каталога
                </p>
                <button
                  type="button"
                  onClick={() => update({ tune: { pitch: 0, rate: 0, range: 0 } })}
                  className="inline-flex items-center gap-1 text-[0.64rem] font-black uppercase text-tea-600 hover:underline"
                >
                  <RotateCcw size={10} /> как в каталоге
                </button>
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/55">
                    Тон · {resolved.pitch}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={99}
                    step={1}
                    value={resolved.pitch}
                    onChange={(e) => touchTune("pitch", Number(e.target.value))}
                    className="mt-1.5 w-full accent-tea-600"
                  />
                </label>
                <label className="block">
                  <span className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/55">
                    Скорость · {resolved.rate} слов/мин
                  </span>
                  <input
                    type="range"
                    min={80}
                    max={300}
                    step={5}
                    value={resolved.rate}
                    onChange={(e) => touchTune("rate", Number(e.target.value))}
                    className="mt-1.5 w-full accent-tea-600"
                  />
                </label>
                <label className="block">
                  <span className="text-[0.68rem] font-black uppercase tracking-wider text-tea-800/55">
                    Интонация · {resolved.range}%
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    step={1}
                    value={resolved.range}
                    onChange={(e) => touchTune("range", Number(e.target.value))}
                    className="mt-1.5 w-full accent-tea-600"
                  />
                </label>
              </div>
              <p className="mt-1.5 text-[0.66rem] font-semibold leading-snug text-tea-900/45">
                Первое касание ползунка фиксирует все три значения от выбранного голоса — дальше они ваши и больше не
                прыгают. «Как в каталоге» возвращает голос к исходному.
              </p>
            </div>
          )}

          {/* Общие параметры речи */}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                Темп · {settings.rate.toFixed(2)}×
              </span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={settings.rate}
                onChange={(e) => update({ rate: Number(e.target.value) })}
                className="mt-2 w-full accent-tea-600"
              />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                Высота · {settings.pitch.toFixed(2)}
              </span>
              <input
                type="range"
                min={0.4}
                max={1.8}
                step={0.05}
                value={settings.pitch}
                onChange={(e) => update({ pitch: Number(e.target.value) })}
                className="mt-2 w-full accent-tea-600"
              />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Громкость · {settings.volume}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.volume}
                onChange={(e) => update({ volume: Number(e.target.value) })}
                className="mt-2 w-full accent-tea-600"
              />
            </label>
          </div>

          {engine === "system" && (
            <div>
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Быстрые характеры</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {VOICE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.hint}
                    onClick={() => update({ rate: p.rate, pitch: p.pitch })}
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-[0.74rem] font-extrabold transition",
                      Math.abs(settings.rate - p.rate) < 0.03 && Math.abs(settings.pitch - p.pitch) < 0.03
                        ? "border-tea-600 bg-tea-600 text-cream-50"
                        : "border-tea-700/20 bg-white/70 text-tea-800/70 hover:border-tea-400",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-tea-950/[0.05] px-3 py-2 text-[0.74rem] font-extrabold text-tea-800">
              <input type="checkbox" checked={settings.events} onChange={(e) => update({ events: e.target.checked })} className="accent-tea-600" />
              Комментировать события
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-tea-950/[0.05] px-3 py-2 text-[0.74rem] font-extrabold text-tea-800">
              <input type="checkbox" checked={settings.chatter} onChange={(e) => update({ chatter: e.target.checked })} className="accent-tea-600" />
              Болтать самому
            </label>
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => say(s.text)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-3 py-2 text-[0.74rem] font-extrabold text-tea-800 transition hover:border-tea-400"
              >
                <MessageCircle size={13} /> {s.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => say(signaturePhrase(replica ?? "replica-classic"))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/20 bg-white px-3 py-2 text-[0.74rem] font-extrabold text-tea-800 transition hover:border-tea-400"
            >
              <Mic size={13} /> Реплика из гардероба
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-tea-950/[0.04] px-3 py-2.5">
            <input
              value={profileName}
              onChange={(e) => setProfileName(e.target.value.slice(0, 40))}
              placeholder="Название своего голоса"
              className="field-input min-w-[10rem] flex-1"
            />
            <button
              type="button"
              onClick={saveProfile}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-3 py-2 text-[0.74rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
            >
              <Plus size={13} /> Сохранить как свой голос
            </button>
          </div>
        </div>
      )}

      {/* ----------------------------- РЕПЛИКИ ----------------------------- */}
      {tab === "phrases" && (
        <div className="mt-4 space-y-4">
          <p className="rounded-xl bg-tea-950/[0.04] px-3 py-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/60">
            Свой текст на событие важнее встроенного. Подстановки: <code className="font-mono">{"{name}"}</code> — имя
            зрителя, <code className="font-mono">{"{amount}"}</code> — сумма, <code className="font-mono">{"{money}"}</code> —
            сумма со словом «рублей». Пустое поле — встроенная фраза.
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            {SPEECH_EVENTS.map((ev) => {
              const value = settings.phrases?.[ev.code] ?? "";
              const builtin = speechForEvent({ effectCode: ev.code, actorName: "Гость", amount: 500, source: "donation_alerts" });
              return (
                <label key={ev.code} className="block rounded-xl border border-tea-700/12 bg-white/60 px-2.5 py-2">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">{ev.label}</span>
                    {value ? (
                      <button
                        type="button"
                        onClick={() => setPhrase(ev.code, "")}
                        className="inline-flex items-center gap-1 text-[0.62rem] font-black uppercase text-tea-600 hover:underline"
                      >
                        <RotateCcw size={10} /> встроенная
                      </button>
                    ) : null}
                  </span>
                  <input
                    value={value}
                    onChange={(e) => setPhrase(ev.code, e.target.value)}
                    placeholder={builtin ?? "своя фраза"}
                    maxLength={180}
                    className="field-input mt-1 text-[0.8rem]"
                  />
                </label>
              );
            })}
          </div>

          <div className="rounded-xl border border-tea-700/12 bg-white/60 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Свои болталки</p>
              {settings.chatterLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => update({ chatterLines: [] })}
                  className="inline-flex items-center gap-1 text-[0.64rem] font-black uppercase text-tea-600 hover:underline"
                >
                  <RotateCcw size={10} /> встроенные
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[0.7rem] font-semibold text-tea-900/50">
              По одной фразе в строке — гриб выбирает случайную, когда болтает сам. Пусто — встроенные реплики по
              настроению. Сейчас своих: {settings.chatterLines.length}.
            </p>
            <textarea
              value={settings.chatterLines.join("\n")}
              onChange={(e) => update({ chatterLines: e.target.value.split("\n").map((l) => l.trim()).filter(Boolean) })}
              rows={5}
              placeholder={"Буль-буль, я тут.\nКто нальёт чаю?\nЯ сегодня задумчивый."}
              className="field-input mt-2 w-full text-[0.82rem]"
            />
          </div>

          <p className="text-[0.72rem] font-bold text-tea-900/45">
            Своих фраз на события: {phraseCodes.length}. Всё сохраняется в базе — и в пульте, и в OBS гриб говорит
            одинаково.
          </p>
        </div>
      )}

      {/* ----------------------------- ПРОФИЛИ ----------------------------- */}
      {tab === "profiles" && (
        <div className="mt-4 space-y-3">
          <p className="text-[0.76rem] font-semibold leading-relaxed text-tea-900/60">
            Профиль — это сохранённый «свой голос»: голос каталога или системный, тембр, темп и высота. Удобно держать
            «Гриб-баритон» для вечерних эфиров и «Малыш» для утренних.
          </p>
          {settings.profiles.length === 0 ? (
            <p className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2 text-[0.76rem] font-semibold text-tea-900/50">
              Пока пусто. Настройте голос на вкладке «Движок и голос» и нажмите «Сохранить как свой голос».
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {settings.profiles.map((p) => {
                const isGribo = parseVoice(p.voice).engine === "gribo";
                const label = isGribo ? catalogVoice(parseVoice(p.voice).id).label : p.voice || "авто";
                const activeProfile =
                  p.rate === settings.rate && p.pitch === settings.pitch && p.voice === settings.voice;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-2 ring-1 ring-tea-700/10">
                    <span className="min-w-0 flex-1">
                      <b className="text-[0.82rem] font-black text-tea-950">{p.label}</b>
                      <span className="ml-2 text-[0.68rem] font-semibold text-tea-900/50">
                        {label} · {p.rate.toFixed(2)}× · {p.pitch.toFixed(2)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => update({ voice: p.voice, rate: p.rate, pitch: p.pitch, tune: p.tune ?? settings.tune })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.7rem] font-extrabold transition",
                        activeProfile ? "bg-leaf/20 text-[#3f6b28]" : "bg-tea-950/[0.06] text-tea-800 hover:bg-tea-950/10",
                      )}
                    >
                      {activeProfile ? <Check size={12} /> : <Sparkles size={12} />}
                      {activeProfile ? "Включён" : "Применить"}
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ profiles: settings.profiles.filter((x) => x.id !== p.id) })}
                      className="rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry"
                      aria-label={`Удалить голос ${p.label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {notice && <p className="mt-3 text-[0.76rem] font-bold text-[#8a6208]">{notice}</p>}
      <p className="mt-3 flex items-center gap-1.5 text-[0.72rem] font-bold text-tea-900/45">
        {busy ? <Loader2 size={12} className="animate-spin" /> : saved ? <Check size={12} className="text-leaf" /> : null}
        {busy ? "Сохраняем…" : saved ? "Сохранено — голос общий для пульта и OBS" : "Изменения сохраняются сами"}
      </p>
    </section>
  );
}
