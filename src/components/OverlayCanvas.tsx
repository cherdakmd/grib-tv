"use client";

// ===========================================================================
// OverlayCanvas — визуальный холст сцены оверлея.
//
// Внутри — настоящий оверлей в iframe, отрисованный в логическом размере сцены
// (1920×1080 или 1080×1920) и уменьшенный через transform: scale. Сверху лежит
// слой рамок: за рамку блок тащат мышью, за угол — меняют ширину, кнопки на
// рамке поднимают слой и ставят замок.
//
// iframe — тот же самый /overlay, что стоит в OBS, поэтому «что вижу — то и в
// эфире». Правки уходят в него сообщением (window.postMessage), а он отвечает
// настоящими рамками блоков в процентах от сцены.
// ===========================================================================

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Lock, LockOpen, MoveDiagonal2, RotateCcw, Unlock } from "lucide-react";
import { cn } from "@/lib/game";
import {
  BLOCK_META,
  OVERLAY_ASPECTS,
  aspectSize,
  blockEnabled,
  blockPlacement,
  blockTheme,
  cloneConfig,
  withBlockAnchor,
  withBlockLayer,
  withBlockLocked,
  withBlockPosition,
  withBlockWidth,
  type OverlayAspect,
  type OverlayBlockId,
  type OverlayConfig,
} from "@/lib/overlay";

type Rect = { x: number; y: number; w: number; h: number };

type Drag =
  | { mode: "move"; id: OverlayBlockId; startX: number; startY: number; baseX: number; baseY: number; moved: boolean }
  | { mode: "resize"; id: OverlayBlockId; startX: number; baseWidth: number; factor: number; moved: boolean }
  | null;

const BLOCK_ORDER: OverlayBlockId[] = ["jar", "info", "stats", "goal", "alerts", "feed"];

