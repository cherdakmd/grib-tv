"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechSettings } from "./speech";
import { speechForEvent } from "./speech";
import { parseVoice } from "./voice/catalog";
import { duckSfx } from "./sound-engine";
import type { EventDTO, Mood } from "./game";
import { chatterSpeech } from "./speech";

// ===========================================================================
// use-speech.ts — озвучивание реплик гриба.
//
// Два движка:
//   1) нейросетевой (piper:…) — WAV считает наш сервер (Piper + eSpeak-фонемы),
//      отдаёт /api/voice/tts, играем через <audio>; работает, даже если в
//      системе нет ни одного русского голоса;
//   2) системный — Web Speech API браузера.
// Выбор живёт в строке голоса: «piper:irina» или имя системного голоса.
// ===========================================================================

type Speech = {
  speak: (text: string) => void;
  voices: Array<{ name: string; lang: string }>;
  supported: boolean;
  /** Нейросетевой голос выбран пользователем. */
  engine: "piper" | "system";
  /** Сказать реплику события (если включено). */
  sayEvent: (event: Pick<EventDTO, "effectCode" | "actorName" | "amount" | "source">) => void;
};

function pickVoice(voices: SpeechSynthesisVoice[], name: string): SpeechSynthesisVoice | null {
  if (name) {
    const exact = voices.find((v) => v.name === name);
    if (exact) return exact;
  }
  // Без явного выбора — русский, иначе первый попавшийся.
  return voices.find((v) => v.lang?.toLowerCase().startsWith("ru")) ?? voices[0] ?? null;
}

/** Кэш готовых WAV: одну и ту же фразу не считаем дважды. */
const wavCache = new Map<string, string>();
const WAV_CACHE_LIMIT = 40;

export function useSpeech(settings: SpeechSettings, replayMs = 2500): Speech {
  const [voices, setVoices] = useState<Array<{ name: string; lang: string }>>([]);
  const lastAt = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const engine = parseVoice(settings.voice).engine;
  const browserSpeech = typeof window !== "undefined" && "speechSynthesis" in window;
  const supported = engine === "piper" ? true : browserSpeech;

  useEffect(() => {
    if (!supported) return;
    const read = () => {
      const list = window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang }));
      setVoices(list);
    };
    read();
    window.speechSynthesis.addEventListener("voiceschanged", read);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", read);
  }, [supported]);

  // Свой движок: WAV с сервера + <audio>. Текст один и тот же — из кэша.
  const sayWithEngine = useCallback(
    async (line: string) => {
      const key = `${settings.voice}|${settings.rate}|${line}`;
      let url = wavCache.get(key);
      if (!url) {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: line,
            voice: settings.voice,
            rate: settings.rate,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        if (wavCache.size >= WAV_CACHE_LIMIT) {
          const first = wavCache.keys().next().value;
          if (first) {
            const stale = wavCache.get(first);
            if (stale) URL.revokeObjectURL(stale);
            wavCache.delete(first);
          }
        }
        wavCache.set(key, url);
      }
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = url;
      audio.volume = Math.min(1, Math.max(0, settings.volume / 100));
      // Пока гриб говорит, сигналы уходят на второй план (настройка «даккинг»).
      duckSfx(1800);
      audio.addEventListener(
        "loadedmetadata",
        () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) duckSfx(audio.duration * 1000);
        },
        { once: true },
      );
      audio.addEventListener("ended", () => duckSfx(0), { once: true });
      await audio.play();
    },
    [settings.voice, settings.rate, settings.volume],
  );

  const speakSystem = useCallback(
    (line: string) => {
      if (!browserSpeech) return;
      try {
        const list = window.speechSynthesis.getVoices();
        const utter = new SpeechSynthesisUtterance(line);
        const voice = pickVoice(list, settings.voice);
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang;
        } else {
          utter.lang = "ru-RU";
        }
        utter.rate = settings.rate;
        utter.pitch = settings.pitch;
        utter.volume = Math.min(1, Math.max(0, settings.volume / 100));
        utter.onstart = () => duckSfx(Math.max(800, line.length * 80));
        window.speechSynthesis.speak(utter);
      } catch {
        /* браузер без синтеза — просто молчим */
      }
    },
    [browserSpeech, settings.voice, settings.rate, settings.pitch, settings.volume],
  );

  const speak = useCallback(
    (text: string) => {
      if (!settings.enabled) return;
      const line = String(text ?? "").trim();
      if (!line) return;
      const now = Date.now();
      // Не тараторим: две фразы ближе двух секунд — это шум в эфире.
      if (now - lastAt.current < replayMs) return;
      lastAt.current = now;

      // Нейросетевой голос: системные голоса не нужны вообще.
      if (engine === "piper") {
        void sayWithEngine(line).catch(() => speakSystem(line));
        return;
      }
      speakSystem(line);
    },
    [settings.enabled, engine, sayWithEngine, speakSystem, replayMs],
  );

  const sayEvent = useCallback(
    (event: Pick<EventDTO, "effectCode" | "actorName" | "amount" | "source">) => {
      if (!settings.enabled || !settings.events) return;
      const line = speechForEvent(event, settings.phrases);
      if (line) speak(line);
    },
    [settings.enabled, settings.events, settings.phrases, speak],
  );

  return { speak, voices, supported, engine, sayEvent };
}

/**
 * Озвучка журнала: говорим на каждое новое событие (верхушка списка).
 * Первое событие при загрузке пропускаем — иначе страница «здоровается»
 * старыми донатами.
 */
export function useEventSpeech(
  events: EventDTO[] | undefined,
  settings: SpeechSettings,
): { speak: (text: string) => void; voices: Array<{ name: string; lang: string }>; supported: boolean; engine: "piper" | "system" } {
  const speech = useSpeech(settings);
  const lastId = useRef<string | null>(null);
  const sayRef = useRef(speech.sayEvent);

  // Колбэк держим в ref: иначе эффект перезапускается на каждый рендер пульта
  // (он опрашивает сервер постоянно) и может проглотить событие.
  useEffect(() => {
    sayRef.current = speech.sayEvent;
  }, [speech.sayEvent]);

  useEffect(() => {
    if (!events || events.length === 0 || !settings.enabled) return;
    const top = events[0];
    if (lastId.current === null) {
      lastId.current = top.id;
      return;
    }
    if (lastId.current === top.id) return;
    lastId.current = top.id;
    sayRef.current(top);
  }, [events, settings.enabled]);

  return { speak: speech.speak, voices: speech.voices, supported: speech.supported, engine: speech.engine };
}

/** Болтовня питомца: реплика по настроению и надетой фразе. */
export function useChatterSpeech(
  settings: SpeechSettings,
  mood: Mood | undefined,
  replica: string | undefined,
  everyMs: number,
): (text: string) => void {
  const speech = useSpeech(settings);
  const speakRef = useRef(speech.speak);
  useEffect(() => {
    speakRef.current = speech.speak;
  }, [speech.speak]);
  useEffect(() => {
    if (!settings.enabled || !settings.chatter || !mood) return;
    // Первая реплика — через полминуты после включения, дальше по интервалу.
    const line = () => chatterSpeech(mood, replica, Math.random(), settings.chatterLines);
    const first = setTimeout(() => speakRef.current(line()), 30_000);
    const timer = setInterval(() => speakRef.current(line()), Math.max(45_000, everyMs));
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [settings.enabled, settings.chatter, settings.chatterLines, mood, replica, everyMs]);
  return speech.speak;
}
