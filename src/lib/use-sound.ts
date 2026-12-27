"use client";

// ===========================================================================
// use-sound.ts — клиентская обвязка звука.
//
// Настройки живут в базе (ими пользуется и оверлей в OBS), а локальная копия в
// localStorage даёт мгновенную реакцию без перезагрузки и работает, если сессии
// нет. Событие SOUND_EVENT синхронизирует все компоненты и вкладки.
// ===========================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import {
  cueForEvent,
  cueToPlay,
  cueVolume,
  SOUND_CUES,
  SOUND_EVENT,
  SOUND_STORAGE_KEY,
  type SoundSettings,
} from "./sound";
import { applyMix, playCue, primeAudio } from "./sound-engine";

function readLocal(): SoundSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SoundSettings) : null;
  } catch {
    return null;
  }
}

function writeLocal(settings: SoundSettings): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

/**
 * Настройки звука: локальная копия поверх серверных, сохранение в базу «в фоне».
 */
export function useSoundSettings(initial: SoundSettings): {
  settings: SoundSettings;
  update: (patch: Partial<SoundSettings>, persist?: boolean) => void;
} {
  const [settings, setSettings] = useState<SoundSettings>(initial);

  // Локальная копия важнее серверной: она свежее (её пишет шапка/студия).
  useEffect(() => {
    const local = readLocal();
    if (local) setSettings((prev) => ({ ...prev, ...local, groups: { ...prev.groups, ...local.groups } }));
  }, []);

  useEffect(() => {
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<SoundSettings>).detail;
      if (detail) setSettings(detail);
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== SOUND_STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as SoundSettings;
        setSettings(parsed);
      } catch {
        /* мусор в хранилище игнорируем */
      }
    };
    window.addEventListener(SOUND_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SOUND_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = useCallback(
    (patch: Partial<SoundSettings>, persist = true) => {
      setSettings((prev) => {
        const next: SoundSettings = {
          ...prev,
          ...patch,
          groups: { ...prev.groups, ...(patch.groups ?? {}) },
          // Привязки передаются целиком: так можно и удалить ключ («родной звук»).
          bindings: patch.bindings ? { ...patch.bindings } : prev.bindings,
        };
        writeLocal(next);
        window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: next }));
        if (persist) {
          void fetch("/api/integrations/settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sound: next }),
          }).catch(() => undefined);
        }
        return next;
      });
    },
    [],
  );

  // Микширование: даккинг под голос и стерео живут в движке, поэтому держим
  // их в актуальном состоянии при любом изменении настроек.
  useEffect(() => {
    applyMix({
      duckLevel: settings.duckVoice ? settings.duckLevel : 0,
      stereo: settings.stereo,
    });
  }, [settings.duckVoice, settings.duckLevel, settings.stereo]);

  // Первый жест пользователя будит звук — без него браузер молчит.
  useEffect(() => {
    const onGesture = () => primeAudio();
    window.addEventListener("pointerdown", onGesture, { once: true });
    window.addEventListener("keydown", onGesture, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, []);

  return { settings, update };
}

/**
 * Озвучивание журнала: играет сигнал только для событий, пришедших после
 * открытия страницы, — никакой «очереди накопившегося за ночь» звука.
 */
export function useSoundCues(
  events: Array<{ id: string }> | undefined,
  settings: SoundSettings,
  art?: string | null,
): void {
  const seen = useRef<Set<string> | null>(null);
  const settingsRef = useRef(settings);

  // Микшер нужен и в OBS-оверлее: там нет карточки настроек, но стерео и
  // приглушение под голос должны работать так же, как в пульте.
  useEffect(() => {
    applyMix({ duckLevel: settings.duckVoice ? settings.duckLevel : 0, stereo: settings.stereo });
  }, [settings.duckVoice, settings.duckLevel, settings.stereo]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!events) return;
    if (seen.current === null) {
      seen.current = new Set(events.map((e) => e.id));
      return;
    }
    const fresh = events.filter((e) => !seen.current?.has(e.id)).reverse();
    for (const ev of fresh) seen.current.add(ev.id);
    if (fresh.length === 0) return;

    for (const ev of fresh as Array<{ id: string; effectCode?: string | null; source?: string | null; amount?: number | null }>) {
      const slot = cueForEvent(ev);
      if (!slot) continue;
      const current = settingsRef.current;
      // Своя раскладка: слот может играть другой сигнал или молчать совсем.
      const cue = cueToPlay(current, slot);
      if (!cue) continue;
      playCue(cue, {
        pack: current.pack,
        art,
        volume: cueVolume(current, cue) * 100,
        reverb: current.reverb,
        group: SOUND_CUES.find((def) => def.id === cue)?.group ?? null,
      });
    }
  }, [events, art]);
}
