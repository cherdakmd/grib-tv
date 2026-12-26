import {
  ACCESSORIES,
  JAR_SHAPES,
  PIXEL_PALETTES,
  MUTATION_PALETTE,
  SCOBY_TONES,
  TEA_TYPES,
  clamp,
  normalizeLook,
  stageMeta,
} from "@/lib/game";
import { mix, rndSeq, round, seedOf } from "./shapes";
import type { TankProps } from "./types";

// ===========================================================================
// PixelTank — 8-битная банка: всё рисуется по сетке 4×4, с жёсткими краями,
// дизерингом вместо градиентов и пошаговыми анимациями (steps), как на старом
// добром тамагочи. Стиль растровый, поэтому никаких фильтров и размытий.
// ===========================================================================

const CELL = 4;

function q(v: number): number {
  return Math.round(v / CELL) * CELL;
}

type Run = { y: number; x: number; w: number };

/** Блочный контур: углы срезаны ступеньками по 2 клетки. */
function pixelRect(x: number, y: number, w: number, h: number, cut = 2): string {
  const c = cut * CELL;
  const X = q(x);
  const Y = q(y);
  const W = q(w);
  const H = q(h);
  return [
    `M${X + c} ${Y}`,
    `H${X + W - c}`,
    `v${CELL}`,
    `h${CELL}`,
    `v${CELL}`,
    `h${CELL}`,
    `V${Y + H - c}`,
    `h${-CELL}`,
    `v${CELL}`,
    `h${-CELL}`,
    `v${CELL}`,
    `H${X + c}`,
    `v${-CELL}`,
    `h${-CELL}`,
    `v${-CELL}`,
    `h${-CELL}`,
    `V${Y + c}`,
    `h${CELL}`,
    `v${-CELL}`,
    `h${CELL}`,
    `Z`,
  ].join(" ");
}

/** Маска «капли» желе: эллипс с неровным краем, всё по клеткам. */
function blobMask(seed: number, gw: number, gh: number): boolean[][] {
  const rnd = rndSeq(seed);
  const rows: boolean[][] = [];
  for (let r = 0; r < gh; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < gw; c += 1) {
      const nx = (c + 0.5 - gw / 2) / (gw / 2);
      const ny = (r + 0.5 - gh / 2) / (gh / 2);
      const d = nx * nx + ny * ny;
      row.push(d <= 0.82 + rnd() * 0.3);
    }
    rows.push(row);
  }
  return rows;
}

function maskRuns(mask: boolean[][], offsetY: number, offsetX: number): Run[] {
  const runs: Run[] = [];
  mask.forEach((row, r) => {
    let start = -1;
    for (let c = 0; c <= row.length; c += 1) {
      const on = c < row.length && row[c];
      if (on && start === -1) start = c;
      if (!on && start !== -1) {
        runs.push({ y: offsetY + r * CELL, x: offsetX + start * CELL, w: (c - start) * CELL });
        start = -1;
      }
    }
  });
  return runs;
}

