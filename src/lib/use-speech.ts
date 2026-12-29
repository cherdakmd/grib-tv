"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechSettings } from "./speech";
import { SPEECH_EVENTS, speechForEvent } from "./speech";
import { requestAiLine } from "./ai-client";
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
  sayEvent: (event: Pick<EventDTO, "id" | "effectCode" | "actorName" | "amount" | "source"> & { greeting?: string | null }) => void;
  /** Почему ИИ-реплика не получилась (если включена) — для подсказки в UI. */
  aiNotice: string | null;
  /** Почему голос молчит (нет русского системного голоса, не удалось посчитать и т.п.). */
  notice: string | null;
};

function pickVoice(voices: SpeechSynthesisVoice[], name: string): SpeechSynthesisVoice | null {
  if (name) {
    const exact = voices.find((v) => v.name === name);
    if (exact) return exact;
  }
  // Русский — только русский. Раньше брался voices[0], и на машине без русского
  // системного голоса гриб говорил украинским или английским: «а чего он на
  // украинском?». Лучше промолчать и сказать об этом, чем подменить язык.
  return voices.find((v) => v.lang?.toLowerCase().startsWith("ru")) ?? null;
}

/** Кэш готовых WAV: одну и ту же фразу не считаем дважды. */
const wavCache = new Map<string, string>();
const WAV_CACHE_LIMIT = 40;

export function useSpeech(settings: SpeechSettings, replayMs = 2500): Speech {
  const [voices, setVoices] = useState<Array<{ name: string; lang: string }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  /** Причина, по которой ИИ-реплика заменилась заготовкой. */
  const [aiNotice, setAiNotice] = useState<string | null>(null);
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
        if (!voice) {
          // Русского голоса в системе нет. Говорить чужим голосом не будем:
          // пользователь должен понять, почему тишина, и поставить Piper.
          setNotice(
            list.length === 0
              ? "В системе нет голосов Web Speech. Поставьте голос Piper в настройках — он не зависит от Windows."
              : "В системе нет русского голоса Web Speech — молчим, чтобы не говорить с чужим акцентом. Поставьте голос Piper.",
          );
          return;
        }
        setNotice(null);
        utter.voice = voice;
        utter.lang = voice.lang;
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
        void sayWithEngine(line).catch((error: unknown) => {
          // Молчаливая подмена движка — худший вариант: человек слышит чужой
          // голос и не понимает, почему. Объясняем и только потом пробуем
          // системный голос (и только русский).
          const reason = error instanceof Error ? error.message : String(error);
          setNotice(`Голос Piper не сработал (${reason}). Проверьте «Настройки → Голос и реплики».`);
          speakSystem(line);
        });
        return;
      }
      speakSystem(line);
    },
    [settings.enabled, engine, sayWithEngine, speakSystem, replayMs],
  );

  const sayEvent = useCallback(
    (event: Pick<EventDTO, "id" | "effectCode" | "actorName" | "amount" | "source"> & { greeting?: string | null }) => {
      if (!settings.enabled || !settings.events) return;
      const base = speechForEvent(event, settings.phrases);
      // Личное приветствие из памяти («С возвращением, Аня!») говорим перед
      // репликой события — и без ИИ, и как заготовку для ИИ.
      const greet = String(event.greeting ?? "").trim();
      const line = greet ? `${greet} ${base ?? ""}`.replace(/\s+/g, " ").trim() : base;
      if (!settings.ai?.enabled) {
        if (line) speak(line);
        return;
      }
      // ИИ-реплика: пока модель думает, ничего не говорим, но и не молчим
      // совсем — в ответе всегда есть заготовка на случай осечки.
      const fallback = line ?? "Ммм, приятно.";
      const label = SPEECH_EVENTS.find((item) => item.code === String(event.effectCode ?? ""))?.label;
      void requestAiLine({
        kind: "event",
        eventId: String(event.id ?? ""),
        code: String(event.effectCode ?? ""),
        label,
        name: String(event.actorName ?? "").trim() || undefined,
        amount: Number(event.amount ?? 0) || undefined,
        fallback,
      }).then((result) => {
        if (result.source === "fallback" && result.error) setAiNotice(`ИИ-реплика не удалась: ${result.error}`);
        else if (result.source === "ai") setAiNotice(null);
        speak(result.text);
      });
    },
    [settings.enabled, settings.events, settings.phrases, settings.ai?.enabled, speak],
  );

  return { speak, voices, supported, engine, sayEvent, aiNotice, notice };
}

/**
 * Озвучка журнала: говорим на каждое новое событие (верхушка списка).
 * Первое событие при загрузке пропускаем — иначе страница «здоровается»
 * старыми донатами.
 */
export function useEventSpeech(
  events: EventDTO[] | undefined,
  settings: SpeechSettings,
): {
  speak: (text: string) => void;
  voices: Array<{ name: string; lang: string }>;
  supported: boolean;
  engine: "piper" | "system";
  notice: string | null;
  aiNotice: string | null;
} {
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

  return {
    speak: speech.speak,
    voices: speech.voices,
    supported: speech.supported,
    engine: speech.engine,
    notice: speech.notice,
    aiNotice: speech.aiNotice,
  };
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
  const aiEnabled = Boolean(settings.ai?.enabled);
  useEffect(() => {
    if (!settings.enabled || !settings.chatter || !mood) return;
    // Первая реплика — через полминуты после включения, дальше по интервалу.
    const say = () => {
      const fallback = chatterSpeech(mood, replica, Math.random(), settings.chatterLines);
      if (!aiEnabled) {
        speakRef.current(fallback);
        return;
      }
      void requestAiLine({ kind: "chatter", mood, fallback }).then((result) => speakRef.current(result.text));
    };
    const first = setTimeout(say, 30_000);
    // Интервал задаёт стример (speech.chatterSeconds), но не чаще раза в 30 секунд.
    const timer = setInterval(say, Math.max(30_000, everyMs));
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [settings.enabled, settings.chatter, settings.chatterLines, mood, replica, everyMs, aiEnabled]);
  return speech.speak;
}