export default function OverlayCanvas({
  config,
  onChange,
  selected,
  onSelect,
  onAspect,
  fill = false,
}: {
  config: OverlayConfig;
  onChange: (updater: (current: OverlayConfig) => OverlayConfig) => void;
  selected: OverlayBlockId | null;
  onSelect: (id: OverlayBlockId) => void;
  onAspect: (aspect: OverlayAspect) => void;
  /** Режим окна: сцена занимает всё доступное место и вписывается по обеим сторонам. */
  fill?: boolean;
}) {
  const size = aspectSize(config.aspect);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const outerRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag>(null);
  const [scale, setScale] = useState(0.6);
  const [rects, setRects] = useState<Record<string, Rect>>({});
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<OverlayBlockId | null>(null);
  // Линии-направляющие: показывают, к чему «прилип» блок при перетаскивании.
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });

  // ---- масштаб: сцена вписана в доступную рамку (по ширине и по высоте) ----
  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const measure = () => {
      const availW = outer.clientWidth || 640;
      const availH = outer.clientHeight || (availW * size.height) / size.width;
      const k = Math.max(0.05, Math.min(availW / size.width, availH / size.height));
      setScale(k);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    return () => observer.disconnect();
  }, [size.width, size.height]);

  // ---- обмен с iframe ----------------------------------------------------
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; rects?: Record<string, Rect> } | null;
      if (!payload) return;
      if (payload.type === "grib-overlay:ready") setReady(true);
      if (payload.type === "grib-overlay:rects" && payload.rects) setRects(payload.rects);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const send = () => frame.contentWindow?.postMessage({ type: "grib-overlay:config", config: cloneConfig(config) }, "*");
    if (ready) send();
    frame.addEventListener("load", send);
    return () => frame.removeEventListener("load", send);
  }, [config, ready]);

  // ---- перетаскивание -----------------------------------------------------
  const startMove = (event: React.PointerEvent, id: OverlayBlockId) => {
    event.preventDefault();
    event.stopPropagation();
    onSelect(id);
    const place = blockPlacement(config, id);
    if (place.locked) return;
    const box = boxRef.current?.getBoundingClientRect();
    const rect = rects[id];
    if (!box) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = {
      mode: "move",
      id,
      startX: event.clientX,
      startY: event.clientY,
      baseX: place.free ? place.x : (rect?.x ?? 0),
      baseY: place.free ? place.y : (rect?.y ?? 0),
      moved: false,
    };
  };

  const startResize = (event: React.PointerEvent, id: OverlayBlockId) => {
    event.preventDefault();
    event.stopPropagation();
    onSelect(id);
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const theme = blockTheme(config, id);
    drag.current = {
      mode: "resize",
      id,
      startX: event.clientX,
      baseWidth: theme.width * theme.scale * (size.width / 1920),
      factor: theme.scale * (size.width / 1920),
      moved: false,
    };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const state = drag.current;
    const box = boxRef.current?.getBoundingClientRect();
    if (!state || !box) return;
    if (state.mode === "move") {
      const dx = ((event.clientX - state.startX) / box.width) * 100;
      const dy = ((event.clientY - state.startY) / box.height) * 100;
      if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 && !state.moved) return;
      state.moved = true;
      let x = state.baseX + dx;
      let y = state.baseY + dy;

      // Направляющие: края и центры сцены + края и центры других блоков.
      // Если блок почти совпал с линией, притягиваем его и рисуем линию.
      const me = rects[state.id];
      const threshold = 1.2; // % от сцены
      const others = visible.filter((other) => other !== state.id && rects[other]).map((other) => rects[other]);
      const verticalTargets = [0, 50, 100, ...others.flatMap((r) => [r.x, r.x + r.w / 2, r.x + r.w])];
      const horizontalTargets = [0, 50, 100, ...others.flatMap((r) => [r.y, r.y + r.h / 2, r.y + r.h])];
      const snapAxis = (value: number, size: number, targets: number[]) => {
        let best: { delta: number; line: number } | null = null;
        for (const line of targets) {
          for (const edge of [value, value + size / 2, value + size]) {
            const delta = line - edge;
            if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
              best = { delta, line };
            }
          }
        }
        return best;
      };
      const vertical = me ? snapAxis(x, me.w, verticalTargets) : null;
      if (vertical) x += vertical.delta;
      const horizontal = me ? snapAxis(y, me.h, horizontalTargets) : null;
      if (horizontal) y += horizontal.delta;
      setGuides({ v: vertical ? [vertical.line] : [], h: horizontal ? [horizontal.line] : [] });

      // При привязке к линии сетку отключаем — иначе она сдвинула бы блок обратно.
      const snapped = Boolean(vertical || horizontal);
      onChange((current) => withBlockPosition(snapped ? { ...current, snap: 0 } : current, state.id, x, y));
    } else {
      const scenePx = ((event.clientX - state.startX) / box.width) * size.width;
      state.moved = true;
      const nextWidth = (state.baseWidth + scenePx) / (state.factor || 1);
      onChange((current) => withBlockWidth(current, state.id, nextWidth));
    }
  };

  const endDrag = () => {
    drag.current = null;
    setGuides({ v: [], h: [] });
  };

  const nudge = (event: React.KeyboardEvent, id: OverlayBlockId) => {
    const step = config.snap > 0 ? config.snap : 0.5;
    const place = blockPlacement(config, id);
    if (place.locked) return;
    const keys: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = keys[event.key];
    if (!delta) return;
    event.preventDefault();
    const baseX = place.free ? place.x : (rects[id]?.x ?? 0);
    const baseY = place.free ? place.y : (rects[id]?.y ?? 0);
    onChange((current) => withBlockPosition(current, id, baseX + delta[0], baseY + delta[1]));
  };

  const restart = () => {
    const frame = frameRef.current;
    if (!frame) return;
    setReady(false);
    setRects({});
    frame.src = "/overlay";
  };

  // Шесть блоков — считаем без мемоизации: React Compiler сам решает, что кэшировать.
  const visible = BLOCK_ORDER.filter((id) => blockEnabled(config, id));
  const ratio = `${size.width} / ${size.height}`;

  return (
    <div className={cn("flex flex-col gap-2", fill && "min-h-0 flex-1")}>
      {/* ---- формат сцены ---- */}
      <div className="flex flex-wrap items-center gap-1.5">
        {OVERLAY_ASPECTS.map((aspect) => (
          <button
            key={aspect.id}
            type="button"
            onClick={() => onAspect(aspect.id)}
            aria-pressed={config.aspect === aspect.id}
            className={cn(
              "rounded-full px-2.5 py-1.5 text-[0.7rem] font-extrabold transition",
              config.aspect === aspect.id
                ? "bg-tea-700 text-cream-50"
                : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
            )}
          >
            <span aria-hidden className="mr-1">{aspect.id === "16:9" ? "🖥️" : "📱"}</span>
            {aspect.label}
          </button>
        ))}
        <span className="ml-auto text-[0.66rem] font-semibold text-tea-900/45">
          {size.width}×{size.height} · сетка {config.snap > 0 ? `${config.snap}%` : "выкл."}
        </span>
        <button
          type="button"
          onClick={restart}
          className="inline-flex items-center gap-1 rounded-lg border border-tea-700/20 bg-white px-2 py-1 text-[0.66rem] font-extrabold text-tea-800 transition hover:border-tea-400"
          title="Перезапустить предпросмотр"
        >
          <RotateCcw size={11} /> Перезапуск
        </button>
      </div>

      {/* ---- сцена ---- */}
      <div
        ref={outerRef}
        className={cn(
          "relative w-full overflow-hidden rounded-xl bg-[radial-gradient(circle_at_30%_20%,#3a2410,#140a04)] ring-1 ring-black/30",
          fill ? "flex min-h-0 flex-1 items-center justify-center" : "grid place-items-center",
        )}
        style={fill ? undefined : { aspectRatio: ratio }}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={boxRef}
          className="relative overflow-hidden"
          style={{ width: Math.round(size.width * scale), height: Math.round(size.height * scale) }}
        >
        {!ready && (
          <div className="absolute inset-0 z-10 grid place-items-center text-[0.7rem] font-bold text-cream-50/60">
            Загружаю сцену…
          </div>
        )}
        <iframe
          ref={frameRef}
          src="/overlay"
          title="Сцена оверлея"
          tabIndex={-1}
          className="absolute left-0 top-0 border-0"
          style={{ width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: "top left" }}
        />

        {/* направляющие */}
        {guides.v.map((line) => (
          <span
            key={`v-${line}`}
            aria-hidden
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-[#a9e06b] shadow-[0_0_6px_#a9e06b]"
            style={{ left: `${line}%` }}
          />
        ))}
        {guides.h.map((line) => (
          <span
            key={`h-${line}`}
            aria-hidden
            className="pointer-events-none absolute left-0 right-0 z-30 h-px bg-[#a9e06b] shadow-[0_0_6px_#a9e06b]"
            style={{ top: `${line}%` }}
          />
        ))}

        {/* рамки блоков */}
        <div className="absolute inset-0">
          {visible.map((id) => {
            const rect = rects[id];
            if (!rect) return null;
            const place = blockPlacement(config, id);
            const active = selected === id || hover === id;
            return (
              <div
                key={id}
                role="group"
                aria-label={`Блок «${BLOCK_META[id].label}»`}
                tabIndex={0}
                onPointerDown={(event) => startMove(event, id)}
                onPointerEnter={() => setHover(id)}
                onPointerLeave={() => setHover(null)}
                onKeyDown={(event) => nudge(event, id)}
                className={cn(
                  "group absolute cursor-grab touch-none outline-none transition-shadow",
                  place.locked ? "cursor-default" : "active:cursor-grabbing",
                  selected === id
                    ? "rounded-lg ring-2 ring-[#a9e06b] ring-offset-0"
                    : "rounded-lg ring-1 ring-white/25 hover:ring-2 hover:ring-[#a9e06b]/70",
                )}
                style={{ left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%` }}
              >
                <span
                  className={cn(
                    "pointer-events-none absolute -top-5 left-0 z-20 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[0.58rem] font-black uppercase tracking-wide",
                    selected === id ? "bg-[#a9e06b] text-[#1d2a10]" : "bg-black/55 text-cream-50/80",
                  )}
                >
                  {place.locked && <Lock size={8} className="mr-1 inline align-middle" />}
                  {BLOCK_META[id].label}
                </span>

                {active && (
                  <div
                    className="absolute -top-5 right-0 z-20 flex items-center gap-0.5 rounded-full bg-black/60 p-0.5"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onChange((current) => withBlockLayer(current, id, 1))}
                      className="rounded-full p-1 text-cream-50/85 transition hover:bg-white/15"
                      title="Слой выше"
                      aria-label="Поднять слой"
                    >
                      <ArrowUp size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange((current) => withBlockLayer(current, id, -1))}
                      className="rounded-full p-1 text-cream-50/85 transition hover:bg-white/15"
                      title="Слой ниже"
                      aria-label="Опустить слой"
                    >
                      <ArrowDown size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange((current) => withBlockLocked(current, id, !place.locked))}
                      className="rounded-full p-1 text-cream-50/85 transition hover:bg-white/15"
                      title={place.locked ? "Снять замок" : "Закрепить блок"}
                      aria-label={place.locked ? "Снять замок" : "Закрепить блок"}
                    >
                      {place.locked ? <LockOpen size={10} /> : <Lock size={10} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange((current) => withBlockAnchor(current, id, config.blocks[id].pos))}
                      className="rounded-full p-1 text-cream-50/85 transition hover:bg-white/15"
                      title="Вернуть в угол"
                      aria-label="Вернуть в угол"
                    >
                      <Unlock size={10} />
                    </button>
                  </div>
                )}

                {!place.locked && (
                  <span
                    onPointerDown={(event) => startResize(event, id)}
                    className="absolute -bottom-1 -right-1 z-20 hidden h-3 w-3 cursor-nwse-resize place-items-center rounded-sm bg-[#a9e06b] text-[#1d2a10] shadow group-hover:grid"
                    title="Ширина блока"
                    aria-hidden
                  >
                    <MoveDiagonal2 size={8} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        </div>
      </div>

      <p className={cn("shrink-0 text-[0.68rem] font-semibold leading-relaxed", fill ? "text-cream-50/45" : "text-tea-900/50")}>
        Тащите блок мышью — он прилипает к краям и центрам сцены и других блоков (зелёная линия показывает,
        к чему выровнялся). Уголок меняет ширину, стрелки двигают на шаг сетки, Ctrl+Z — отмена,
        Delete — скрыть блок, L — замок.
      </p>
    </div>
  );
}
