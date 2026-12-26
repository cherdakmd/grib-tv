import {
  ACCESSORIES,
  JAR_SHAPES,
  MUTATION_PALETTE,
  SCOBY_TONES,
  TEA_TYPES,
  clamp,
  normalizeLook,
  stageMeta,
} from "@/lib/game";
import { arcPath, blobPath, mix, rndSeq, round, seedOf } from "./shapes";
import type { TankProps } from "./types";

// ===========================================================================
// RealTank — «съёмочная» версия банки: стекло с преломлением и бликами, чай с
// каустиками, желеобразная плёнка SCOBY с ростовыми кольцами, живые пузырьки,
// пылинки в луче света и капли конденсата. Всё нарисовано в SVG, анимации — на
// CSS-классах из globals.css, чтобы сцена не весила как видео.
// ===========================================================================

/* утилиты — в ./shapes */
/* --------------------------------------------------------------- константы */

const BUBBLES = [
  { ox: -0.34, r: 2.6, dur: 6.4, begin: 0.2 },
  { ox: -0.12, r: 1.7, dur: 5.1, begin: 1.6 },
  { ox: 0.06, r: 3.1, dur: 7.2, begin: 0.8 },
  { ox: 0.26, r: 2.1, dur: 5.6, begin: 2.4 },
  { ox: 0.42, r: 1.4, dur: 4.6, begin: 3.1 },
  { ox: -0.46, r: 1.5, dur: 4.9, begin: 3.8 },
  { ox: 0.18, r: 1.2, dur: 4.2, begin: 4.4 },
  { ox: -0.24, r: 1.1, dur: 3.8, begin: 2.9 },
];

const MOTES = [
  { ox: -0.32, oy: 0.72, r: 1.1, dur: 13, delay: 0 },
  { ox: 0.14, oy: 0.86, r: 0.9, dur: 16, delay: 2.5 },
  { ox: 0.38, oy: 0.6, r: 1.3, dur: 11, delay: 5 },
  { ox: -0.08, oy: 0.95, r: 0.8, dur: 18, delay: 1.4 },
  { ox: 0.3, oy: 0.36, r: 1, dur: 14, delay: 7 },
];

const DROPS = [
  { ox: -0.34, oy: 0.12, r: 1.9 },
  { ox: -0.22, oy: 0.2, r: 1.3 },
  { ox: 0.36, oy: 0.1, r: 1.5 },
  { ox: 0.28, oy: 0.26, r: 2.1 },
  { ox: -0.42, oy: 0.3, r: 1.1 },
  { ox: 0.02, oy: 0.16, r: 1.2 },
];

/* ------------------------------------------------------------------- глаза */

