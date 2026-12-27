"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/game";
import { SOUND_PACKS, SOUND_STORAGE_KEY, soundSummary, type SoundPackChoice, type SoundSettings } from "@/lib/sound";
import { playCue, primeAudio } from "@/lib/sound-engine";
import { useSoundSettings } from "@/lib/use-sound";

// ===========================================================================
// SoundToggle — быстрое управление звуком в шапке.
//
// Клик по иконке: включить/выключить. Панель рядом: громкость, тембр и ссылка
// в студию звука. Настройки уходят в базу (PATCH) и в localStorage, поэтому
// оверлей в OBS и пульт звучат одинаково.
// ===========================================================================

export default function SoundToggle({ initial }: { initial: SoundSettings }) {
  const { settings, update } = useSoundSettings(initial);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (ev: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    primeAudio();
    const next = !settings.enabled;
    update({ enabled: next });
    if (next) playCue("chat", { pack: settings.pack, volume: settings.volume });
  };

  const preview = (pack: SoundPackChoice) => {
    primeAudio();
    update({ pack });
    playCue("stage", { pack, volume: settings.volume });
  };

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={toggle}
        onContextMenu={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
        aria-pressed={settings.enabled}
        aria-label={settings.enabled ? "Выключить звук" : "Включить звук"}
        title={settings.enabled ? "Звук включён — клик, чтобы выключить" : "Звук выключен — клик, чтобы включить"}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-xl border transition",
          settings.enabled
            ? "border-tea-700/15 bg-cream-50 text-tea-800 hover:border-tea-400"
            : "border-tea-700/10 bg-tea-950/[0.05] text-tea-800/45 hover:text-tea-800",
        )}
      >
        {settings.enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-tea-950 text-[0.5rem] font-black text-cream-50"
        aria-label="Настройки звука"
        title="Настройки звука"
      >
        ⋯
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-[272px] rounded-2xl border border-tea-700/15 bg-cream-50 p-3.5 shadow-[0_24px_60px_-24px_rgba(60,36,10,0.5)]">
          <p className="font-display text-[0.82rem] font-black text-tea-950">Звук банки</p>
          <p className="mt-0.5 text-[0.68rem] font-semibold text-tea-800/55">{soundSummary(settings)}</p>

          <label className="mt-3 flex items-center justify-between gap-2 text-[0.74rem] font-extrabold text-tea-900">
            Включён
            <input
              type="checkbox"
              className="size-4 accent-[#5d9a3a]"
              checked={settings.enabled}
              onChange={(e) => {
                primeAudio();
                update({ enabled: e.target.checked });
              }}
            />
          </label>

          <div className="mt-2.5">
            <div className="flex items-center justify-between text-[0.7rem] font-extrabold text-tea-900/80">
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
              onPointerUp={() => primeAudio()}
              className="mt-1 w-full accent-tea-600"
              aria-label="Громкость звука"
            />
          </div>

          <div className="mt-2.5">
            <span className="text-[0.7rem] font-extrabold text-tea-900/80">Тембр</span>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {([["auto", "По стилю"], ...Object.entries(SOUND_PACKS).map(([id, p]) => [id, p.label])] as Array<
                [SoundPackChoice, string]
              >).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => preview(id)}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-[0.7rem] font-extrabold transition",
                    settings.pack === id
                      ? "border-tea-600 bg-tea-600 text-white"
                      : "border-tea-700/15 bg-white text-tea-800 hover:border-tea-400",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="mt-2.5 flex items-start justify-between gap-2 text-[0.7rem] font-extrabold text-tea-900/80">
            <span>
              Приглушать под голос
              <span className="block text-[0.62rem] font-semibold text-tea-800/50">сигналы уходят вниз, пока гриб говорит</span>
            </span>
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[#5d9a3a]"
              checked={settings.duckVoice}
              onChange={(e) => update({ duckVoice: e.target.checked })}
            />
          </label>

          <Link
            href="/sound"
            onClick={() => setOpen(false)}
            className="mt-3 inline-flex w-full items-center justify-center rounded-lg border border-tea-700/15 bg-white px-3 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400"
          >
            Студия звука
          </Link>
        </div>
      )}
    </div>
  );
}

// Ключ хранилища экспортируем ещё раз — им пользуются тесты и студия звука.
export { SOUND_STORAGE_KEY };
