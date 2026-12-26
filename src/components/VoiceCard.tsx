"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, MessageCircle, Mic, Volume2 } from "lucide-react";
import { cn } from "@/lib/game";
import { chatterSpeech, DEFAULT_SPEECH, normalizeSpeechSettings, speechForEvent, signaturePhrase, type SpeechSettings } from "@/lib/speech";
import { useSpeech } from "@/lib/use-speech";

// ===========================================================================
// VoiceCard — «Голос гриба»: синтез речи браузером (Web Speech API).
//
// Голос не скачивается и не отправляется на сервер: всё делает браузер, поэтому
// работает офлайн и в OBS. Настройки общие — в пульте и в оверлее гриб говорит
// одним и тем же голосом.
// ===========================================================================

const SAMPLES: Array<{ id: string; label: string; text: string }> = [
  { id: "hello", label: "Знакомство", text: "Привет, я чайный гриб. Брожу тут потихоньку." },
  { id: "donate", label: "Донат", text: speechForEvent({ effectCode: "big_feed", actorName: "Аня", amount: 500, source: "donation_alerts" }) ?? "Спасибо за донат!" },
  { id: "mood", label: "Настроение", text: chatterSpeech("happy", "replica-philosophy", 0.9) },
];

export default function VoiceCard({ initial = DEFAULT_SPEECH, replica }: { initial?: SpeechSettings; replica?: string }) {
  const [settings, setSettings] = useState<SpeechSettings>(() => normalizeSpeechSettings(initial));
  const { voices, supported, speak } = useSpeech({ ...settings, enabled: true }, 400);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const say = (text: string) => {
    if (!settings.enabled) {
      setNotice("Сначала включите голос — иначе браузер молчит.");
      return;
    }
    speak(text);
  };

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
              Голос синтезирует браузер (Web Speech API): ни mp3, ни интернета. Настройки общие — гриб говорит так же
              и в OBS. Фразы берутся из событий и из надетой реплики в{" "}
              <a href="/look" className="font-extrabold text-tea-700 hover:text-tea-500">
                гардеробе
              </a>
              .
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

      {!supported && (
        <p className="mt-3 rounded-xl border border-berry/25 bg-berry/10 px-3 py-2 text-[0.76rem] font-bold text-berry">
          Этот браузер не умеет синтез речи. Возьмите Chrome, Edge или Safari — в OBS (CEF) голос тоже работает.
        </p>
      )}
      {supported && voices.length === 0 && (
        <p className="mt-3 rounded-xl border border-[#b8860b]/25 bg-[#b8860b]/10 px-3 py-2 text-[0.76rem] font-bold text-[#8a6208]">
          Голоса ещё не загрузились (браузер подтягивает их лениво). Нажмите любую кнопку-образец — список появится.
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Голос</span>
          <select
            value={settings.voice}
            onChange={(e) => update({ voice: e.target.value })}
            className="field-input mt-1"
          >
            <option value="">Автоматически (русский)</option>
            {voices.map((v) => (
              <option key={`${v.name}-${v.lang}`} value={v.name}>
                {v.lang || "—"} · {v.name}
              </option>
            ))}
          </select>
        </label>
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

      <div className="mt-4 flex flex-wrap gap-1.5">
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

      {notice && <p className="mt-3 text-[0.76rem] font-bold text-[#8a6208]">{notice}</p>}
      <p className="mt-3 flex items-center gap-1.5 text-[0.72rem] font-bold text-tea-900/45">
        {busy ? <Loader2 size={12} className="animate-spin" /> : saved ? <Check size={12} className="text-leaf" /> : null}
        {busy ? "Сохраняем…" : saved ? "Сохранено — голос общий для пульта и OBS" : "Изменения сохраняются сами"}
      </p>
    </section>
  );
}

export { SAMPLES as VOICE_SAMPLES };