function RealEye({
  x,
  y,
  r,
  style,
  tone,
  uid,
  closed,
  lidDelay,
}: {
  x: number;
  y: number;
  r: number;
  style: string;
  tone: { light: string; mid: string; dark: string; edge: string };
  uid: string;
  closed: boolean;
  lidDelay: number;
}) {
  if (closed) {
    return (
      <g>
        <path
          d={`M${round(x - r)} ${round(y)} q${round(r)} ${round(r * 0.75)} ${round(r * 2)} 0`}
          fill="none"
          stroke="#3a1e0d"
          strokeWidth={Math.max(1.6, r * 0.34)}
          strokeLinecap="round"
          opacity="0.75"
        />
        <path
          d={`M${round(x - r * 0.7)} ${round(y + r * 0.55)} q${round(r * 0.7)} ${round(r * 0.35)} ${round(r * 1.4)} 0`}
          fill="none"
          stroke={tone.edge}
          strokeWidth={0.9}
          strokeLinecap="round"
          opacity="0.4"
        />
      </g>
    );
  }

  if (style === "heart") {
    const h = r * 1.15;
    return (
      <g>
        {[[x, y - h * 0.12]].map(([hx, hy], i) => (
          <g key={`heart-${i}`}>
            <path
              d={`M${round(hx)} ${round(hy + h * 0.72)} C${round(hx - h * 1.1)} ${round(hy - h * 0.1)} ${round(
                hx - h * 0.45,
              )} ${round(hy - h * 1.05)} ${round(hx)} ${round(hy - h * 0.35)} C${round(hx + h * 0.45)} ${round(
                hy - h * 1.05,
              )} ${round(hx + h * 1.1)} ${round(hy - h * 0.1)} ${round(hx)} ${round(hy + h * 0.72)} Z`}
              fill={`url(#${uid}-heart)`}
            />
            <ellipse
              cx={round(hx - h * 0.3)}
              cy={round(hy - h * 0.45)}
              rx={round(h * 0.28)}
              ry={round(h * 0.18)}
              fill="#fff"
              opacity="0.55"
              transform={`rotate(-24 ${round(hx - h * 0.3)} ${round(hy - h * 0.45)})`}
            />
          </g>
        ))}
      </g>
    );
  }

  if (style === "star") {
    const star = (sx: number) => {
      const pts: string[] = [];
      for (let i = 0; i < 10; i += 1) {
        const rad = i % 2 === 0 ? r * 0.95 : r * 0.38;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${round(sx + rad * Math.cos(a))},${round(y + rad * Math.sin(a))}`);
      }
      return pts.join(" ");
    };
    return (
      <g>
        {[x].map((sx, i) => (
          <g key={`star-${i}`}>
            <polygon points={star(sx)} fill={`url(#${uid}-gold)`} stroke="#b07e1d" strokeWidth="0.6" />
            <circle cx={round(sx)} cy={round(y - r * 0.35)} r={round(r * 0.16)} fill="#fff" opacity="0.8" />
          </g>
        ))}
      </g>
    );
  }

  const big = style === "sparkle";
  const rr = big ? r * 1.1 : r;
  return (
    <g>
      {/* глаз как капля сиропа: тёмное ядро, объёмный блик и мягкая тень */}
      <circle cx={round(x)} cy={round(y)} r={round(rr)} fill={`url(#${uid}-eye)`} />
      <circle cx={round(x)} cy={round(y)} r={round(rr)} fill="none" stroke="#2a1206" strokeWidth="0.6" opacity="0.55" />
      <ellipse
        cx={round(x - rr * 0.32)}
        cy={round(y - rr * 0.42)}
        rx={round(rr * 0.38)}
        ry={round(rr * 0.3)}
        fill="#fff"
        opacity="0.92"
        transform={`rotate(-24 ${round(x - rr * 0.32)} ${round(y - rr * 0.42)})`}
      />
      <circle cx={round(x + rr * 0.38)} cy={round(y + rr * 0.4)} r={round(rr * 0.16)} fill="#fff" opacity="0.55" />
      {big && (
        <circle cx={round(x - rr * 0.1)} cy={round(y + rr * 0.6)} r={round(rr * 0.1)} fill="#fff" opacity="0.4" />
      )}
      {/* веко для моргания */}
      <g className="eye-lid" style={{ transform: "scaleY(0)", animationDelay: `${lidDelay}s` }}>
        <circle cx={round(x)} cy={round(y)} r={round(rr * 1.04)} fill={tone.mid} />
        <circle
          cx={round(x)}
          cy={round(y)}
          r={round(rr * 1.04)}
          fill="none"
          stroke={tone.edge}
          strokeWidth="0.8"
          opacity="0.5"
        />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------- аксессуары */

function RealAccessory({
  kind,
  uid,
  prx,
  pry,
  eyeDX,
  eyeR,
}: {
  kind: string;
  uid: string;
  prx: number;
  pry: number;
  eyeDX: number;
  eyeR: number;
}) {
  switch (kind) {
    case "glasses": {
      const r = eyeR * 1.75;
      return (
        <g>
          <ellipse
            cx="0"
            cy={round(eyeR * 0.2)}
            rx={round(eyeDX + r)}
            ry={round(r * 0.5)}
            fill="#3a1e0d"
            opacity="0.12"
          />
          {[-eyeDX, eyeDX].map((gx) => (
            <g key={gx}>
              <circle cx={round(gx)} cy={round(eyeR * -0.35)} r={round(r)} fill="#ffffff" opacity="0.07" />
              <circle
                cx={round(gx)}
                cy={round(eyeR * -0.35)}
                r={round(r)}
                fill="none"
                stroke="#8a6a3a"
                strokeWidth={Math.max(1.2, eyeR * 0.26)}
              />
              <circle
                cx={round(gx)}
                cy={round(eyeR * -0.35)}
                r={round(r)}
                fill="none"
                stroke="#f3e2bd"
                strokeWidth="0.8"
                opacity="0.7"
              />
              <path
                d={arcPath(r * 0.8, r * 0.8, 200, 290)}
                transform={`translate(${round(gx)} ${round(eyeR * -0.35)})`}
                fill="none"
                stroke="#fff"
                strokeWidth="1.4"
                opacity="0.6"
                strokeLinecap="round"
              />
            </g>
          ))}
          <path
            d={`M${round(-eyeDX + r)} ${round(eyeR * -0.4)} q${round(eyeDX - r)} ${round(-eyeR * 0.5)} ${round(
              (eyeDX - r) * 2,
            )} 0`}
            fill="none"
            stroke="#8a6a3a"
            strokeWidth={Math.max(1.1, eyeR * 0.22)}
          />
          <path
            d={`M${round(-eyeDX - r)} ${round(eyeR * -0.5)} l${round(-prx * 0.16)} ${round(-pry * 0.1)}`}
            fill="none"
            stroke="#8a6a3a"
            strokeWidth={Math.max(1.1, eyeR * 0.22)}
            strokeLinecap="round"
          />
          <path
            d={`M${round(eyeDX + r)} ${round(eyeR * -0.5)} l${round(prx * 0.16)} ${round(-pry * 0.1)}`}
            fill="none"
            stroke="#8a6a3a"
            strokeWidth={Math.max(1.1, eyeR * 0.22)}
            strokeLinecap="round"
          />
        </g>
      );
    }
    case "bow":
      return (
        <g transform={`translate(${round(-prx * 0.55)} ${round(-pry * 0.95)}) rotate(-8)`}>
          <ellipse cx="0" cy="6" rx="26" ry="6" fill="#5c1226" opacity="0.18" />
          <path d="M0 3 C-26 -12 -30 16 0 7 Z" fill={`url(#${uid}-bow)`} stroke="#b0335a" strokeWidth="1.2" />
          <path d="M0 3 C26 -12 30 16 0 7 Z" fill={`url(#${uid}-bow)`} stroke="#b0335a" strokeWidth="1.2" />
          <path d="M-6 6 C-14 18 -20 24 -26 26" fill="none" stroke="#e85c88" strokeWidth="5" strokeLinecap="round" />
          <path d="M6 6 C12 18 16 22 22 24" fill="none" stroke="#d94a78" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="0" cy="4.5" rx="6" ry="5" fill="#ef6f96" stroke="#b0335a" strokeWidth="1" />
          <ellipse cx="-1.6" cy="2.8" rx="2" ry="1.4" fill="#fff" opacity="0.55" />
        </g>
      );
    case "hat":
      return (
        <g transform={`translate(0 ${round(-pry * 1.05)}) rotate(-3)`}>
          <ellipse cx="0" cy="10" rx="38" ry="7" fill="#3a1e0d" opacity="0.22" />
          <path d="M-42 4 Q0 -12 42 4 Q0 16 -42 4 Z" fill="#3a2a4a" stroke="#241a30" strokeWidth="1.6" />
          <path d="M-42 4 Q0 15 42 4 Q0 9 -42 4 Z" fill="#241a30" opacity="0.55" />
          <path
            d="M-26 3 L-24 -34 Q0 -42 24 -34 L26 3 Q0 9 -26 3 Z"
            fill={`url(#${uid}-felt)`}
            stroke="#241a30"
            strokeWidth="1.4"
          />
          <path d="M-26 3 L-26 -6 Q0 1 26 -6 L26 3 Q0 9 -26 3 Z" fill="#7d2740" />
          <rect x="-25" y="-8" width="50" height="3" rx="1.5" fill="#9c3553" opacity="0.75" />
          {[-16, -6, 6, 16].map((sx) => (
            <line key={sx} x1={sx} y1={-34} x2={sx + 1} y2={-10} stroke="#241a30" strokeWidth="0.8" opacity="0.25" />
          ))}
        </g>
      );
    case "flower":
      return (
        <g transform={`translate(${round(prx * 0.56)} ${round(-pry * 0.95)}) rotate(12)`}>
          <path d="M0 0 Q-6 10 -12 18" fill="none" stroke="#4f7a33" strokeWidth="2.2" strokeLinecap="round" />
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-9"
              rx="5"
              ry="8.4"
              fill="#fffdf6"
              stroke="#e7d9c0"
              strokeWidth="0.7"
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="5" fill={`url(#${uid}-gold)`} stroke="#b07e1d" strokeWidth="0.8" />
          <circle cx="-1.4" cy="-1.4" r="1.1" fill="#fff" opacity="0.65" />
        </g>
      );
    case "cap":
      return (
        <g transform={`translate(0 ${round(-pry * 1.02)}) rotate(-4)`}>
          <ellipse cx="0" cy="8" rx="34" ry="6" fill="#3a1e0d" opacity="0.2" />
          <path
            d="M-32 4 C-34 -26 34 -26 32 4 Q0 10 -32 4 Z"
            fill={`url(#${uid}-cap)`}
            stroke="#2f5aae"
            strokeWidth="1.4"
          />
          <path d="M30 2 C50 -2 60 3 58 8 C44 12 33 9 30 2 Z" fill="#2f5aae" stroke="#264a90" strokeWidth="1.2" />
          <path d="M0 -24 L0 4" stroke="#dce8ff" strokeWidth="1.4" opacity="0.5" />
          <path d="M-16 -22 Q-2 -8 0 4" fill="none" stroke="#dce8ff" strokeWidth="1" opacity="0.4" />
          <path d="M16 -22 Q2 -8 0 4" fill="none" stroke="#dce8ff" strokeWidth="1" opacity="0.4" />
          <circle cx="0" cy="-22" r="2.6" fill="#3d6acc" />
        </g>
      );
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ узоры */

function SurfacePattern({
  kind,
  prx,
  pry,
  seed,
  tone,
}: {
  kind: string;
  prx: number;
  pry: number;
  seed: number;
  tone: { light: string; mid: string; dark: string; edge: string };
}) {
  switch (kind) {
    case "rings":
      return (
        <g fill="none" stroke={tone.edge} opacity="0.22">
          {[0.82, 0.62, 0.42].map((k, i) => (
            <path key={k} d={blobPath(seed + i * 17, prx * k, pry * k, 0.05, 26)} strokeWidth={1.4 - i * 0.2} />
          ))}
        </g>
      );
    case "stripes":
      return (
        <g fill="none" stroke={tone.edge} opacity="0.28" strokeLinecap="round">
          {[0.92, 0.74, 0.54].map((k, i) => (
            <path key={k} d={arcPath(prx * k, pry * k, 196, 344)} strokeWidth={1.6 - i * 0.25} />
          ))}
        </g>
      );
    case "spots": {
      const rnd = rndSeq(seed + 5);
      return (
        <g>
          {Array.from({ length: 6 }).map((_, i) => {
            const a = rnd() * Math.PI * 2;
            const k = 0.2 + rnd() * 0.6;
            const cx = Math.cos(a) * prx * k;
            const cy = Math.sin(a) * pry * k;
            const r = 2.4 + rnd() * 3.4;
            return (
              <g key={`spot-${i}`}>
                <ellipse
                  cx={round(cx)}
                  cy={round(cy)}
                  rx={round(r)}
                  ry={round(r * 0.7)}
                  fill={tone.light}
                  opacity="0.75"
                />
                <ellipse
                  cx={round(cx)}
                  cy={round(cy)}
                  rx={round(r)}
                  ry={round(r * 0.7)}
                  fill="none"
                  stroke={tone.edge}
                  strokeWidth="0.7"
                  opacity="0.45"
                />
              </g>
            );
          })}
        </g>
      );
    }
    case "stars":
      return (
        <g>
          {[
            [-0.52, -0.18, 5],
            [0.44, 0.24, 4],
            [0.1, -0.5, 3.4],
            [-0.2, 0.42, 3],
          ].map(([kx, ky, r], i) => {
            const sx = kx * prx;
            const sy = ky * pry * 1.6;
            return (
              <g key={`spark-${i}`} transform={`translate(${round(sx)} ${round(sy)})`}>
                <path
                  d={`M0 ${-r} Q${r * 0.22} ${-r * 0.22} ${r} 0 Q${r * 0.22} ${r * 0.22} 0 ${r} Q${-r * 0.22} ${
                    r * 0.22
                  } ${-r} 0 Q${-r * 0.22} ${-r * 0.22} 0 ${-r} Z`}
                  fill="#fff6dd"
                  opacity="0.9"
                />
                <circle cx="0" cy="0" r={round(r * 0.6)} fill={tone.light} opacity="0.6" />
              </g>
            );
          })}
        </g>
      );
    default:
      return null;
  }
}

/** Внутренняя ширина сосуда на уровне жидкости: у колбы горло узкое. */
function teaSpan(shape: { x: number; y: number; w: number; h: number; path?: string | null }, teaY: number): number {
  if (shape.path) {
    const topY = shape.y + 58;
    const bottomY = shape.y + 306;
    const k = clamp((teaY - topY) / (bottomY - topY), 0, 1);
    return 72 + (176 - 72) * k;
  }
  return shape.w - 22;
}

/* ------------------------------------------------------------------- банка */

export default function RealTank({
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
  const tone = SCOBY_TONES[l.scobyTone] ?? SCOBY_TONES.cream;

  const growthPct = clamp(growth, 0, 100);
  const happy = happiness >= 66;
  const sad = happiness < 38;
  const elder = stage === "elder" || ageDays >= 14;
  const mythic = stage === "mythic" || growth >= 90;
  const baby = (stage === "baby" || stage === "hatchling") && growth < 20;
  const spore = stage === "spore" && hatchProgress < 1;
  const dirty = clamp(cleanliness, 0, 100) < 60;
  const filth = clamp(1 - clamp(cleanliness, 0, 100) / 60, 0, 1);
  const moldy = ailments.includes("mold");
  const sour = ailments.includes("sour");
  const dryJar = ailments.includes("dry");
  const teaLabel = TEA_TYPES[teaType]?.label ?? "Домашний чай";
  const safeName = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);
  const accessory = l.accessory === "none" && elder && l.eyeStyle === "dot" ? "glasses" : l.accessory;

  const cx = shape.x + shape.w / 2;
  const bottom = shape.y + shape.h;
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = Math.round(shape.y + shape.h * (0.16 + 0.56 * (1 - fill)));
  const innerW = shape.w - 36;
  const fizz = clamp(l.fizz, 1, 10);
  const bubbleCount = Math.round(2 + (fizz / 10) * 6);

  // Плёнка SCOBY: плоский диск, который плавает на поверхности чая.
  const grown = growthPct / 100;
  const span = teaSpan(shape, teaY);
  // Рост — это не только «больше», но и «толще»: у новорождённого тонкая
  // прозрачная плёнка, к зрелости она набирает толщину и слои.
  const prx = (span / 2 - 6) * (0.38 + grown * 0.6);
  const pry = prx * (0.3 + grown * 0.09);
  const pellThick = 2 + grown * 8;
  const pellOpacity = 0.55 + grown * 0.4;
  // Слои — по возрасту: примерно слой за двое суток, максимум 7.
  const layers = clamp(1 + Math.floor(Number(ageDays) / 2), 1, 7);
  // Плёнка сидит так, чтобы линия чая была чуть ниже её самой широкой части:
  // верх диска сухой, край и низ уходят под чай.
  const pellY = teaY - pry * 0.22;
  const eyeDX = prx * 0.31;
  const eyeDY = -pry * 0.08;
  const eyeR = clamp(prx * 0.155, 4.6, 13.5);
  const mouthY = pry * 0.42;
  const mouthW = prx * 0.18;

  // Сколько места над плёнкой до свисающей ткани — чтобы корона не пряталась.
  const crownRoom = Math.max(6, pellY - (shape.y + 30));
  const crownLift = Math.max(8, Math.min(pry * 0.72, crownRoom - 8));
  const crownScale = clamp(crownLift / 32, 0.44, 0.74);

  const uid = `real-${l.jarShape}-${l.scobyTone}-${l.eyeStyle}-${l.pattern}-${l.accessory}-${mutation}-${Math.round(
    growthPct,
  )}`;
  const seed = seedOf(uid);
  const pellBlob = blobPath(seed, prx, pry, 0.032, 34);
  const rimBlob = blobPath(seed + 3, prx * 0.97, pry * 0.96, 0.026, 34);

  const labelW = Math.min(152, shape.w - 28);
  const labelH = l.tagline ? 78 : 60;
  const labelX = cx - labelW / 2;
  const labelY = bottom - 26 - labelH;

  const liquidTop = mix(liquidColor, "#ffffff", 0.26);
  const liquidDeep = mix(liquidColor, "#2a1206", 0.42);
  const clip = shape.path ? (
    <path d={shape.path} />
  ) : (
    <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} />
  );
  // Ткань на горле: ширина зависит от формы сосуда (у колбы и круглой банки
  // горло узкое), с волнистым подолом и мягкими складками.
  const mouthFactor = l.jarShape === "flask" ? 0.7 : l.jarShape === "round" ? 0.68 : l.jarShape === "pot" ? 0.88 : 1;
  const clothW = shape.w * mouthFactor;
  const clothX = cx - clothW / 2;
  const clothTop = shape.y + (l.jarShape === "flask" ? 0 : 4);
  const clothPath = `M${clothX - 2} ${clothTop + 4} C${clothX + 10} ${clothTop - 13} ${clothX + clothW - 10} ${
    clothTop - 13
  } ${clothX + clothW + 2} ${clothTop + 4} C${clothX + clothW + 1} ${clothTop + 15} ${clothX + clothW * 0.8} ${
    clothTop + 22
  } ${clothX + clothW * 0.66} ${clothTop + 19} C${clothX + clothW * 0.56} ${clothTop + 26} ${clothX + clothW * 0.44} ${
    clothTop + 23
  } ${clothX + clothW * 0.34} ${clothTop + 19} C${clothX + clothW * 0.22} ${clothTop + 25} ${clothX + clothW * 0.08} ${
    clothTop + 21
  } ${clothX - 2} ${clothTop + 4} Z`;

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, реалистичная сцена, ${
        JAR_SHAPES[l.jarShape]?.label ?? "банка"
      }, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="46%" r="52%">
          <stop offset="0%" stopColor={mythic ? "#ffd166" : accent} stopOpacity="0.3" />
          <stop offset="45%" stopColor={accent} stopOpacity="0.12" />
          <stop offset="78%" stopColor={accent} stopOpacity="0.02" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-tea`} x1="0" y1={teaY} x2="0" y2={bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={mix(liquidColor, "#fff6e2", 0.42)} />
          <stop offset="18%" stopColor={liquidTop} />
          <stop offset="52%" stopColor={liquidColor} />
          <stop offset="82%" stopColor={mix(liquidColor, "#2a1206", 0.2)} />
          <stop offset="100%" stopColor={liquidDeep} />
        </linearGradient>
        <linearGradient id={`${uid}-glassin`} x1="0" y1={shape.y} x2="0" y2={bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="46%" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={`${uid}-glassfront`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#e8f6ee" stopOpacity="0.1" />
          <stop offset="18%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="82%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#dfeee4" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={`${uid}-sweep`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${uid}-pell`} cx="40%" cy="24%" r="86%">
          <stop offset="0%" stopColor={mix(tone.light, "#ffffff", 0.5)} />
          <stop offset="30%" stopColor={tone.light} />
          <stop offset="68%" stopColor={tone.mid} />
          <stop offset="100%" stopColor={tone.dark} />
        </radialGradient>
        <linearGradient
          id={`${uid}-pellside`}
          x1="0"
          y1={-pellThick}
          x2="0"
          y2={pellThick * 1.6}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={tone.light} />
          <stop offset="48%" stopColor={tone.mid} />
          <stop offset="100%" stopColor={tone.dark} />
        </linearGradient>
        <radialGradient id={`${uid}-eye`} cx="36%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#6b3d1e" />
          <stop offset="55%" stopColor="#40200f" />
          <stop offset="100%" stopColor="#190a03" />
        </radialGradient>
        <radialGradient id={`${uid}-heart`} cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ff8fac" />
          <stop offset="70%" stopColor="#d94866" />
          <stop offset="100%" stopColor="#a92b4b" />
        </radialGradient>
        <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe9a3" />
          <stop offset="55%" stopColor="#e8b83f" />
          <stop offset="100%" stopColor="#b07e1d" />
        </linearGradient>
        <linearGradient id={`${uid}-paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdf6e4" />
          <stop offset="58%" stopColor="#f4e6ca" />
          <stop offset="100%" stopColor="#e6d3ad" />
        </linearGradient>
        <linearGradient
          id={`${uid}-cloth`}
          x1="0"
          y1={clothTop - 30}
          x2="0"
          y2={clothTop + 30}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fbf3e2" />
          <stop offset="52%" stopColor="#efe0c4" />
          <stop offset="100%" stopColor="#dcc6a0" />
        </linearGradient>
        <linearGradient id={`${uid}-bow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffb3c8" />
          <stop offset="60%" stopColor="#f37ba1" />
          <stop offset="100%" stopColor="#c9406b" />
        </linearGradient>
        <linearGradient id={`${uid}-felt`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#4a3757" />
          <stop offset="45%" stopColor="#584268" />
          <stop offset="100%" stopColor="#33253f" />
        </linearGradient>
        <linearGradient id={`${uid}-cap`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6b97ec" />
          <stop offset="55%" stopColor="#4e7fe0" />
          <stop offset="100%" stopColor="#2f5aae" />
        </linearGradient>
        <radialGradient id={`${uid}-blush`}>
          <stop offset="0%" stopColor="#ef8f8f" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#ef8f8f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-spore`} cx="38%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#fffdf4" />
          <stop offset="42%" stopColor={tone.light} />
          <stop offset="78%" stopColor={tone.mid} />
          <stop offset="100%" stopColor={mix(tone.dark, "#8b6236", 0.3)} />
        </radialGradient>
        <radialGradient id={`${uid}-mold`}>
          <stop offset="0%" stopColor="#b7ce7a" stopOpacity="0.9" />
          <stop offset="70%" stopColor="#8fae5a" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#7e9c4b" stopOpacity="0" />
        </radialGradient>
        <filter id={`${uid}-blur-s`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <filter id={`${uid}-blur-m`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id={`${uid}-blur-l`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id={`${uid}-glow`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={`${uid}-clip`}>{clip}</clipPath>
        <clipPath id={`${uid}-clothclip`}>
          <path d={clothPath} />
        </clipPath>
        <clipPath id={`${uid}-under`}>
          <rect x={-prx - 40} y={round(pry * 0.52)} width={prx * 2 + 80} height="240" />
        </clipPath>
      </defs>

      {/* ---------- стол: мягкая тень + отражённый свет ---------- */}
      <ellipse
        cx={cx + 8}
        cy={bottom + 9}
        rx={shape.w * 0.47}
        ry={17}
        fill="#2a1406"
        opacity="0.4"
        filter={`url(#${uid}-blur-m)`}
      />
      <ellipse
        cx={cx - 4}
        cy={bottom + 4}
        rx={shape.w * 0.3}
        ry={7}
        fill="#ffcf8a"
        opacity="0.18"
        filter={`url(#${uid}-blur-m)`}
        className="caustic-soft"
      />
      <ellipse
        cx={cx + shape.w * 0.14}
        cy={bottom + 10}
        rx={shape.w * 0.13}
        ry={3}
        fill="#fff0c8"
        opacity="0.2"
        filter={`url(#${uid}-blur-s)`}
      />

      <g clipPath={`url(#${uid}-clip)`}>
        {/* ---------- задняя стенка ---------- */}
        <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} fill={`url(#${uid}-glassin)`} />
        <ellipse cx={cx} cy={shape.y + 6} rx={Math.max(8, clothW / 2 - 2)} ry={9} fill="#ffffff" opacity="0.16" />

        {/* ---------- чай: поверхность изогнута, как в настоящей банке ---------- */}
        <path
          d={`M${shape.x} ${teaY} A${round(shape.w / 2)} 9 0 0 0 ${shape.x + shape.w} ${teaY} L${shape.x + shape.w} ${bottom} L${shape.x} ${bottom} Z`}
          fill={`url(#${uid}-tea)`}
        />
        {/* подсветка на просвет */}
        <ellipse
          cx={cx}
          cy={teaY + (bottom - teaY) * 0.62}
          rx={shape.w * 0.34}
          ry={(bottom - teaY) * 0.32}
          fill="#ffd9a0"
          opacity="0.2"
          filter={`url(#${uid}-blur-l)`}
        />
        {/* косой луч света слева сверху */}
        <path
          d={`M${shape.x + 16} ${teaY + 6} L${shape.x + 64} ${teaY + 6} L${shape.x + 132} ${bottom - 6} L${shape.x + 52} ${bottom - 6} Z`}
          fill="#fff0cd"
          opacity="0.2"
          filter={`url(#${uid}-blur-m)`}
        />

        {/* осадок */}
        <ellipse
          cx={cx}
          cy={bottom - 8}
          rx={shape.w * 0.42}
          ry="13"
          fill={liquidDeep}
          opacity="0.7"
          filter={`url(#${uid}-blur-m)`}
        />
        <ellipse
          cx={cx - shape.w * 0.12}
          cy={bottom - 11}
          rx={shape.w * 0.2}
          ry="7"
          fill={mix(liquidColor, "#000000", 0.3)}
          opacity="0.45"
          filter={`url(#${uid}-blur-s)`}
        />

        {/* чаинки и волокна дрожжей */}
        <g stroke={mix(liquidColor, "#2a1206", 0.5)} fill="none" opacity="0.3" strokeLinecap="round">
          <path d={`M${shape.x + 24} ${teaY + 60} q18 16 -4 34 q-16 14 6 30`} strokeWidth="1.3" />
          <path d={`M${shape.x + shape.w - 30} ${teaY + 96} q-20 18 2 36 q14 12 -2 26`} strokeWidth="1.1" />
        </g>

        {/* каустики — игра света в жидкости */}
        <g opacity="0.5">
          <path
            d={`M${shape.x + 6} ${teaY + 34} q${shape.w * 0.22} 16 ${shape.w * 0.46} 2 q${shape.w * 0.24} -14 ${shape.w * 0.4} 4`}
            fill="none"
            stroke="#ffe9c2"
            strokeWidth="9"
            opacity="0.26"
            filter={`url(#${uid}-blur-m)`}
            className="caustic-a"
          />
          <path
            d={`M${shape.x + 10} ${teaY + 108} q${shape.w * 0.26} 20 ${shape.w * 0.5} 0 q${shape.w * 0.22} -18 ${shape.w * 0.36} 2`}
            fill="none"
            stroke="#fff3d6"
            strokeWidth="7"
            opacity="0.22"
            filter={`url(#${uid}-blur-m)`}
            className="caustic-b"
          />
        </g>

        {/* перекис: зелёная муть и злые пузыри */}
        {sour && (
          <g className="sour-fizz">
            <rect
              x={shape.x}
              y={teaY}
              width={shape.w}
              height={Math.max(0, bottom - teaY)}
              fill="#7a6a1c"
              opacity="0.18"
            />
            {[0.2, 0.42, 0.66, 0.84].map((k, i) => (
              <circle
                key={`sour-${i}`}
                cx={shape.x + shape.w * k}
                cy={teaY + 48 + i * 28}
                r={3 + (i % 2) * 2}
                fill="#ffe9a3"
                opacity="0.4"
                className={i % 2 ? "caustic-a" : "caustic-b"}
              />
            ))}
          </g>
        )}

        {/* муть от грязи */}
        {filth > 0 && (
          <g>
            <rect
              x={shape.x}
              y={teaY}
              width={shape.w}
              height={Math.max(0, bottom - teaY)}
              fill="#6b5230"
              opacity={0.1 + filth * 0.24}
            />
            {[0.24, 0.46, 0.62, 0.78, 0.36, 0.7].map((k, i) => (
              <circle
                key={`silt-${i}`}
                cx={shape.x + 20 + (shape.w - 40) * k}
                cy={teaY + 50 + (shape.h * 0.42 * ((i % 3) + 1)) / 3}
                r={2 + filth * 2.6}
                fill="#4e3b1c"
                opacity={0.16 + filth * 0.3}
                filter={`url(#${uid}-blur-s)`}
              />
            ))}
          </g>
        )}

        {/* пузырьки */}
        {BUBBLES.slice(0, bubbleCount).map((b, i) => {
          const bx = cx + b.ox * innerW * 0.5;
          return (
            <g key={`bub-${i}`}>
              <circle cx={round(bx)} cy={teaY + 150} r={b.r * (0.85 + fizz * 0.035)} fill="#ffe9c2" opacity="0">
                <animate
                  attributeName="cy"
                  values={`${teaY + 154};${teaY + 6}`}
                  dur={`${b.dur * 0.9}s`}
                  begin={`${b.begin}s`}
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0;0.8;0.5;0"
                  keyTimes="0;0.15;0.82;1"
                  dur={`${b.dur * 0.9}s`}
                  begin={`${b.begin}s`}
                  repeatCount="indefinite"
                />
              </circle>
              <circle cx={round(bx)} cy={teaY + 150} r={b.r * (0.85 + fizz * 0.035) * 0.34} fill="#ffffff" opacity="0">
                <animate
                  attributeName="cy"
                  values={`${teaY + 152};${teaY + 8}`}
                  dur={`${b.dur * 0.9}s`}
                  begin={`${b.begin}s`}
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0;0.7;0.35;0"
                  keyTimes="0;0.2;0.8;1"
                  dur={`${b.dur * 0.9}s`}
                  begin={`${b.begin}s`}
                  repeatCount="indefinite"
                />
              </circle>
            </g>
          );
        })}

        {/* пылинки в луче */}
        <g>
          {MOTES.map((m, i) => (
            <circle
              key={`mote-${i}`}
              cx={cx + m.ox * (shape.w * 0.9)}
              cy={teaY + (bottom - teaY) * m.oy}
              r={m.r}
              fill="#fff4d9"
              opacity="0.35"
              className="mote"
              style={{ animationDuration: `${m.dur}s`, animationDelay: `-${m.delay}s` }}
            />
          ))}
        </g>

        {/* поверхность чая */}
        <g className="meniscus-wave">
          <ellipse cx={cx} cy={teaY} rx={Math.max(6, span / 2 - 2)} ry="8.5" fill={mix(liquidColor, "#fff6e2", 0.16)} />
          <ellipse
            cx={cx}
            cy={teaY}
            rx={Math.max(6, span / 2 - 2)}
            ry="8.5"
            fill="none"
            stroke="#ffe9c2"
            strokeWidth="0.9"
            opacity="0.4"
          />
          <ellipse
            cx={cx - span * 0.16}
            cy={teaY - 2}
            rx={span * 0.2}
            ry="3"
            fill="#ffffff"
            opacity="0.22"
            filter={`url(#${uid}-blur-s)`}
          />
        </g>

        {/* ---------- спора ---------- */}
        {spore && (
          <g className="jelly-sway">
            <g transform={`translate(${round(cx)} ${round(teaY + 52)})`}>
              {/* мягкое свечение вокруг */}
              <ellipse cx="0" cy="0" rx="58" ry="56" fill="#ffe9c2" opacity="0.22" filter={`url(#${uid}-blur-l)`} />
              <ellipse cx="0" cy="52" rx="46" ry="9" fill="#2a1206" opacity="0.22" filter={`url(#${uid}-blur-m)`} />
              <g transform={`scale(${round(0.72 + hatchProgress * 0.4)})`}>
                <ellipse cx="0" cy="6" rx="50" ry="54" fill="#fff4d6" opacity="0.3" filter={`url(#${uid}-blur-m)`} />
                <path d={blobPath(seed + 11, 43, 49, 0.055, 28)} fill={`url(#${uid}-spore)`} opacity="0.94" />
                {/* подсветка на просвет снизу-справа */}
                <ellipse cx="14" cy="18" rx="20" ry="24" fill="#fff8e0" opacity="0.4" filter={`url(#${uid}-blur-m)`} />
                {/* зародыш внутри просвечивает */}
                <path
                  d={blobPath(seed + 21, 22, 26, 0.09, 22)}
                  fill={mix(tone.dark, "#8a5a24", 0.4)}
                  opacity="0.32"
                  filter={`url(#${uid}-blur-s)`}
                />
                <ellipse
                  cx="-13"
                  cy="-18"
                  rx="11"
                  ry="14"
                  fill="#ffffff"
                  opacity="0.3"
                  filter={`url(#${uid}-blur-m)`}
                />
                <ellipse
                  cx="-16"
                  cy="-24"
                  rx="4"
                  ry="5.5"
                  fill="#ffffff"
                  opacity="0.75"
                  filter={`url(#${uid}-blur-s)`}
                />
                <path
                  d={blobPath(seed + 11, 43, 49, 0.055, 28)}
                  fill="none"
                  stroke={tone.edge}
                  strokeWidth="1.2"
                  opacity="0.55"
                />
                <g
                  stroke={mix(tone.dark, "#7a4a1e", 0.4)}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  opacity={0.3 + hatchProgress * 0.5}
                  fill="none"
                >
                  <path d={`M-11 ${-22 + hatchProgress * 9} l5 10 l-4 9`} />
                  <path d={`M12 ${-18 + hatchProgress * 7} l-4 12 l6 7`} />
                  <path d={`M2 ${22 - hatchProgress * 6} l7 -8 l-2 -8`} />
                </g>
                <g opacity={Math.max(0, hatchProgress - 0.5) * 2.2}>
                  <circle cx="-12" cy="4" r="3.6" fill={`url(#${uid}-eye)`} />
                  <circle cx="12" cy="4" r="3.6" fill={`url(#${uid}-eye)`} />
                  <circle cx="-13.4" cy="2.4" r="1.2" fill="#fff" opacity="0.9" />
                  <circle cx="10.6" cy="2.4" r="1.2" fill="#fff" opacity="0.9" />
                </g>
              </g>
              {/* табличка прогресса */}
              <g transform="translate(0 -74)">
                <rect
                  x="-31"
                  y="-10"
                  width="62"
                  height="19"
                  rx="9.5"
                  fill="#fff6e2"
                  opacity="0.92"
                  stroke="#e3cfa8"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="4"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="800"
                  fill="#7a4a1e"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {Math.round(hatchProgress * 100)}%
                </text>
              </g>
            </g>
          </g>
        )}

        {/* ---------- плёнка SCOBY ---------- */}
        {!spore && (
          <g transform={`translate(${round(cx)} ${round(pellY)})`}>
            {/* ВАЖНО: позиция — на внешней группе, анимация — на внутренней.
                CSS-трансформ перетирает атрибут transform, поэтому совмещать
                их на одном элементе нельзя: желе уедет в угол холста. */}
            <g className="jelly-sway">
              {/* тень на поверхности чая */}
              <ellipse
                cx="0"
                cy={round(pry * 0.62)}
                rx={round(prx * 0.96)}
                ry={round(pry * 0.8)}
                fill="#2a1206"
                opacity="0.07"
                filter={`url(#${uid}-blur-m)`}
              />

              {/* толщина плёнки (виден «бок» диска) */}
              <g transform={`translate(0 ${round(pellThick)})`} opacity={0.45 + grown * 0.4}>
                <path d={pellBlob} fill={`url(#${uid}-pellside)`} />
                <path d={pellBlob} fill={liquidColor} opacity="0.2" />
                <path
                  d={pellBlob}
                  fill="none"
                  stroke={mix(tone.dark, liquidColor, 0.55)}
                  strokeWidth="0.9"
                  opacity="0.5"
                />
              </g>

              {/* верхняя поверхность */}
              <g className="jelly-breathe">
                <path d={pellBlob} fill={liquidColor} opacity="0.12" />
                <path d={pellBlob} fill={`url(#${uid}-pell)`} opacity={round(pellOpacity)} />
                {/* тёплое свечение внутри желе — свет проходит сквозь плёнку */}
                <ellipse
                  cx={round(-prx * 0.05)}
                  cy={round(pry * 0.1)}
                  rx={round(prx * 0.6)}
                  ry={round(pry * 0.6)}
                  fill="#fff3d2"
                  opacity="0.22"
                  filter={`url(#${uid}-blur-m)`}
                />
                {/* подводная часть — «мокрая», с линией воды */}
                <g clipPath={`url(#${uid}-under)`}>
                  <path d={pellBlob} fill={liquidColor} opacity="0.3" />
                  <path d={pellBlob} fill="none" stroke={liquidTop} strokeWidth="1.6" opacity="0.5" />
                </g>
                {/* линия воды поперёк диска */}
                <path
                  d={`M${round(-prx * 0.99)} ${round(pry * 0.52)} Q0 ${round(pry * 0.52 + pry * 0.16)} ${round(prx * 0.99)} ${round(pry * 0.52)}`}
                  fill="none"
                  stroke="#fff8e6"
                  strokeWidth="1.2"
                  opacity="0.4"
                />
                <path d={rimBlob} fill="none" stroke={tone.edge} strokeWidth="1.1" opacity="0.42" />

                {/* ростовые кольца — настоящие слои: по одному за ~2 суток */}
                <g fill="none" stroke={tone.edge} opacity={0.14 + grown * 0.12}>
                  {Array.from({ length: layers }).map((_, i) => {
                    const k = 0.94 - (i / Math.max(1, layers)) * 0.7;
                    return (
                      <path
                        key={`ring-${i}`}
                        d={blobPath(seed + i * 13, prx * k, pry * k, 0.045, 26)}
                        strokeWidth={1.05 - i * 0.08}
                      />
                    );
                  })}
                </g>

                <SurfacePattern kind={l.pattern} prx={prx} pry={pry} seed={seed} tone={tone} />

                {/* пена по кромке — брожение идёт */}
                <g>
                  {Array.from({ length: Math.round(6 + grown * 12) }).map((_, i) => {
                    const a = (i / 16) * Math.PI * 2;
                    const rr = 1.1 + ((i * 7) % 5) * 0.35;
                    return (
                      <g key={`foam-${i}`}>
                        <circle
                          cx={round(Math.cos(a) * prx * 0.98)}
                          cy={round(Math.sin(a) * pry * 0.98 + pry * 0.1)}
                          r={round(rr)}
                          fill="#fff6e0"
                          opacity="0.5"
                        />
                        <circle
                          cx={round(Math.cos(a) * prx * 0.98 - rr * 0.3)}
                          cy={round(Math.sin(a) * pry * 0.98 + pry * 0.1 - rr * 0.3)}
                          r={round(rr * 0.34)}
                          fill="#ffffff"
                          opacity="0.7"
                        />
                      </g>
                    );
                  })}
                </g>

                {/* пузырьки, запутавшиеся в желе */}
                <g fill="#fff8e3" opacity="0.5">
                  {[
                    [-0.62, 0.1, 2.2],
                    [0.5, -0.34, 1.6],
                    [0.24, 0.44, 2.6],
                    [-0.3, 0.5, 1.4],
                    [0.66, 0.22, 1.8],
                  ].map(([kx, ky, r], i) => (
                    <g key={`jelly-bub-${i}`}>
                      <circle cx={round(kx * prx)} cy={round(ky * pry * 1.3)} r={r} />
                      <circle
                        cx={round(kx * prx - r * 0.3)}
                        cy={round(ky * pry * 1.3 - r * 0.3)}
                        r={round(r * 0.35)}
                        fill="#fff"
                        opacity="0.8"
                      />
                    </g>
                  ))}
                </g>

                {/* мутации */}
                {mutation > 0 &&
                  [
                    [-0.56, -0.12, 6],
                    [0.5, 0.06, 5],
                    [-0.16, 0.34, 4],
                    [0.3, -0.3, 3.4],
                  ].map(([kx, ky, r], i) => (
                    <g key={`mut-${i}`}>
                      <circle
                        cx={round(kx * prx)}
                        cy={round(ky * pry * 1.4)}
                        r={r}
                        fill={MUTATION_PALETTE[(mutation + i) % MUTATION_PALETTE.length]}
                        opacity="0.65"
                        filter={`url(#${uid}-blur-s)`}
                      />
                      <circle
                        cx={round(kx * prx - 1)}
                        cy={round(ky * pry * 1.4 - 1)}
                        r={round(r * 0.55)}
                        fill={MUTATION_PALETTE[(mutation + i + 2) % MUTATION_PALETTE.length]}
                        opacity="0.65"
                      />
                    </g>
                  ))}

                {/* плесень: расползается и шевелит гифами */}
                {moldy && (
                  <g className="mold-spread">
                    {[
                      [-0.6, -0.3, 12],
                      [0.52, 0.2, 14],
                      [-0.18, -0.5, 9],
                    ].map(([kx, ky, r], i) => (
                      <g key={`mold-${i}`}>
                        <circle cx={round(kx * prx)} cy={round(ky * pry * 1.6)} r={r} fill={`url(#${uid}-mold)`} />
                        <g className="mold-hyphae">
                          {[0, 52, 104, 156, 208, 260, 312].map((deg) => (
                            <line
                              key={deg}
                              x1={round(kx * prx)}
                              y1={round(ky * pry * 1.6)}
                              x2={round(kx * prx + Math.cos((deg * Math.PI) / 180) * (r + 4))}
                              y2={round(ky * pry * 1.6 + Math.sin((deg * Math.PI) / 180) * (r + 4))}
                              stroke="#7e9c4b"
                              strokeWidth="1"
                              opacity="0.4"
                              strokeLinecap="round"
                            />
                          ))}
                        </g>
                      </g>
                    ))}
                  </g>
                )}

                {/* возрастные складки */}
                {(elder || ageDays >= 8) && (
                  <g fill="none" stroke={tone.edge} opacity={elder ? 0.4 : 0.24} strokeLinecap="round">
                    <path
                      d={`M${round(-prx * 0.5)} ${round(-pry * 0.62)} q${round(prx * 0.12)} ${round(pry * 0.16)} ${round(prx * 0.24)} 0`}
                      strokeWidth="1.1"
                    />
                    <path
                      d={`M${round(prx * 0.3)} ${round(-pry * 0.66)} q${round(prx * 0.1)} ${round(pry * 0.14)} ${round(prx * 0.2)} 0`}
                      strokeWidth="1"
                    />
                    <path
                      d={`M${round(-prx * 0.18)} ${round(pry * 0.68)} q${round(prx * 0.12)} ${round(pry * 0.1)} ${round(prx * 0.24)} 0`}
                      strokeWidth="0.9"
                    />
                  </g>
                )}

                {/* лицо */}
                <g>
                  {/* мягкие тени под глазами */}
                  <ellipse
                    cx={round(-eyeDX)}
                    cy={round(eyeDY + eyeR * 0.7)}
                    rx={round(eyeR * 1.3)}
                    ry={round(eyeR * 0.55)}
                    fill={tone.dark}
                    opacity="0.2"
                    filter={`url(#${uid}-blur-s)`}
                  />
                  <ellipse
                    cx={round(eyeDX)}
                    cy={round(eyeDY + eyeR * 0.7)}
                    rx={round(eyeR * 1.3)}
                    ry={round(eyeR * 0.55)}
                    fill={tone.dark}
                    opacity="0.2"
                    filter={`url(#${uid}-blur-s)`}
                  />

                  {/* брови */}
                  <g
                    stroke={mix(tone.edge, "#2a1206", 0.45)}
                    strokeLinecap="round"
                    fill="none"
                    opacity={sad ? 0.46 : 0.3}
                  >
                    <path
                      d={
                        sad
                          ? `M${round(-eyeDX - eyeR * 1.25)} ${round(eyeDY - eyeR * 1.9)} q${round(eyeR * 0.9)} ${round(
                              eyeR * 0.55,
                            )} ${round(eyeR * 1.9)} ${round(eyeR * 0.1)}`
                          : `M${round(-eyeDX - eyeR * 1.3)} ${round(eyeDY - eyeR * 1.6)} q${round(eyeR * 0.9)} ${round(
                              -eyeR * 0.6,
                            )} ${round(eyeR * 1.9)} ${round(-eyeR * 0.15)}`
                      }
                      strokeWidth={round(eyeR * 0.22)}
                    />
                    <path
                      d={
                        sad
                          ? `M${round(eyeDX + eyeR * 1.25)} ${round(eyeDY - eyeR * 1.9)} q${round(-eyeR * 0.9)} ${round(
                              eyeR * 0.55,
                            )} ${round(-eyeR * 1.9)} ${round(eyeR * 0.1)}`
                          : `M${round(eyeDX + eyeR * 1.3)} ${round(eyeDY - eyeR * 1.6)} q${round(-eyeR * 0.9)} ${round(
                              -eyeR * 0.6,
                            )} ${round(-eyeR * 1.9)} ${round(-eyeR * 0.15)}`
                      }
                      strokeWidth={round(eyeR * 0.22)}
                    />
                  </g>

                  {/* румянец */}
                  <ellipse
                    cx={round(-(eyeDX + eyeR * 1.45))}
                    cy={round(eyeDY + eyeR * 1.55)}
                    rx={round(eyeR * 1.25)}
                    ry={round(eyeR * 0.7)}
                    fill={`url(#${uid}-blush)`}
                  />
                  <ellipse
                    cx={round(eyeDX + eyeR * 1.45)}
                    cy={round(eyeDY + eyeR * 1.55)}
                    rx={round(eyeR * 1.25)}
                    ry={round(eyeR * 0.7)}
                    fill={`url(#${uid}-blush)`}
                  />

                  <RealEye
                    x={-eyeDX}
                    y={eyeDY}
                    r={eyeR}
                    style={l.eyeStyle}
                    tone={tone}
                    uid={uid}
                    closed={sleeping || sad || l.eyeStyle === "sleepy"}
                    lidDelay={0}
                  />
                  <RealEye
                    x={eyeDX}
                    y={eyeDY}
                    r={eyeR}
                    style={l.eyeStyle}
                    tone={tone}
                    uid={uid}
                    closed={sleeping || sad || l.eyeStyle === "sleepy"}
                    lidDelay={0.18}
                  />

                  {/* рот */}
                  {happy && !sleeping ? (
                    <g>
                      <path
                        d={`M${round(-mouthW)} ${round(mouthY)} Q0 ${round(mouthY + mouthW * 0.95)} ${round(mouthW)} ${round(
                          mouthY,
                        )} Q0 ${round(mouthY - mouthW * 0.12)} ${round(-mouthW)} ${round(mouthY)} Z`}
                        fill="#5b2a1c"
                      />
                      <ellipse
                        cx="0"
                        cy={round(mouthY + mouthW * 0.42)}
                        rx={round(mouthW * 0.52)}
                        ry={round(mouthW * 0.3)}
                        fill="#d0697a"
                        opacity="0.75"
                      />
                      <path
                        d={`M${round(-mouthW * 0.86)} ${round(mouthY + 0.5)} Q0 ${round(mouthY + mouthW * 0.5)} ${round(
                          mouthW * 0.86,
                        )} ${round(mouthY + 0.5)}`}
                        fill="none"
                        stroke="#fff"
                        strokeWidth="1"
                        opacity="0.35"
                        strokeLinecap="round"
                      />
                    </g>
                  ) : sleeping ? null : sad ? (
                    <path
                      d={`M${round(-mouthW)} ${round(mouthY + mouthW * 0.5)} q${round(mouthW)} ${round(-mouthW * 0.7)} ${round(
                        mouthW * 2,
                      )} 0`}
                      fill="none"
                      stroke="#4a2410"
                      strokeWidth={round(Math.max(1.4, mouthW * 0.22))}
                      strokeLinecap="round"
                      opacity="0.85"
                    />
                  ) : (
                    <path
                      d={`M${round(-mouthW)} ${round(mouthY)} q${round(mouthW)} ${round(mouthW * 0.6)} ${round(mouthW * 2)} 0`}
                      fill="none"
                      stroke="#4a2410"
                      strokeWidth={round(Math.max(1.3, mouthW * 0.2))}
                      strokeLinecap="round"
                      opacity="0.8"
                    />
                  )}

                  {/* младенческий росток */}
                  {baby && (
                    <g>
                      <path
                        d={`M0 ${round(-pry * 0.92)} q-3 ${round(-pry * 0.3)} 0 ${round(-pry * 0.44)}`}
                        fill="none"
                        stroke="#5f8f3e"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M0 ${round(-pry * 1.3)} C${round(-prx * 0.16)} ${round(-pry * 1.4)} ${round(-prx * 0.2)} ${round(-pry * 1.72)} ${round(
                          -prx * 0.18,
                        )} ${round(-pry * 1.9)} C${round(-prx * 0.08)} ${round(-pry * 1.84)} 0 ${round(-pry * 1.56)} 0 ${round(-pry * 1.3)} Z`}
                        fill="#7cb342"
                      />
                      <path
                        d={`M0 ${round(-pry * 1.34)} C${round(prx * 0.14)} ${round(-pry * 1.46)} ${round(prx * 0.2)} ${round(-pry * 1.78)} ${round(
                          prx * 0.19,
                        )} ${round(-pry * 1.96)} C${round(prx * 0.09)} ${round(-pry * 1.9)} ${round(prx * 0.01)} ${round(-pry * 1.6)} 0 ${round(
                          -pry * 1.34,
                        )} Z`}
                        fill="#9bd15f"
                      />
                    </g>
                  )}

                  <RealAccessory kind={accessory} uid={uid} prx={prx} pry={pry} eyeDX={eyeDX} eyeR={eyeR} />

                  {/* мифическая корона */}
                  {mythic && accessory !== "hat" && (
                    <g transform={`translate(0 ${round(-crownLift)}) scale(${round(crownScale)})`}>
                      <path
                        d="M-24 4 L-24 -16 L-10 -5 L0 -24 L10 -5 L24 -16 L24 4 Z"
                        fill={`url(#${uid}-gold)`}
                        stroke="#a9740f"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                      <path d="M-24 4 H24" stroke="#a9740f" strokeWidth="1.2" opacity="0.6" />
                      <circle cx="-12" cy="-4" r="2.6" fill="#ff5a2c" />
                      <circle cx="0" cy="-10.5" r="3" fill="#9146ff" />
                      <circle cx="12" cy="-4" r="2.6" fill="#3fc978" />
                      <circle cx="-10" cy="-14" r="1" fill="#fff" opacity="0.9" />
                    </g>
                  )}

                  {/* влажный блик по верхней кромке и стеклянный отблеск */}
                  <path
                    d={arcPath(prx * 0.96, pry * 0.94, 196, 300)}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2.2"
                    opacity="0.34"
                    strokeLinecap="round"
                    filter={`url(#${uid}-blur-s)`}
                  />
                  <ellipse
                    cx={round(-prx * 0.36)}
                    cy={round(-pry * 0.5)}
                    rx={round(prx * 0.34)}
                    ry={round(pry * 0.34)}
                    fill="#ffffff"
                    opacity="0.42"
                    filter={`url(#${uid}-blur-m)`}
                    transform={`rotate(-14 ${round(-prx * 0.36)} ${round(-pry * 0.5)})`}
                  />
                  <ellipse
                    cx={round(-prx * 0.52)}
                    cy={round(-pry * 0.66)}
                    rx={round(prx * 0.13)}
                    ry={round(pry * 0.14)}
                    fill="#ffffff"
                    opacity="0.75"
                    filter={`url(#${uid}-blur-s)`}
                  />
                  <ellipse
                    cx={round(prx * 0.3)}
                    cy={round(-pry * 0.5)}
                    rx={round(prx * 0.18)}
                    ry={round(pry * 0.16)}
                    fill="#fffaf0"
                    opacity="0.3"
                    filter={`url(#${uid}-blur-m)`}
                  />
                  <ellipse
                    cx={round(prx * 0.62)}
                    cy={round(pry * 0.34)}
                    rx={round(prx * 0.08)}
                    ry={round(pry * 0.1)}
                    fill="#fff8e3"
                    opacity="0.35"
                    filter={`url(#${uid}-blur-s)`}
                  />
                </g>
              </g>
            </g>
          </g>
        )}

        {/* ---------- этикетка ---------- */}
        <g transform={`rotate(-1.4 ${cx} ${labelY + labelH / 2})`}>
          <rect
            x={labelX + 2}
            y={labelY + 3}
            width={labelW}
            height={labelH}
            rx="10"
            fill="#3a1e0d"
            opacity="0.18"
            filter={`url(#${uid}-blur-s)`}
          />
          <rect
            x={labelX}
            y={labelY}
            width={labelW}
            height={labelH}
            rx="10"
            fill={`url(#${uid}-paper)`}
            stroke="#d8c197"
            strokeWidth="1.2"
          />
          <rect
            x={labelX + 5}
            y={labelY + 5}
            width={labelW - 10}
            height={labelH - 10}
            rx="7"
            fill="none"
            stroke="#dccaa4"
            strokeWidth="0.9"
            strokeDasharray="3 3"
          />
          <text
            x={cx}
            y={labelY + 26}
            textAnchor="middle"
            style={{ fontFamily: "var(--font-display)" }}
            fontSize="12.5"
            fontWeight="800"
            fill="#572e13"
          >
            {safeName}
          </text>
          <text
            x={cx}
            y={labelY + 42}
            textAnchor="middle"
            style={{ fontFamily: "var(--font-sans)" }}
            fontSize="8.5"
            fontWeight="800"
            letterSpacing="1.4"
            fill="#975316"
          >
            {teaLabel.toUpperCase()}
          </text>
          <text
            x={cx}
            y={labelY + 54}
            textAnchor="middle"
            style={{ fontFamily: "var(--font-sans)" }}
            fontSize="7.5"
            fontWeight="700"
            letterSpacing="1"
            fill="#ad8a5c"
          >
            {stageInfo.emoji} {stageInfo.label.toUpperCase()}
          </text>
          {l.tagline && (
            <text
              x={cx}
              y={labelY + 68}
              textAnchor="middle"
              style={{ fontFamily: "var(--font-sans)" }}
              fontSize="7"
              fontWeight="700"
              fontStyle="italic"
              fill="#8a6438"
            >
              {l.tagline.length > 30 ? `${l.tagline.slice(0, 29)}…` : l.tagline}
            </text>
          )}
          <path
            d={`M${labelX + 10} ${labelY + labelH - 9} q${labelW * 0.3} -3 ${labelW - 20} 0`}
            fill="none"
            stroke="#e3d3ae"
            strokeWidth="0.8"
            opacity="0.7"
          />
        </g>
      </g>

      {/* ---------- контровой свет по правой кромке ---------- */}
      <g clipPath={`url(#${uid}-clip)`} pointerEvents="none">
        <rect
          x={shape.x + shape.w - 22}
          y={shape.y + 10}
          width="20"
          height={shape.h - 20}
          rx="10"
          fill="#fff4d6"
          opacity="0.3"
          filter={`url(#${uid}-blur-m)`}
        />
        <rect
          x={shape.x + shape.w - 9}
          y={shape.y + 26}
          width="3"
          height={shape.h * 0.5}
          rx="1.5"
          fill="#ffffff"
          opacity="0.5"
        />
        <rect
          x={shape.x + 4}
          y={shape.y + 26}
          width="4"
          height={shape.h * 0.42}
          rx="2"
          fill="#3a1e0d"
          opacity="0.18"
          filter={`url(#${uid}-blur-s)`}
        />
      </g>

      {/* каустика на столе — свет, прошедший сквозь банку */}
      <ellipse
        cx={cx + shape.w * 0.16}
        cy={bottom + 6}
        rx={shape.w * 0.2}
        ry="4.5"
        fill="#ffdf9e"
        opacity="0.16"
        filter={`url(#${uid}-blur-m)`}
      />

      {/* ---------- переднее стекло ---------- */}
      <g clipPath={`url(#${uid}-clip)`} pointerEvents="none">
        <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} fill={`url(#${uid}-glassfront)`} />

        {/* движущийся блик по стеклу */}
        <g className="glass-sweep">
          <rect
            x={shape.x - 40}
            y={shape.y - 60}
            width="34"
            height={shape.h + 120}
            fill={`url(#${uid}-sweep)`}
            transform={`rotate(9 ${shape.x} ${shape.y})`}
          />
        </g>

        {/* широкий и узкий блики слева */}
        <rect
          x={shape.x + 13}
          y={shape.y + 18}
          width="17"
          height={shape.h * 0.8}
          rx="8.5"
          fill="#ffffff"
          opacity="0.16"
          filter={`url(#${uid}-blur-m)`}
        />
        <rect
          x={shape.x + 18}
          y={shape.y + 26}
          width="5"
          height={shape.h * 0.24}
          rx="2.5"
          fill="#ffffff"
          opacity="0.4"
        />
        <rect
          x={shape.x + 18}
          y={shape.y + shape.h * 0.58}
          width="4"
          height={shape.h * 0.16}
          rx="2"
          fill="#ffffff"
          opacity="0.22"
        />

        {/* правая кромка */}
        <rect
          x={shape.x + shape.w - 16}
          y={shape.y + 24}
          width="6"
          height={shape.h * 0.74}
          rx="3"
          fill="#ffffff"
          opacity="0.14"
        />
        {[0.3, 0.52].map((k) => (
          <line
            key={k}
            x1={shape.x + shape.w - 24}
            y1={shape.y + shape.h * k}
            x2={shape.x + shape.w - 14}
            y2={shape.y + shape.h * k - 3}
            stroke="#ffffff"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.16"
          />
        ))}

        {/* конденсат */}
        <g>
          {DROPS.map((d, i) => (
            <g key={`drop-${i}`} opacity={0.55 - (i % 3) * 0.1}>
              <ellipse
                cx={cx + d.ox * shape.w}
                cy={shape.y + shape.h * d.oy}
                rx={d.r}
                ry={d.r * 1.25}
                fill="#ffffff"
                opacity="0.32"
              />
              <ellipse
                cx={cx + d.ox * shape.w - d.r * 0.3}
                cy={shape.y + shape.h * d.oy - d.r * 0.4}
                rx={d.r * 0.28}
                ry={d.r * 0.34}
                fill="#ffffff"
                opacity="0.75"
              />
            </g>
          ))}
          <g className="droplet-slide">
            <ellipse
              cx={shape.x + shape.w * 0.72}
              cy={shape.y + shape.h * 0.34}
              rx="2.6"
              ry="3.4"
              fill="#ffffff"
              opacity="0.4"
            />
          </g>
        </g>

        {/* пыль и отпечатки */}
        {dirty && (
          <g opacity={0.2 + filth * 0.35}>
            <ellipse
              cx={shape.x + shape.w * 0.62}
              cy={shape.y + shape.h * 0.5}
              rx="22"
              ry="30"
              fill="#d8c39a"
              opacity="0.5"
              filter={`url(#${uid}-blur-m)`}
            />
            <ellipse
              cx={shape.x + shape.w * 0.3}
              cy={shape.y + shape.h * 0.3}
              rx="16"
              ry="22"
              fill="#cdb98e"
              opacity="0.4"
              filter={`url(#${uid}-blur-m)`}
            />
            {[0.12, 0.38, 0.58, 0.8, 0.9].map((k, i) => (
              <circle
                key={`dust-${i}`}
                cx={shape.x + shape.w * k}
                cy={shape.y + 26 + i * 24}
                r={1.4 + (i % 2)}
                fill="#b9a074"
              />
            ))}
          </g>
        )}

        {/* пересыхание: старая линия чая и трещины */}
        {dryJar && (
          <g>
            <path
              d={`M${shape.x + 3} ${teaY + 34} q${shape.w * 0.5} 10 ${shape.w - 6} 0`}
              fill="none"
              stroke={mix(liquidColor, "#2a1206", 0.4)}
              strokeWidth="3"
              opacity="0.35"
              strokeLinecap="round"
            />
            <g
              className="dry-crack"
              stroke="#ffffff"
              strokeWidth="1.1"
              fill="none"
              strokeLinecap="round"
              opacity="0.45"
            >
              {/* просевшая кромка чая — видно, что жидкости стало меньше */}
              <path
                d={`M${shape.x + 4} ${teaY + (bottom - teaY) * 0.42} q${shape.w * 0.25} 7 ${shape.w * 0.5} 0 q${shape.w * 0.25} -7 ${shape.w * 0.5} 0`}
                opacity="0.55"
              />
              <path d={`M${shape.x + shape.w * 0.24} ${teaY + (bottom - teaY) * 0.62} l10 -16 l-6 -13`} />
              <path d={`M${shape.x + shape.w * 0.72} ${teaY + (bottom - teaY) * 0.54} l-11 -13 l4 -12`} />
              <path d={`M${cx - 4} ${teaY + (bottom - teaY) * 0.8} l7 -12 l-4 -9`} />
            </g>
          </g>
        )}

        {/* нижнее стекло — толщина дна */}
        <ellipse
          cx={cx}
          cy={bottom - 5}
          rx={shape.w / 2 - 10}
          ry="10"
          fill="#ffffff"
          opacity="0.1"
          filter={`url(#${uid}-blur-s)`}
        />
        <path
          d={`M${shape.x + 8} ${bottom - 3} q${shape.w / 2 - 8} 14 ${shape.w - 16} 0`}
          fill="none"
          stroke="#ffffff"
          strokeWidth="2"
          opacity="0.28"
        />
      </g>

      {/* ---------- контур банки ---------- */}
      {shape.path ? (
        <path d={shape.path} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.6" strokeLinejoin="round" />
      ) : (
        <rect
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          rx={shape.rx}
          fill="none"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="2.6"
        />
      )}
      <ellipse
        cx={cx}
        cy={shape.y + 5}
        rx={Math.max(8, clothW / 2)}
        ry="8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2"
        opacity="0.35"
      />

      {/* ---------- ткань на горле ---------- */}
      <g>
        {/* контактная тень от ткани на стекле */}
        <path
          d={`M${clothX + 4} ${clothTop + 22} q${shape.w / 2} 10 ${clothW - 8} 0`}
          fill="none"
          stroke="#3a1e0d"
          strokeWidth="4"
          opacity="0.16"
          filter={`url(#${uid}-blur-s)`}
        />

        <path d={clothPath} fill={`url(#${uid}-cloth)`} stroke="#d3bc94" strokeWidth="1.2" />

        {/* переплетение и складки — только внутри ткани */}
        <g clipPath={`url(#${uid}-clothclip)`}>
          <g stroke="#c2a87e" strokeWidth="0.6" opacity="0.16">
            {[0.12, 0.28, 0.44, 0.6, 0.76, 0.92].map((k) => (
              <line
                key={`wv-v-${k}`}
                x1={clothX + clothW * k}
                y1={clothTop - 16}
                x2={clothX + clothW * k - 5}
                y2={clothTop + 34}
              />
            ))}
          </g>
          {/* складки */}
          <g fill="none" stroke="#b89c72" strokeWidth="1.6" opacity="0.32" strokeLinecap="round">
            <path d={`M${clothX + 20} ${clothTop - 10} q${shape.w * 0.1} 18 ${shape.w * 0.04} 34`} />
            <path d={`M${cx + 6} ${clothTop - 14} q${shape.w * 0.06} 20 ${shape.w * 0.02} 38`} />
            <path d={`M${clothX + clothW - 26} ${clothTop - 8} q${-shape.w * 0.06} 18 ${-shape.w * 0.02} 32`} />
          </g>
          {/* блик сверху */}
          <ellipse
            cx={cx - shape.w * 0.16}
            cy={clothTop - 4}
            rx={shape.w * 0.24}
            ry="7"
            fill="#fffaf0"
            opacity="0.35"
            filter={`url(#${uid}-blur-s)`}
          />
          {/* затенение у подола */}
          <rect
            x={clothX - 10}
            y={clothTop + 12}
            width={clothW + 20}
            height="18"
            fill="#a98c62"
            opacity="0.28"
            filter={`url(#${uid}-blur-s)`}
          />
        </g>

        <g clipPath={`url(#${uid}-clothclip)`}>
          {/* подол со строчкой */}
          <path
            d={`M${clothX + 2} ${clothTop + 14} q${shape.w * 0.1} 7 ${shape.w * 0.22} 1 q${shape.w * 0.1} 5 ${shape.w * 0.22} -1 q${shape.w * 0.1} 5 ${
              shape.w * 0.22
            } 0 q${shape.w * 0.1} 6 ${shape.w * 0.24} -1`}
            fill="none"
            stroke="#c9b088"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.65"
          />

          {/* резинка, которой ткань держится на банке */}
          <path
            d={`M${clothX + 3} ${clothTop + 11} q${clothW / 2 - 6} 12 ${clothW - 16} 0`}
            fill="none"
            stroke="#9c6a4a"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d={`M${clothX + 3} ${clothTop + 12} q${clothW / 2 - 6} 12 ${clothW - 16} 0`}
            fill="none"
            stroke="#c99b74"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.5"
          />

          {/* узелок ткани сбоку */}
          <g transform={`translate(${clothX + clothW * 0.82} ${clothTop + 16})`}>
            <path d="M0 0 C-10 -7 -12 7 0 4 C10 7 11 -7 0 0 Z" fill="#e6d3ae" stroke="#c2a87e" strokeWidth="0.9" />
            <circle cx="0" cy="2.4" r="2.6" fill="#d9c49c" stroke="#c2a87e" strokeWidth="0.7" />
          </g>
        </g>
      </g>

      {/* ---------- сон ---------- */}
      {sleeping && (
        <g fill="#ffe9c2" opacity="0.85" style={{ fontFamily: "var(--font-display)" }} fontWeight="800">
          <text
            x={cx + shape.w * 0.28}
            y={shape.y + shape.h * 0.24}
            fontSize="15"
            className="zzz"
            style={{ animationDelay: "0s" }}
          >
            z
          </text>
          <text
            x={cx + shape.w * 0.36}
            y={shape.y + shape.h * 0.18}
            fontSize="11"
            className="zzz"
            style={{ animationDelay: "0.9s" }}
          >
            z
          </text>
          <text
            x={cx + shape.w * 0.43}
            y={shape.y + shape.h * 0.13}
            fontSize="8.5"
            className="zzz"
            style={{ animationDelay: "1.8s" }}
          >
            z
          </text>
        </g>
      )}
    </svg>
  );
}
