"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Eye, MonitorPlay } from "lucide-react";
import { CopyButton } from "./controls";
import { desktopBridge } from "@/lib/desktop";

const PRESETS: Array<{ key: string; label: string; hint: string; query: string }> = [
  {
    key: "corner",
    label: "Гриб в углу эфира",
    hint: "Банка с именем и стадией + алерты донатов. Ничего лишнего.",
    query: "jar=1&name=1&badge=1&stats=0&chat=0&alerts=1&pos=br&scale=100",
  },
  {
    key: "stats",
    label: "Гриб + полосы характеристик",
    hint: "Добавляет здоровье, рост, настроение и брожение под банкой.",
    query: "jar=1&name=1&badge=1&stats=1&chat=0&alerts=1&pos=br&scale=100",
  },
  {
    key: "full",
    label: "Полный виджет + чат-тикер",
    hint: "Слева снизу — лента последних донатов и наград, справа — банка.",
    query: "jar=1&name=1&badge=1&stats=1&chat=1&alerts=1&pos=br&scale=110",
  },
  {
    key: "alerts",
    label: "Только алерты донатов",
    hint: "Прозрачный слой: всплывает крупный баннер DonationAlerts и исчезает.",
    query: "jar=0&alerts=1",
  },
];

export default function ObsSources() {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [inDesktop, setInDesktop] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setInDesktop(desktopBridge() !== null);
  }, []);

  const toggleOverlay = async (query: string) => {
    const bridge = desktopBridge();
    if (!bridge) return;
    const visible = await bridge.openOverlayPreview(query);
    setOverlayOpen(Boolean(visible));
  };

  return (
    <div className="flex flex-col gap-3">
      {inDesktop && (
        <div className="rounded-2xl border border-leaf/30 bg-leaf/10 px-4 py-3">
          <p className="text-[0.82rem] font-extrabold text-[#3f6b28]">
            Вы в приложении Гриб.TV — оверлей можно показать поверх всех окон для проверки.
          </p>
          <p className="mt-1 text-[0.74rem] font-semibold text-[#3f6b28]/80">
            Прозрачное окно без рамки и кликов мышью: удобно убедиться, что банка и алерты выглядят правильно, не запуская
            трансляцию. Глобальная горячая клавиша — Ctrl+Shift+O.
          </p>
        </div>
      )}

      {PRESETS.map((p) => {
        const url = `${origin}/overlay?${p.query}`;
        return (
          <div key={p.key} className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-tea-400 to-tea-600 text-cream-50">
                <MonitorPlay size={17} />
              </span>
              <div className="min-w-0">
                <p className="text-[0.86rem] font-extrabold text-tea-950">{p.label}</p>
                <p className="text-[0.72rem] font-semibold text-tea-900/55">{p.hint}</p>
              </div>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-tea-700/20 bg-cream-50 px-2.5 py-1.5 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400 hover:text-tea-700"
              >
                <ExternalLink size={14} /> Предпросмотр
              </a>
              {inDesktop && (
                <button
                  type="button"
                  onClick={() => void toggleOverlay(p.query)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-leaf/30 bg-leaf/10 px-2.5 py-1.5 text-[0.72rem] font-extrabold text-[#3f6b28] transition hover:bg-leaf hover:text-white active:scale-95"
                >
                  <Eye size={14} /> {overlayOpen ? "Переключить поверх окон" : "Поверх окон"}
                </button>
              )}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-tea-950/[0.05] px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[0.7rem] text-tea-800">{url}</code>
              <CopyButton text={url} />
            </div>
          </div>
        );
      })}

      <div className="rounded-2xl border border-dashed border-tea-700/25 bg-cream-50/70 p-4">
        <p className="text-[0.78rem] font-extrabold uppercase tracking-wide text-tea-700">Настройки источника в OBS</p>
        <ul className="mt-2 flex flex-col gap-1.5 text-[0.8rem] font-semibold text-tea-900/70">
          <li>• Источник: <b>Браузер / Browser Source</b>, размер 1920×1080 (или под ваш холст).</li>
          <li>• URL: ссылка из пресета выше. Фон прозрачный — оверлей ложится поверх игры.</li>
          <li>• «Отключать источник, когда он не виден» — выключите, чтобы алерты не терялись.</li>
          <li>• Параметры: <code className="font-mono">jar</code>, <code className="font-mono">stats</code>, <code className="font-mono">chat</code>, <code className="font-mono">alerts</code>, <code className="font-mono">pos=bl|bc|br</code>, <code className="font-mono">scale=40…260</code>.</li>
          <li>• Лента событий автоматически встаёт в противоположный угол от банки, чтобы не перекрывать её.</li>
        </ul>
      </div>
    </div>
  );
}