export default function PixelTank({
  name,
  teaType,
  liquidColor,
  growth,
  happiness,
  stage,
  mutation,
  look,
  className,
  volumeMl = 1400,
  cleanliness = 80,
  sleeping = false,
  hatchProgress = 1,
  ageDays = 0,
  ailments = [],
}: TankProps) {
  const l = normalizeLook(look);
  const shape = JAR_SHAPES[l.jarShape] ?? JAR_SHAPES.classic;
  // Палитра 8-битной сцены: своя у каждой «консоли».
  const pal = PIXEL_PALETTES[l.pixelPalette] ?? PIXEL_PALETTES.modern;
  const baseTone = SCOBY_TONES[l.scobyTone] ?? SCOBY_TONES.cream;
  const palShift = l.pixelPalette === "modern" ? 0 : 0.45;
  const tone = palShift
    ? {
        ...baseTone,
        light: mix(baseTone.light, pal.paper, palShift),
        mid: mix(baseTone.mid, pal.accent, palShift),
        dark: mix(baseTone.dark, pal.ink, palShift),
        edge: mix(baseTone.edge, pal.ink, palShift),
      }
    : baseTone;

  const growthPct = clamp(growth, 0, 100);
  const happy = happiness >= 66;
  const sad = happiness < 38;
  const elder = stage === "elder" || ageDays >= 14;
  const mythic = stage === "mythic" || growth >= 90;
  const baby = (stage === "baby" || stage === "hatchling") && growth < 20;
  const spore = stage === "spore" && hatchProgress < 1;
  const filth = clamp(1 - clamp(cleanliness, 0, 100) / 60, 0, 1);
  const moldy = ailments.includes("mold");
  const sour = ailments.includes("sour");
  const dryJar = ailments.includes("dry");
  const teaLabel = TEA_TYPES[teaType]?.label ?? "Домашний чай";
  const safeName = name.length > 12 ? `${name.slice(0, 11)}…` : name;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);
  const accessory = l.accessory === "none" && elder && l.eyeStyle === "dot" ? "glasses" : l.accessory;

  const cx = q(shape.x + shape.w / 2);
  const bottom = q(shape.y + shape.h);
  const top = q(shape.y);
  const x0 = q(shape.x);
  const w0 = q(shape.w);
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = q(shape.y + shape.h * (0.16 + 0.56 * (1 - fill)));

  const grown = growthPct / 100;
  // Рост виден по размеру и толщине: у новорождённого плёнка тонкая и мелкая.
  const prx = q((w0 / 2 - 14) * (0.4 + grown * 0.6));
  const pry = q(prx * (0.3 + grown * 0.11));
  // Слои — по возрасту: примерно клетка за двое суток.
  const layers = Math.max(1, Math.min(6, 1 + Math.floor(Number(ageDays) / 2)));
  const pellY = q(teaY - pry * 0.2);

  const gw = Math.max(5, Math.round((prx * 2) / CELL));
  const gh = Math.max(3, Math.round((pry * 2) / CELL));
  const mask = blobMask(seedOf(`pixel-${l.jarShape}-${l.scobyTone}-${Math.round(growthPct)}`), gw, gh);

  const uid = `px-${l.jarShape}-${l.scobyTone}-${l.eyeStyle}-${l.pattern}-${l.accessory}-${mutation}-${Math.round(growthPct)}`;
  const seed = seedOf(uid);

  // В ретро-палитрах чай берём из палитры: иначе коричневый чай «выпадает» из 4 оттенков.
  const teaBase = l.pixelPalette === "modern" ? liquidColor : pal.tea;
  const teaLight = mix(teaBase, pal.paper, 0.42);
  const teaDark = mix(teaBase, pal.ink, 0.45);
  const ink = pal.ink;
  const glassLight = mix(pal.glass, "#ffffff", 0.45);
  const glassMid = pal.glass;
  const glassDark = mix(pal.glass, pal.ink, 0.35);

  const labelW = q(Math.min(150, w0 - 26));
  const labelH = l.tagline ? 64 : 48;
  const labelX = q(cx - labelW / 2);
  const labelY = q(bottom - 22 - labelH);

  const clothW = q(
    w0 * (l.jarShape === "flask" ? 0.7 : l.jarShape === "round" ? 0.68 : l.jarShape === "pot" ? 0.88 : 1),
  );
  const clothX = q(cx - clothW / 2);

  const eyeW = Math.max(8, q(prx * 0.17));
  const eyeH = Math.max(8, q(pry * 0.5));
  const eyeDX = q(prx * 0.32);
  const eyedY = q(-pry * 0.06);
  const mouthW = Math.max(8, q(prx * 0.22));
  const mouthY = q(pry * 0.4);

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      shapeRendering="crispEdges"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, пиксельная сцена, ${
        JAR_SHAPES[l.jarShape]?.label ?? "банка"
      }, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <pattern id={`${uid}-dither`} width={CELL * 2} height={CELL * 2} patternUnits="userSpaceOnUse">
          <rect width={CELL * 2} height={CELL * 2} fill={teaBase} opacity="0" />
          <rect width={CELL} height={CELL} fill={teaDark} opacity="0.28" />
          <rect x={CELL} y={CELL} width={CELL} height={CELL} fill={teaDark} opacity="0.28" />
        </pattern>
        <pattern id={`${uid}-fizz`} width={CELL * 2} height={CELL * 2} patternUnits="userSpaceOnUse">
          <rect width={CELL * 2} height={CELL * 2} fill={teaLight} opacity="0" />
          <rect width={CELL} height={CELL} fill={teaLight} opacity="0.35" />
        </pattern>
        <clipPath id={`${uid}-clip`}>
          {shape.path ? <path d={shape.path} /> : <path d={pixelRect(shape.x, shape.y, shape.w, shape.h, 2)} />}
        </clipPath>
      </defs>

      {/* тень на столе: плоская, в два слоя */}
      <rect x={q(cx - w0 / 2 + 8)} y={bottom + 4} width={q(w0 - 16)} height={CELL * 2} fill="#2a1406" opacity="0.28" />
      <rect x={q(cx - w0 / 2 + 24)} y={bottom + 12} width={q(w0 - 48)} height={CELL} fill="#2a1406" opacity="0.16" />

      {/* стекло: задняя стенка */}
      <path d={pixelRect(shape.x, shape.y, shape.w, shape.h, 2)} fill={glassMid} />

      <g clipPath={`url(#${uid}-clip)`}>
        {/* чай: плотный тон, дизеринг только в глубине */}
        <rect x={x0} y={teaY} width={w0} height={bottom - teaY} fill={teaBase} />
        <rect
          x={x0}
          y={q(teaY + (bottom - teaY) * 0.45)}
          width={w0}
          height={q((bottom - teaY) * 0.55)}
          fill={`url(#${uid}-dither)`}
          opacity="0.55"
        />
        <rect x={x0} y={q(bottom - CELL * 3)} width={w0} height={CELL * 3} fill={teaDark} opacity="0.35" />
        <rect x={x0} y={teaY} width={w0} height={CELL * 2} fill={teaLight} />
        <rect x={x0} y={teaY} width={w0} height={CELL} fill={mix(teaLight, "#ffffff", 0.4)} />

        {/* блики на стекле */}
        <rect
          x={q(shape.x + 12)}
          y={q(shape.y + 16)}
          width={CELL * 2}
          height={q(shape.h * 0.72)}
          fill="#ffffff"
          opacity="0.5"
        />
        <rect
          x={q(shape.x + shape.w - 20)}
          y={q(shape.y + 24)}
          width={CELL}
          height={q(shape.h * 0.5)}
          fill="#ffffff"
          opacity="0.35"
        />

        {/* пузырьки — по клетке, прыгают ступеньками */}
        {Array.from({ length: 7 }).map((_, i) => {
          const rnd = rndSeq(seed + i * 7);
          const bx = q(x0 + CELL * 3 + rnd() * (w0 - CELL * 8));
          const size = i % 3 === 0 ? CELL * 2 : CELL;
          return (
            <g key={`bub-${i}`} transform={`translate(${bx} ${teaY + 4})`}>
              <g className="pixel-bubble" style={{ animationDelay: `${-i * 0.7}s` }}>
                <rect
                  x="0"
                  y={q(bottom - teaY - 8)}
                  width={size}
                  height={size}
                  fill={mix(teaLight, "#ffffff", 0.5)}
                  opacity="0.8"
                />
              </g>
            </g>
          );
        })}

        {/* спора */}
        {spore && (
          <g transform={`translate(${cx} ${q(teaY + 48)})`}>
            <g className="pixel-bob">
              {[
                { y: -16, x: -8, w: 16 },
                { y: -12, x: -12, w: 24 },
                { y: -8, x: -16, w: 32 },
                { y: -4, x: -20, w: 40 },
                { y: 0, x: -20, w: 40 },
                { y: 4, x: -20, w: 40 },
                { y: 8, x: -16, w: 32 },
                { y: 12, x: -12, w: 24 },
                { y: 16, x: -8, w: 16 },
              ].map((r, i) => (
                <rect key={`egg-${i}`} x={r.x} y={r.y} width={r.w} height={CELL} fill={i < 4 ? tone.light : tone.mid} />
              ))}
              <rect x={-12} y={-8} width={CELL * 2} height={CELL} fill="#ffffff" opacity="0.7" />
              <rect x={9} y={8} width={CELL} height={CELL * 2} fill={tone.dark} opacity="0.35" />
              <rect x={-6} y={-2} width={CELL} height={CELL * 3} fill={tone.edge} opacity={0.3 + hatchProgress * 0.5} />
              <rect x={6} y={2} width={CELL * 2} height={CELL} fill={tone.edge} opacity={0.3 + hatchProgress * 0.5} />
              {hatchProgress > 0.55 && (
                <g fill={ink}>
                  <rect x={-9} y={2} width={CELL} height={CELL} />
                  <rect x={5} y={2} width={CELL} height={CELL} />
                </g>
              )}
            </g>
            <g transform="translate(0 -56)">
              <rect x={-26} y={-10} width={52} height={18} fill="#fff6e2" stroke={ink} strokeWidth="2" />
              <text
                x="0"
                y="3"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill={ink}
                style={{ fontFamily: "ui-monospace, monospace" }}
              >
                {Math.round(hatchProgress * 100)}%
              </text>
            </g>
          </g>
        )}

        {/* желе SCOBY */}
        {!spore && (
          <g transform={`translate(${round(cx)} ${round(pellY)})`}>
            <g className="pixel-bob">
              {/* тело — блочная маска, сдвинутая в центр */}
              <g transform={`translate(${-q((gw * CELL) / 2)} ${-q((gh * CELL) / 2)})`}>
                {/* толщина: та же маска на клетку ниже */}
                {maskRuns(mask, CELL, 0).map((r, i) => (
                  <rect key={`th-${i}`} x={r.x} y={r.y} width={r.w} height={CELL} fill={tone.dark} />
                ))}
                {maskRuns(mask, 0, 0).map((r, i) => (
                  <rect
                    key={`sk-${i}`}
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={CELL}
                    fill={r.y < gh * CELL * 0.45 ? tone.light : tone.mid}
                  />
                ))}
                {/* слои плёнки: по одному за ~2 суток */}
                {Array.from({ length: layers }).map((_, i) => {
                  const ry = q((gh * CELL * (i + 1)) / (layers + 1));
                  const half = Math.round((gw * (0.55 - i * 0.03)) / 2);
                  return (
                    <rect
                      key={`layer-${i}`}
                      x={q(gw * CELL * 0.5 - half * CELL)}
                      y={ry}
                      width={half * 2 * CELL}
                      height={CELL / 2}
                      fill={tone.edge}
                      opacity={0.18 + i * 0.03}
                    />
                  );
                })}

                {/* светлая кромка сверху-слева */}
                {maskRuns(mask, 0, 0)
                  .filter((r) => r.y === 0)
                  .map((r, i) => (
                    <rect key={`hi-${i}`} x={r.x} y={r.y} width={r.w} height={CELL / 2} fill="#ffffff" opacity="0.38" />
                  ))}
              </g>

              {/* узор */}
              {l.pattern === "spots" &&
                Array.from({ length: 6 }).map((_, i) => {
                  const rnd = rndSeq(seed + i * 3);
                  return (
                    <rect
                      key={`sp-${i}`}
                      x={q(rnd() * (gw - 3) * CELL - (gw * CELL) / 2)}
                      y={q(rnd() * (gh - 2) * CELL - (gh * CELL) / 2)}
                      width={CELL}
                      height={CELL}
                      fill={tone.dark}
                      opacity="0.55"
                    />
                  );
                })}
              {l.pattern === "stripes" &&
                [0.3, 0.55, 0.8].map((k) => (
                  <rect
                    key={`st-${k}`}
                    x={q(-gw * CELL * 0.4)}
                    y={q(gh * CELL * k - (gh * CELL) / 2)}
                    width={q(gw * CELL * 0.8)}
                    height={CELL}
                    fill={tone.edge}
                    opacity="0.3"
                  />
                ))}
              {l.pattern === "rings" &&
                [0.35, 0.65].map((k) => (
                  <rect
                    key={`rg-${k}`}
                    x={q((-gw * CELL * k) / 2)}
                    y={q((-gh * CELL * k) / 2)}
                    width={q(gw * CELL * k)}
                    height={CELL}
                    fill="none"
                    stroke={tone.edge}
                    strokeWidth="2"
                    opacity="0.35"
                  />
                ))}
              {l.pattern === "stars" &&
                [
                  [0.2, 0.25],
                  [0.7, 0.2],
                  [0.5, 0.6],
                  [0.25, 0.65],
                ].map(([kx, ky], i) => (
                  <g key={`sr-${i}`}>
                    <rect
                      x={q(kx * gw * CELL - (gw * CELL) / 2)}
                      y={q(ky * gh * CELL - (gh * CELL) / 2)}
                      width={CELL}
                      height={CELL}
                      fill={accent}
                    />
                    <rect
                      x={q(kx * gw * CELL - (gw * CELL) / 2 - CELL)}
                      y={q(ky * gh * CELL - (gh * CELL) / 2)}
                      width={CELL}
                      height={CELL}
                      fill={accent}
                      opacity="0.7"
                    />
                    <rect
                      x={q(kx * gw * CELL - (gw * CELL) / 2 + CELL)}
                      y={q(ky * gh * CELL - (gh * CELL) / 2)}
                      width={CELL}
                      height={CELL}
                      fill={accent}
                      opacity="0.7"
                    />
                  </g>
                ))}

              {/* мутации */}
              {mutation > 0 &&
                Array.from({ length: 4 }).map((_, i) => {
                  const rnd = rndSeq(seed + 100 + i);
                  return (
                    <rect
                      key={`mu-${i}`}
                      x={q(rnd() * (gw - 2) * CELL - (gw * CELL) / 2)}
                      y={q(rnd() * (gh - 2) * CELL - (gh * CELL) / 2)}
                      width={CELL}
                      height={CELL}
                      fill={MUTATION_PALETTE[(mutation + i) % MUTATION_PALETTE.length]}
                    />
                  );
                })}

              {/* плесень: пиксельные пятна расползаются ступеньками */}
              {moldy &&
                [
                  [0.15, 0.2],
                  [0.75, 0.35],
                  [0.4, 0.7],
                ].map(([kx, ky], i) => (
                  <g key={`mold-${i}`} className={i === 0 ? "pixel-mold" : undefined}>
                    <rect
                      x={q(kx * gw * CELL - (gw * CELL) / 2)}
                      y={q(ky * gh * CELL - (gh * CELL) / 2)}
                      width={CELL * 2}
                      height={CELL * 2}
                      fill="#8fae5a"
                    />
                    <rect
                      x={q(kx * gw * CELL - (gw * CELL) / 2 + CELL)}
                      y={q(ky * gh * CELL - (gh * CELL) / 2 - CELL)}
                      width={CELL}
                      height={CELL}
                      fill="#b7ce7a"
                    />
                  </g>
                ))}

              {/* лицо: глаза */}
              {[-1, 1].map((side) => {
                const ex = q(side * eyeDX - eyeW / 2);
                const ey = q(eyedY - eyeH / 2);
                if (sleeping || sad || l.eyeStyle === "sleepy") {
                  return <rect key={`eye-${side}`} x={ex} y={q(ey + eyeH / 2)} width={eyeW} height={CELL} fill={ink} />;
                }
                if (l.eyeStyle === "heart") {
                  return (
                    <g key={`eye-${side}`}>
                      <rect x={ex} y={ey} width={CELL} height={CELL} fill="#d94866" />
                      <rect x={q(ex + eyeW - CELL)} y={ey} width={CELL} height={CELL} fill="#d94866" />
                      <rect x={ex} y={q(ey + CELL)} width={eyeW} height={CELL} fill="#d94866" />
                      <rect x={q(ex + CELL)} y={q(ey + CELL * 2)} width={CELL} height={CELL} fill="#d94866" />
                    </g>
                  );
                }
                if (l.eyeStyle === "star") {
                  return (
                    <g key={`eye-${side}`} fill={`url(#${uid}-dither)`}>
                      <rect x={q(ex + CELL)} y={ey} width={CELL} height={CELL * 3} fill="#e8b83f" />
                      <rect x={ex} y={q(ey + CELL)} width={eyeW} height={CELL} fill="#e8b83f" />
                      <rect x={q(ex + CELL)} y={q(ey + CELL)} width={CELL} height={CELL} fill="#fff3c4" />
                    </g>
                  );
                }
                const extra = l.eyeStyle === "sparkle" ? CELL : 0;
                return (
                  <g key={`eye-${side}`}>
                    <g className="pixel-blink" style={{ animationDelay: side > 0 ? "0.12s" : "0s" }}>
                      <rect x={ex} y={ey} width={eyeW} height={eyeH + extra} fill={ink} />
                      <rect x={ex} y={ey} width={CELL} height={CELL} fill="#ffffff" />
                      <rect
                        x={q(ex + eyeW - CELL)}
                        y={q(ey + eyeH + extra - CELL)}
                        width={CELL}
                        height={CELL}
                        fill="#ffffff"
                        opacity="0.5"
                      />
                    </g>
                  </g>
                );
              })}

              {/* румянец */}
              {!sad && !sleeping && (
                <g fill="#ef8f8f" opacity="0.55">
                  <rect x={q(-eyeDX - eyeW)} y={q(eyeH * 0.7)} width={CELL} height={CELL} />
                  <rect x={q(eyeDX + eyeW * 0.6)} y={q(eyeH * 0.7)} width={CELL} height={CELL} />
                </g>
              )}

              {/* рот */}
              {happy && !sleeping ? (
                <g fill="#7c3b2c">
                  <rect x={q(-mouthW / 2)} y={mouthY} width={mouthW} height={CELL} />
                  <rect
                    x={q(-mouthW / 2 + CELL)}
                    y={q(mouthY + CELL)}
                    width={q(mouthW - CELL * 2)}
                    height={CELL}
                    fill="#e0838f"
                  />
                </g>
              ) : sleeping ? null : sad ? (
                <g fill={ink}>
                  <rect x={q(-mouthW / 2)} y={q(mouthY + CELL)} width={CELL} height={CELL} />
                  <rect x={q(mouthW / 2 - CELL)} y={q(mouthY + CELL)} width={CELL} height={CELL} />
                  <rect x={q(-mouthW / 2 + CELL)} y={q(mouthY + CELL * 2)} width={q(mouthW - CELL * 2)} height={CELL} />
                </g>
              ) : (
                <g fill={ink}>
                  <rect x={q(-mouthW / 2)} y={mouthY} width={CELL} height={CELL} />
                  <rect x={q(mouthW / 2 - CELL)} y={mouthY} width={CELL} height={CELL} />
                  <rect x={q(-mouthW / 2 + CELL)} y={q(mouthY + CELL)} width={q(mouthW - CELL * 2)} height={CELL} />
                </g>
              )}

              {/* аксессуары */}
              {accessory === "glasses" && (
                <g fill="none" stroke="#6b4a22" strokeWidth="2">
                  {[-1, 1].map((side) => (
                    <rect
                      key={`gl-${side}`}
                      x={q(side * eyeDX - eyeW * 0.9)}
                      y={q(eyedY - eyeH * 0.75)}
                      width={q(eyeW * 1.8)}
                      height={q(eyeH * 1.5)}
                    />
                  ))}
                  <rect
                    x={q(-eyeDX + eyeW * 0.9)}
                    y={q(eyedY - CELL)}
                    width={q(eyeDX * 2 - eyeW * 1.8)}
                    height={CELL}
                  />
                </g>
              )}
              {accessory === "bow" && (
                <g transform={`translate(${q(-gw * CELL * 0.3)} ${q(-gh * CELL * 0.5)})`}>
                  <rect x="-12" y="0" width="10" height="8" fill="#ff7fa8" />
                  <rect x="2" y="0" width="10" height="8" fill="#ff7fa8" />
                  <rect x="-4" y="2" width="8" height="6" fill="#e85c88" />
                </g>
              )}
              {accessory === "hat" && (
                <g transform={`translate(0 ${q(-gh * CELL * 0.55)})`}>
                  <rect x="-20" y="-14" width="40" height="6" fill="#3a2a4a" />
                  <rect x="-14" y="-30" width="28" height="18" fill="#3a2a4a" />
                  <rect x="-14" y="-20" width="28" height="4" fill="#d94866" />
                </g>
              )}
              {accessory === "flower" && (
                <g transform={`translate(${q(gw * CELL * 0.32)} ${q(-gh * CELL * 0.45)})`}>
                  <rect x="-8" y="-8" width="6" height="6" fill="#fffdf6" />
                  <rect x="2" y="-8" width="6" height="6" fill="#fffdf6" />
                  <rect x="-8" y="2" width="6" height="6" fill="#fffdf6" />
                  <rect x="2" y="2" width="6" height="6" fill="#fffdf6" />
                  <rect x="-3" y="-3" width="6" height="6" fill="#ffd166" />
                </g>
              )}
              {accessory === "cap" && (
                <g transform={`translate(0 ${q(-gh * CELL * 0.55)})`}>
                  <rect x="-18" y="-12" width="36" height="10" fill="#4e7fe0" />
                  <rect x="-24" y="-4" width="48" height="5" fill="#3d6acc" />
                  <rect x="4" y="-10" width="10" height="4" fill="#6b97ec" />
                </g>
              )}

              {/* корона мифического */}
              {mythic && accessory !== "hat" && (
                <g transform={`translate(0 ${q(-gh * CELL * 0.5)})`} fill="#e8b83f">
                  <rect x="-16" y="-10" width="32" height="8" />
                  <rect x="-16" y="-16" width="6" height="7" />
                  <rect x="-3" y="-20" width="6" height="11" />
                  <rect x="10" y="-16" width="6" height="7" />
                </g>
              )}

              {/* росток */}
              {baby && (
                <g transform={`translate(0 ${q(-gh * CELL * 0.55)})`} fill="#7cb342">
                  <rect x="-2" y="-12" width="4" height="12" />
                  <rect x="-10" y="-18" width="10" height="6" fill="#9bd15f" />
                  <rect x="2" y="-16" width="8" height="6" />
                </g>
              )}
            </g>
          </g>
        )}

        {/* пена по кромке желе — отдельные белые клетки */}
        {!spore &&
          [0.12, 0.28, 0.45, 0.62, 0.8].map((k, i) => (
            <rect
              key={`foam-${i}`}
              x={q(cx - prx + prx * 2 * k)}
              y={q(pellY + pry - CELL)}
              width={CELL}
              height={CELL}
              fill="#fff6e0"
              opacity="0.7"
            />
          ))}

        {/* этикетка */}
        <g>
          <rect x={labelX + 2} y={labelY + 3} width={labelW} height={labelH} fill="#2a1406" opacity="0.35" />
          <rect x={labelX} y={labelY} width={labelW} height={labelH} fill="#f4e6ca" stroke={ink} strokeWidth="2" />
          <rect
            x={labelX + 4}
            y={labelY + 4}
            width={q(labelW - 8)}
            height={q(labelH - 8)}
            fill="none"
            stroke="#c9b088"
            strokeWidth="2"
          />
          <text
            x={cx}
            y={labelY + 20}
            textAnchor="middle"
            fontSize="11"
            fontWeight="800"
            fill={ink}
            style={{ fontFamily: "ui-monospace, monospace" }}
          >
            {safeName}
          </text>
          <text
            x={cx}
            y={labelY + 34}
            textAnchor="middle"
            fontSize="7"
            fontWeight="700"
            fill="#975316"
            style={{ fontFamily: "ui-monospace, monospace" }}
          >
            {teaLabel.toUpperCase()}
          </text>
          <text
            x={cx}
            y={labelY + 46}
            textAnchor="middle"
            fontSize="6"
            fontWeight="700"
            fill="#ad8a5c"
            style={{ fontFamily: "ui-monospace, monospace" }}
          >
            {stageInfo.label.toUpperCase()}
          </text>
          {l.tagline && (
            <text
              x={cx}
              y={labelY + 58}
              textAnchor="middle"
              fontSize="6"
              fontWeight="700"
              fill="#8a6438"
              style={{ fontFamily: "ui-monospace, monospace" }}
            >
              {l.tagline.length > 26 ? `${l.tagline.slice(0, 25)}…` : l.tagline}
            </text>
          )}
        </g>

        {/* грязь: пиксельные пятна на стекле */}
        {filth > 0.2 && (
          <g opacity={0.2 + filth * 0.4}>
            {[0.2, 0.45, 0.7].map((k, i) => (
              <rect
                key={`dirt-${i}`}
                x={q(shape.x + w0 * k)}
                y={q(shape.y + 40 + i * 26)}
                width={CELL * 2}
                height={CELL}
                fill="#6b5230"
              />
            ))}
          </g>
        )}

        {/* пересыхание: ступенчатые трещины */}
        {dryJar && (
          <g className="dry-crack" fill="#ffffff" opacity="0.5">
            {/* просевшая кромка: ступенчатая пунктирная линия */}
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <rect
                key={`dryline-${i}`}
                x={q(shape.x + 6 + i * CELL * 3)}
                y={q(teaY + (bottom - teaY) * 0.42 + (i % 2 ? CELL : 0))}
                width={CELL * 2}
                height={CELL}
                opacity="0.7"
              />
            ))}
            <rect x={q(shape.x + shape.w * 0.26)} y={q(teaY + (bottom - teaY) * 0.62)} width={CELL} height={CELL * 4} />
            <rect
              x={q(shape.x + shape.w * 0.26 + CELL)}
              y={q(teaY + (bottom - teaY) * 0.72)}
              width={CELL}
              height={CELL * 3}
            />
            <rect x={q(shape.x + w0 * 0.68)} y={q(teaY + (bottom - teaY) * 0.55)} width={CELL} height={CELL * 3} />
          </g>
        )}
      </g>

      {/* контур банки */}
      {shape.path ? (
        <path d={shape.path} fill="none" stroke={ink} strokeWidth="4" />
      ) : (
        <path d={pixelRect(shape.x, shape.y, shape.w, shape.h, 2)} fill="none" stroke={ink} strokeWidth="4" />
      )}
      <path
        d={pixelRect(shape.x + 8, shape.y + 8, shape.w - 16, shape.h - 16, 2)}
        fill="none"
        stroke={glassLight}
        strokeWidth="2"
        opacity="0.6"
      />

      {/* ткань на горле: трёхступенчатая шапка */}
      <g>
        <rect
          x={q(clothX)}
          y={q(top + CELL)}
          width={q(clothW)}
          height={CELL * 2}
          fill="#e7d6b6"
          stroke={ink}
          strokeWidth="2"
        />
        <rect
          x={q(clothX + 6)}
          y={q(top)}
          width={q(clothW - 12)}
          height={CELL * 3}
          fill="#f2e4c8"
          stroke={ink}
          strokeWidth="2"
        />
        <rect
          x={q(clothX + 18)}
          y={q(top - CELL)}
          width={q(clothW - 36)}
          height={CELL * 2}
          fill="#fbf3e2"
          stroke={ink}
          strokeWidth="2"
        />
        <rect
          x={q(clothX + 18)}
          y={q(top - CELL)}
          width={q(clothW - 36)}
          height={CELL / 2}
          fill="#ffffff"
          opacity="0.6"
        />
        <rect x={q(clothX + 6)} y={q(top + CELL)} width={q(clothW - 12)} height={CELL} fill="#c8ab7d" opacity="0.8" />
      </g>

      {/* сон */}
      {sleeping && (
        <g fill="#ffe9c2" style={{ fontFamily: "ui-monospace, monospace" }} fontWeight="800">
          <text x={q(cx + w0 * 0.3)} y={q(top + shape.h * 0.22)} fontSize="14" className="pixel-zzz">
            z
          </text>
          <text
            x={q(cx + w0 * 0.4)}
            y={q(top + shape.h * 0.16)}
            fontSize="10"
            className="pixel-zzz"
            style={{ animationDelay: "0.6s" }}
          >
            z
          </text>
        </g>
      )}
    </svg>
  );
}
