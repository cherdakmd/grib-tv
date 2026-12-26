"use client";

import { useEffect, useId, useRef } from "react";
import {
  ACCESSORIES,
  JAR_SHAPES,
  MUTATION_PALETTE,
  SCOBY_TONES,
  TEA_TYPES,
  clamp,
  cn,
  normalizeLook,
  stageMeta,
  type MushroomLook,
} from "@/lib/game";
import TankFx, { type FxGeo } from "./tank/TankFx";
import type { TankFxEvent } from "./tank/fx-kinds";
import { CX, K, getJar } from "./tank/geometry";
import { blobPath, f, hashStr, mix, rgba, rng, strandPath } from "./tank/utils";

// ===========================================================================
// MushroomTank — чайный гриб в стеклянной банке, нарисованный процедурно:
//  • стекло с толстым дном, ободком и бликами, янтарный настой с глубиной цвета;
//  • слоистый SCOBY с рельефной кожицей: растёт от тонкой плёнки до массивного
//    «блина» на всю ширину банки, слои копятся с возрастом;
//  • тянущиеся вниз дрожжевые нити, осадок, взвесь, пузырьки CO₂ (canvas);
//  • болезни (плесень, кислинка, пересыхание), сон, грязное стекло, мутации;
//  • реакции на действия зрителей: налив чая, сахар, сердечки, тряска и др.
// Один и тот же компонент — в симуляторе, коллекции, студии и OBS-оверлее.
// ===========================================================================

export type MushroomTankProps = {
  name: string;
  teaType: string;
  liquidColor: string;
  growth: number;
  happiness: number;
  stage: string;
  mutation: number;
  look?: Partial<MushroomLook> | null;
  className?: string;
  /** Тамагочи-слой: уровень чая, чистота, сон, вылупление. */
  volumeMl?: number;
  cleanliness?: number;
  sleeping?: boolean;
  hatchProgress?: number;
  ageDays?: number;
  /** Болезни: mold | sour | dry — рисуем признаки прямо на банке. */
  ailments?: string[];
  /** Бодрость брожения 0..100 — задаёт, как бурно пузырится банка. */
  fermentation?: number;
  /** Последнее действие зрителя — запускает анимацию-реакцию. */
  fx?: TankFxEvent | null;
  /** Облегчённый режим (сетки/превью): без canvas-анимации. */
  lite?: boolean;
};

function Star({ cx, cy, r, fill, opacity = 1 }: { cx: number; cy: number; r: number; fill: string; opacity?: number }) {
  const inner = r * 0.42;
  const points: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : inner;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return <polygon points={points.join(" ")} fill={fill} opacity={opacity} />;
}

// Глаза — блестящие «бусинки», вросшие в студенистую кожицу.
function Eyes({ style, happy, sleeping, ink }: { style: string; happy: boolean; sleeping: boolean; ink: string }) {
  if (style === "none") return null;
  if (sleeping || style === "sleepy") {
    return (
      <g stroke={ink} strokeWidth="2.6" fill="none" strokeLinecap="round" opacity="0.85">
        <path d="M-27 -2 q7 6 14 0" />
        <path d="M13 -2 q7 6 14 0" />
      </g>
    );
  }
  if (style === "heart") {
    return (
      <g fill="#D94866">
        <path d="M-20 2 C-28 -6 -22 -14 -20 -12 C-18 -14 -12 -6 -20 2 Z" transform="translate(-2 -2) scale(1.25)" />
        <path d="M20 2 C12 -6 18 -14 20 -12 C22 -14 28 -6 20 2 Z" transform="translate(2 -2) scale(1.25)" />
      </g>
    );
  }
  if (style === "star") {
    return (
      <g>
        <Star cx={-20} cy={-4} r={7.5} fill="#ffd166" />
        <Star cx={20} cy={-4} r={7.5} fill="#ffd166" />
        <Star cx={-20} cy={-4} r={3.2} fill="#fff4c4" />
        <Star cx={20} cy={-4} r={3.2} fill="#fff4c4" />
      </g>
    );
  }
  const big = style === "sparkle" ? 6.3 : happy ? 5.4 : 4.7;
  return (
    <g>
      {[-20, 20].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={-3.4} rx={big} ry={big + 0.8} fill={ink} />
          <circle cx={x + 1.9} cy={-6.4} r={big * 0.38} fill="#FFFFFF" opacity="0.95" />
          <circle cx={x - 2} cy={-0.6} r={big * 0.17} fill="#FFFFFF" opacity="0.6" />
        </g>
      ))}
      {style === "sparkle" && (
        <g fill="#fff">
          <circle cx="-23.5" cy="-7.4" r="1.1" />
          <circle cx="16.5" cy="-7.4" r="1.1" />
        </g>
      )}
    </g>
  );
}

function Accessory({ kind }: { kind: string }) {
  switch (kind) {
    case "glasses":
      return (
        <g fill="rgba(255,255,255,0.12)" stroke="#6B4A22" strokeWidth="2.4">
          <circle cx="-20" cy="-4" r="11.5" />
          <circle cx="20" cy="-4" r="11.5" />
          <path d="M-8.5 -4 h17" fill="none" />
          <path d="M-31.5 -5 l-9 -3" fill="none" strokeLinecap="round" />
          <path d="M31.5 -5 l9 -3" fill="none" strokeLinecap="round" />
          <path d="M-27 -10 q4 -4 9 -3" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
    case "bow":
      return (
        <g transform="translate(-46 -28)">
          <path d="M0 0 C-16 -10 -18 8 0 4 Z" fill="#FF7FA8" stroke="#C0446E" strokeWidth="1.6" />
          <path d="M0 0 C16 -10 18 8 0 4 Z" fill="#FF7FA8" stroke="#C0446E" strokeWidth="1.6" />
          <circle cx="0" cy="2" r="4" fill="#E85C88" stroke="#C0446E" strokeWidth="1.4" />
        </g>
      );
    case "hat":
      return (
        <g transform="translate(-4 -30)">
          <rect x="-24" y="-26" width="48" height="24" rx="4" fill="#3A2A4A" stroke="#241A30" strokeWidth="2" />
          <rect x="-24" y="-12" width="48" height="7" fill="#D94866" />
          <rect x="-34" y="-4" width="68" height="8" rx="4" fill="#241A30" />
          <path d="M-19 -23 v14" stroke="rgba(255,255,255,0.28)" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case "flower":
      return (
        <g transform="translate(44 -30)">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="0" cy="-7" rx="4.4" ry="7" fill="#FFB3C8" transform={`rotate(${angle})`} />
          ))}
          <circle cx="0" cy="0" r="4.2" fill="#FFD166" stroke="#D8A22E" strokeWidth="1.2" />
        </g>
      );
    case "cap":
      return (
        <g transform="translate(0 -32)">
          <path d="M-34 2 C-34 -22 34 -22 34 2 Z" fill="#4E7FE0" stroke="#2F5AAE" strokeWidth="2" />
          <path d="M6 2 C38 0 46 4 46 8 C30 12 10 10 6 2 Z" fill="#3D6ACC" stroke="#2F5AAE" strokeWidth="2" />
          <circle cx="0" cy="-12" r="3.4" fill="#DCE8FF" />
        </g>
      );
    default:
      return null;
  }
}

export default function MushroomTank({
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
  fermentation = 55,
  fx = null,
  lite = false,
}: MushroomTankProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const U = (n: string) => `url(#${uid}${n})`;
  const I = (n: string) => `${uid}${n}`;
  const rootRef = useRef<HTMLDivElement>(null);

  // Тряска банки целиком — CSS-анимацией, перезапускаемой на каждое событие.
  const fxNonce = fx?.nonce ?? 0;
  const fxCode = fx?.code;
  useEffect(() => {
    if (fxCode !== "shake" || Date.now() - fxNonce > 4000) return;
    const el = rootRef.current;
    if (!el) return;
    el.classList.remove("tk-shake");
    void el.offsetWidth;
    el.classList.add("tk-shake");
    const t = setTimeout(() => el.classList.remove("tk-shake"), 1000);
    return () => clearTimeout(t);
  }, [fxNonce, fxCode]);

  const l = normalizeLook(look);
  const jar = getJar(l.jarShape);
  const tone = SCOBY_TONES[l.scobyTone] ?? SCOBY_TONES.cream;
  const tea = TEA_TYPES[teaType] ?? TEA_TYPES.black;

  const g = clamp(growth, 0, 100) / 100;
  const hap = clamp(happiness, 0, 100);
  const happy = hap >= 66;
  const sad = hap < 38;
  const elder = stage === "elder" || ageDays >= 14;
  const old = ageDays >= 4 && !elder;
  const mythic = stage === "mythic" || growth >= 90;
  const spore = stage === "spore" && hatchProgress < 1;
  const filth = clamp(1 - clamp(cleanliness, 0, 100) / 60, 0, 1);
  const moldy = ailments.includes("mold");
  const sour = ailments.includes("sour");
  const dryJar = ailments.includes("dry");
  const mutated = mutation > 0;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);
  const teaLabel = tea.label;
  const safeName = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  const seed = hashStr(`${name}|${l.scobyTone}|${l.pattern}`);

  // ---- палитра -------------------------------------------------------------------
  let base = liquidColor || tea.liquid;
  if (sour) base = mix(base, "#d9c25a", 0.32);
  const rich = mix(base, "#8a3a0a", 0.2);
  const liqLight = mix(rich, "#ffd98a", 0.42);
  const liqDark = mix(rich, "#2a0e02", 0.6);
  const aged = elder ? 0.26 : old ? 0.12 : 0;
  const grey = sad ? 0.22 : 0;
  const nat = (c: string, toward: string, k: number) => mix(mix(mix(c, "#d9b77a", 0.16), toward, aged * k), "#8f8068", grey);
  const tLight = nat(tone.light, "#caa772", 0.8);
  const tMid = nat(tone.mid, "#b58b52", 1);
  const tDark = nat(tone.dark, "#8a5f30", 1);
  const tEdge = tone.edge;

  // ---- геометрия жидкости и SCOBY --------------------------------------------------
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const L = jar.liquidY(fill);
  const hwL = jar.hwIn(L);
  const Rmax = hwL - 2.6;
  const frac = spore ? 0.12 : 0.3 + 0.7 * Math.pow(g, 0.72);
  const R = Rmax * frac;
  const ry = R * K;
  const T = spore ? 0 : 6 + 44 * Math.pow(g, 0.85);
  const yTop = L - 1.5 - Math.min(5, T * 0.1);
  const yBot = yTop + T;
  const hasFace = !spore && T >= 14 && l.eyeStyle !== "none";
  const fs = clamp(T / 40, 0.5, 1) * Math.min(1, R / 64);
  const faceY = yTop + ry + T * 0.5;
  const fa = clamp(R / 85, 0.4, 0.95);
  const topAcc = ["hat", "cap", "bow", "flower"].includes(l.accessory);
  const crown = mythic && l.accessory === "none" && !spore;
  const hwMax = Math.max(jar.rimRx, jar.base);

  const layerCount = spore ? 0 : clamp(1 + Math.floor(g * 6), 1, 7);
  const lt = T / Math.max(1, layerCount);
  const layers = Array.from({ length: layerCount }, (_, i) => {
    const rr = rng(seed + i * 977);
    const Ri = R * (i === 0 ? 1 : 0.925 + rr() * 0.085);
    const y = yTop + i * lt;
    const dep = layerCount > 1 ? i / (layerCount - 1) : 0;
    const rI = Ri * K;
    return {
      key: i,
      color: mix(mix(mix(tMid, tDark, dep * 0.7), "#8a5a26", dep * 0.3), liqDark, 0.2 + dep * 0.34),
      d: `M${f(CX - Ri)} ${f(y)}A${f(Ri)} ${f(rI)} 0 0 0 ${f(CX + Ri)} ${f(y)}L${f(CX + Ri)} ${f(y + lt)}A${f(Ri)} ${f(rI)} 0 0 1 ${f(CX - Ri)} ${f(y + lt)}Z`,
      crease: `M${f(CX - Ri)} ${f(y + lt)}A${f(Ri)} ${f(rI)} 0 0 0 ${f(CX + Ri)} ${f(y + lt)}`,
      hi: `M${f(CX - Ri + 3)} ${f(y + 1.2)}A${f(Ri - 3)} ${f(rI - 0.6)} 0 0 0 ${f(CX + Ri - 3)} ${f(y + 1.2)}`,
      last: i === layerCount - 1,
    };
  });

  // дрожжевые нити
  const strandN = spore ? 0 : Math.round(clamp(3 + g * 13 + (sour ? 4 : 0) + filth * 4, 0, 22));
  const strands = Array.from({ length: strandN }, (_, i) => {
    const rr = rng(seed + 5000 + i * 131);
    const dx = (rr() * 2 - 1) * R * 0.86;
    const front = i % 3 !== 0;
    const edgeY = yBot + K * Math.sqrt(Math.max(0, R * R - dx * dx));
    const y0 = front ? edgeY - 1.5 : yBot - 2;
    const len = Math.max(10, Math.min(jar.innerBottom - 12 - y0, (18 + rr() * 70) * (0.45 + g * 0.85)));
    const w0 = 2.4 + rr() * 3.6 + g * 1.6;
    const sway = 4.2 + rr() * 3.4;
    const delay = -rr() * 6;
    const endX = CX + dx;
    return {
      i,
      front,
      d: strandPath(CX + dx, y0, len, w0, rr),
      sway,
      delay,
      bead: rr() > 0.45 ? { x: endX + (rr() * 2 - 1) * 4, y: y0 + len * (0.55 + rr() * 0.35), r: 1.4 + rr() * 2.2 } : null,
    };
  });

  // осадок на дне
  const sedAmt = clamp(0.22 + ageDays * 0.015 + filth * 0.6 + (sour ? 0.2 : 0), 0.1, 1);
  const sedHw = jar.hwIn(jar.innerBottom - 5) + 1;
  const sed = (() => {
    const rr = rng(seed + 31337);
    const N = 26;
    const pts: string[] = [];
    for (let i = 0; i <= N; i += 1) {
      const t = i / N;
      const x = CX - sedHw + 2 * sedHw * t;
      const h = (3 + 11 * sedAmt) * (0.5 + 0.5 * rr()) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.02, t))), 0.45);
      pts.push(`${f(x)} ${f(jar.innerBottom - h)}`);
    }
    return `M${f(CX - sedHw)} ${f(jar.innerBottom + 2)}L${pts.join("L")}L${f(CX + sedHw)} ${f(jar.innerBottom + 2)}Z`;
  })();

  // этикетка
  const labelH = l.tagline ? 48 : 38;
  const labelW = clamp(jar.hwIn(jar.innerBottom - labelH / 2 - 6) * 1.1, 80, 124);
  const labelX = CX - labelW / 2;
  const labelY = jar.innerBottom - 8 - labelH;
  const ink = "#2b1608";

  // ---- данные для canvas-слоя -----------------------------------------------------
  const geo: FxGeo = {
    cx: CX,
    surfaceY: L,
    surfaceRx: hwL,
    scobyR: spore ? 0 : R,
    scobyTop: yTop,
    scobyBottomAt: (x: number) => yBot + K * Math.sqrt(Math.max(0, R * R - (x - CX) * (x - CX))),
    hasScoby: !spore,
    innerBottom: jar.innerBottom,
    rimY: jar.rimY,
    hwIn: jar.hwIn,
    outline: jar.outline,
    liquid: base,
    accent,
    mutated,
    mythic,
  };
  const activity = clamp((clamp(fermentation, 0, 100) / 100) * 0.7 + (hap / 100) * 0.3, 0.1, 1) * (moldy ? 0.55 : 1);

  // верх SCOBY: нижняя точка носка для бликов
  const glassMid = (jar.rimY + jar.innerBottom) / 2;
  const rr0 = rng(seed + 77);
  const wrinkles = Array.from({ length: 5 }, (_, i) => blobPath(0, 0, R * (0.25 + i * 0.16), R * (0.25 + i * 0.16), rng(seed + 300 + i * 17), 0.13, 10));
  const pits = Array.from({ length: Math.round(8 + g * 14) }, () => {
    const a = rr0() * Math.PI * 2;
    const d = Math.sqrt(rr0()) * R * 0.86;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 1.1 + rr0() * 3 };
  });
  const stains = Array.from({ length: 3 }, () => {
    const a = rr0() * Math.PI * 2;
    const d = Math.sqrt(rr0()) * R * 0.6;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, rx: R * (0.14 + rr0() * 0.16), ry: R * (0.1 + rr0() * 0.1) };
  });
  const moldSpots = Array.from({ length: 5 }, (_, i) => {
    const rr = rng(seed + 900 + i * 7);
    const a = rr() * Math.PI * 2;
    const d = Math.sqrt(rr()) * R * 0.7;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: R * (0.1 + rr() * 0.13) };
  });
  const cracks = Array.from({ length: 6 }, (_, i) => {
    const rr = rng(seed + 1200 + i * 11);
    let x = (rr() * 2 - 1) * R * 0.7;
    let y = (rr() * 2 - 1) * R * 0.6;
    let d = `M${f(x)} ${f(y)}`;
    for (let s = 0; s < 4; s += 1) {
      x += (rr() * 2 - 1) * R * 0.16;
      y += (rr() * 2 - 1) * R * 0.14;
      d += `L${f(x)} ${f(y)}`;
    }
    return d;
  });
  const smudges = Array.from({ length: 6 }, (_, i) => {
    const rr = rng(seed + 2000 + i * 13);
    const y = jar.rimY + 30 + rr() * (jar.innerBottom - jar.rimY - 60);
    const hw = jar.hwIn(y) - 10;
    return { x: CX + (rr() * 2 - 1) * hw, y, rx: 6 + rr() * 14, ry: 3 + rr() * 6, rot: rr() * 60 - 30 };
  });
  const drops = Array.from({ length: 10 }, (_, i) => {
    const rr = rng(seed + 3000 + i * 19);
    const y = jar.rimY + 6 + rr() * 40;
    const hw = jar.hwIn(y) - 6;
    return { x: CX + (rr() * 2 - 1) * hw, y, r: 0.9 + rr() * 1.7 };
  });
  const foam = Array.from({ length: 12 }, (_, i) => {
    const rr = rng(seed + 4000 + i * 23);
    const a = Math.PI * (0.05 + rr() * 0.9);
    return { x: CX + Math.cos(a + Math.PI) * (hwL - 4 - rr() * 5), y: L + Math.sin(a) * (hwL * K - 1) * (0.7 + rr() * 0.3), r: 0.8 + rr() * 1.7 };
  });
  const wallBubbles = Array.from({ length: Math.round(5 + clamp(l.fizz, 1, 10) * 1.2) }, (_, i) => {
    const rr = rng(seed + 6000 + i * 29);
    const y = L + 14 + rr() * Math.max(10, jar.innerBottom - L - 40);
    const side = rr() < 0.5 ? -1 : 1;
    return { x: CX + side * (jar.hwIn(y) - 3.4 - rr() * 2), y, r: 0.8 + rr() * 1.8 };
  });
  const tideY = jar.liquidY(clamp(fill + 0.2 + (dryJar ? 0.08 : 0), 0, 1));
  const showTide = fill < 0.8 && (ageDays >= 2 || dryJar);

  const clipOutline = <path d={jar.outline} />;
  const rimOuter = `M${f(CX - jar.rimRx)} ${f(jar.rimY)}A${f(jar.rimRx)} ${f(jar.rimRy)} 0 0 0 ${f(CX + jar.rimRx)} ${f(jar.rimY)}A${f(jar.rimRx)} ${f(jar.rimRy)} 0 0 0 ${f(CX - jar.rimRx)} ${f(jar.rimY)}Z`;
  const rIn = jar.rimRx - 4.5;
  const rimInner = `M${f(CX - rIn)} ${f(jar.rimY)}A${f(rIn)} ${f(jar.rimRy - 0.9)} 0 0 0 ${f(CX + rIn)} ${f(jar.rimY)}A${f(rIn)} ${f(jar.rimRy - 0.9)} 0 0 0 ${f(CX - rIn)} ${f(jar.rimY)}Z`;

  const cyCoaster = jar.bottomY - K * jar.base * 0.78;
  const rxCoaster = hwMax + 28;
  const ryCoaster = rxCoaster * K * 0.88;

  const auraRx = Math.max(R * 1.25, 30);

  return (
    <div ref={rootRef} className={cn("tk-root relative", className)} style={{ aspectRatio: "320 / 400" }} data-stage={stage}>
      <svg
        viewBox="0 0 320 400"
        className="absolute inset-0 h-full w-full overflow-visible"
        role="img"
        aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, ${JAR_SHAPES[l.jarShape]?.label ?? "банка"}, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
      >
        <defs>
          <radialGradient id={I("glow")} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor={rgba(base, 0.42)} />
            <stop offset="0.6" stopColor={rgba(base, 0.12)} />
            <stop offset="1" stopColor={rgba(base, 0)} />
          </radialGradient>
          <radialGradient id={I("caustic")} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor={rgba(mix(base, "#ffd27a", 0.5), 0.75)} />
            <stop offset="0.55" stopColor={rgba(base, 0.28)} />
            <stop offset="1" stopColor={rgba(base, 0)} />
          </radialGradient>
          <linearGradient id={I("wood")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a8723a" />
            <stop offset="1" stopColor="#6a4220" />
          </linearGradient>
          <linearGradient id={I("liqV")} gradientUnits="userSpaceOnUse" x1="0" y1={f(L)} x2="0" y2={f(jar.innerBottom)}>
            <stop offset="0" stopColor={liqLight} stopOpacity="0.97" />
            <stop offset="0.18" stopColor={mix(liqLight, rich, 0.55)} stopOpacity="0.97" />
            <stop offset="0.55" stopColor={rich} stopOpacity="0.98" />
            <stop offset="1" stopColor={liqDark} stopOpacity="1" />
          </linearGradient>
          <linearGradient id={I("liqH")} gradientUnits="userSpaceOnUse" x1={f(CX - hwMax)} y1="0" x2={f(CX + hwMax)} y2="0">
            <stop offset="0" stopColor="#1a0800" stopOpacity="0.55" />
            <stop offset="0.14" stopColor="#1a0800" stopOpacity="0.14" />
            <stop offset="0.45" stopColor="#ffe0a0" stopOpacity="0.1" />
            <stop offset="0.62" stopColor="#ffe0a0" stopOpacity="0" />
            <stop offset="0.88" stopColor="#1a0800" stopOpacity="0.18" />
            <stop offset="1" stopColor="#1a0800" stopOpacity="0.58" />
          </linearGradient>
          <linearGradient id={I("surf")} gradientUnits="userSpaceOnUse" x1="0" y1={f(L - hwL * K)} x2="0" y2={f(L + hwL * K)}>
            <stop offset="0" stopColor={mix(liqLight, "#ffffff", 0.3)} stopOpacity="0.96" />
            <stop offset="0.55" stopColor={liqLight} stopOpacity="0.95" />
            <stop offset="1" stopColor={mix(liqLight, rich, 0.7)} stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id={I("shaft")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff2c8" stopOpacity="0.3" />
            <stop offset="1" stopColor="#fff2c8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={I("glassH")} gradientUnits="userSpaceOnUse" x1={f(CX - hwMax)} y1="0" x2={f(CX + hwMax)} y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id={I("hiL")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.7" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.4" />
          </linearGradient>
          <radialGradient id={I("scTop")} cx="46%" cy="42%" r="68%">
            <stop offset="0" stopColor={tLight} />
            <stop offset="0.6" stopColor={tMid} />
            <stop offset="1" stopColor={mix(tMid, tDark, 0.8)} />
          </radialGradient>
          <linearGradient id={I("scSide")} gradientUnits="userSpaceOnUse" x1={f(CX - R)} y1="0" x2={f(CX + R)} y2="0">
            <stop offset="0" stopColor="#28120a" stopOpacity="0.5" />
            <stop offset="0.12" stopColor="#28120a" stopOpacity="0.14" />
            <stop offset="0.36" stopColor="#fff8e6" stopOpacity="0.24" />
            <stop offset="0.64" stopColor="#fff8e6" stopOpacity="0.02" />
            <stop offset="0.88" stopColor="#28120a" stopOpacity="0.2" />
            <stop offset="1" stopColor="#28120a" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={I("strand")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3f1f08" stopOpacity="0.95" />
            <stop offset="0.55" stopColor="#6c3c14" stopOpacity="0.7" />
            <stop offset="1" stopColor="#8a5a22" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id={I("sed")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7a4518" stopOpacity="0.85" />
            <stop offset="1" stopColor="#2c1405" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={I("paper")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6e6c4" />
            <stop offset="1" stopColor="#e5cc9c" />
          </linearGradient>
          <radialGradient id={I("mold")} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#f4f8ee" stopOpacity="0.95" />
            <stop offset="0.5" stopColor="#a9cf9a" stopOpacity="0.9" />
            <stop offset="0.85" stopColor="#55855a" stopOpacity="0.6" />
            <stop offset="1" stopColor="#3f6a48" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={I("pit")} cx="40%" cy="38%" r="65%">
            <stop offset="0" stopColor="#5b3612" stopOpacity="0.1" />
            <stop offset="1" stopColor="#5b3612" stopOpacity="0.34" />
          </radialGradient>
          <radialGradient id={I("seed")} cx="38%" cy="34%" r="70%">
            <stop offset="0" stopColor="#fffaf0" />
            <stop offset="0.55" stopColor={tMid} />
            <stop offset="1" stopColor={rgba(tDark, 0.75)} />
          </radialGradient>
          <radialGradient id={I("aura")} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor={mutated ? rgba(accent, 0.55) : "rgba(255,214,110,0.55)"} />
            <stop offset="1" stopColor="rgba(255,214,110,0)" />
          </radialGradient>

          {/* органическая кожица SCOBY: неровный край + рельефное освещение */}
          <filter id={I("skin")} x="-8%" y="-40%" width="116%" height="180%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.022 0.06" numOctaves="2" seed="3" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="0.045 0.07" numOctaves="3" seed="8" result="n2" />
            <feGaussianBlur in="n2" stdDeviation="0.9" result="n2b" />
            <feDiffuseLighting in="n2b" surfaceScale="1.7" diffuseConstant="1.3" lightingColor="#fff4dc" result="lit">
              <feDistantLight azimuth="232" elevation="64" />
            </feDiffuseLighting>
            <feSpecularLighting in="n2b" surfaceScale="1.7" specularConstant="0.7" specularExponent="26" lightingColor="#fffaf0" result="spec">
              <feDistantLight azimuth="232" elevation="52" />
            </feSpecularLighting>
            <feComposite in="spec" in2="d" operator="in" result="specIn" />
            <feComposite in="d" in2="lit" operator="arithmetic" k1="1.04" k2="0" k3="0" k4="0" result="shaded" />
            <feComposite in="shaded" in2="specIn" operator="arithmetic" k1="0" k2="1" k3="0.3" k4="0" result="wet" />
            <feComposite in="wet" in2="d" operator="in" />
          </filter>
          <filter id={I("fuzz")} x="-30%" y="-30%" width="160%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="5" result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale="7" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="0.35" />
          </filter>
          <filter id={I("soft1")} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1" />
          </filter>
          <filter id={I("soft3")} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id={I("soft6")} x="-30%" y="-60%" width="160%" height="220%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id={I("grain")} x="0" y="0" width="1" height="1">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.5" numOctaves="3" seed="4" result="t" />
            <feColorMatrix in="t" type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0 0.03  0 0 0 -1.7 1.1" result="c" />
            <feComposite in="c" in2="SourceAlpha" operator="in" />
          </filter>
          <filter id={I("paperGrain")} x="0" y="0" width="1" height="1">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" result="t" />
            <feColorMatrix in="t" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.3  0 0 0 0 0.12  0 0 0 0.5 -0.12" result="c" />
            <feComposite in="c" in2="SourceAlpha" operator="in" />
          </filter>

          <clipPath id={I("clipIn")}>
            <path d={jar.inner} />
          </clipPath>
          <clipPath id={I("clipBody")}>
            <rect x="0" y={f(L)} width="320" height="400" />
          </clipPath>
          <clipPath id={I("clipTop")}>
            <ellipse cx={CX} cy={f(yTop)} rx={f(R)} ry={f(ry)} />
          </clipPath>
          <clipPath id={I("clipOut")}>{clipOutline}</clipPath>
        </defs>

        {/* ============ тёплое свечение и подставка ============ */}
        <ellipse cx={CX} cy={f(glassMid)} rx={f(hwMax * 1.7)} ry={f((jar.bottomY - jar.topY) * 0.62)} fill={U("glow")} />

        <g>
          <ellipse cx={CX} cy={f(cyCoaster + 12)} rx={f(rxCoaster + 6)} ry={f(ryCoaster + 3)} fill="rgba(0,0,0,0.38)" filter={U("soft6")} />
          <path
            d={`M${f(CX - rxCoaster)} ${f(cyCoaster)}v7a${f(rxCoaster)} ${f(ryCoaster)} 0 0 0 ${f(rxCoaster * 2)} 0v-7Z`}
            fill="#3f2410"
          />
          <ellipse cx={CX} cy={f(cyCoaster)} rx={f(rxCoaster)} ry={f(ryCoaster)} fill={U("wood")} />
          <ellipse cx={CX} cy={f(cyCoaster)} rx={f(rxCoaster)} ry={f(ryCoaster)} fill="#000" filter={U("grain")} opacity="0.55" />
          <ellipse cx={CX} cy={f(cyCoaster)} rx={f(rxCoaster - 1)} ry={f(ryCoaster - 0.6)} fill="none" stroke="rgba(255,226,170,0.38)" strokeWidth="1" />
          {/* янтарный отсвет от банки на подставке */}
          <ellipse cx={f(CX + hwMax * 0.18)} cy={f(cyCoaster + ryCoaster * 0.32)} rx={f(hwMax * 0.95)} ry={f(hwMax * 0.95 * K * 0.78)} fill={U("caustic")} />
        </g>

        {/* ============ задняя стенка и ободок ============ */}
        <path d={jar.outline} fill={U("glassH")} />
        <path
          d={`M${f(CX - jar.rimRx)} ${f(jar.rimY)}A${f(jar.rimRx)} ${f(jar.rimRy)} 0 0 1 ${f(CX + jar.rimRx)} ${f(jar.rimY)}`}
          fill="none"
          stroke="rgba(255,255,255,0.3)"
          strokeWidth="1.3"
        />

        {/* ============ жидкость ============ */}
        <g clipPath={U("clipIn")}>
          <g clipPath={U("clipBody")}>
            <rect x="0" y={f(L)} width="320" height="400" fill={U("liqV")} />
            {mutated && <rect x="0" y={f(L)} width="320" height="400" fill={rgba(accent, 0.13)} />}
            <rect x="0" y={f(L)} width="320" height="400" fill={U("liqH")} />
            {filth > 0.02 && <rect x="0" y={f(L)} width="320" height="400" fill={rgba("#7a5a30", filth * 0.2)} />}
            {/* луч света сквозь настой */}
            <polygon
              points={`${f(CX - hwMax * 0.92)},${f(L)} ${f(CX - hwMax * 0.3)},${f(L)} ${f(CX + hwMax * 0.2)},${f(jar.innerBottom)} ${f(CX - hwMax * 0.5)},${f(jar.innerBottom)}`}
              fill={U("shaft")}
              filter={U("soft3")}
              opacity="0.7"
            />
            <ellipse cx={f(CX + hwMax * 0.22)} cy={f(jar.innerBottom - 7)} rx={f(hwMax * 0.62)} ry="14" fill={U("caustic")} opacity="0.85" />
            <path d={sed} fill={U("sed")} filter={U("soft1")} />
            {[0, 1, 2].map((i) => {
              const rr = rng(seed + 8000 + i);
              return (
                <ellipse
                  key={i}
                  cx={f(CX + (rr() * 2 - 1) * hwMax * 0.6)}
                  cy={f(L + 30 + rr() * Math.max(10, jar.innerBottom - L - 60))}
                  rx={f(14 + rr() * 22)}
                  ry={f(5 + rr() * 8)}
                  fill={rgba("#6a3a12", 0.1 + filth * 0.12)}
                  filter={U("soft3")}
                />
              );
            })}
          </g>

          {/* поверхность настоя */}
          <ellipse cx={CX} cy={f(L)} rx={f(hwL)} ry={f(hwL * K)} fill={U("surf")} />
          <ellipse cx={CX} cy={f(L)} rx={f(hwL - 1)} ry={f(hwL * K - 0.6)} fill="none" stroke="rgba(255,240,200,0.55)" strokeWidth="1" />
          <ellipse cx={CX} cy={f(L + 0.8)} rx={f(hwL - 0.4)} ry={f(hwL * K)} fill="none" stroke="rgba(70,30,6,0.3)" strokeWidth="0.8" strokeDasharray="0 0" opacity="0.7" />
          {foam.map((b, i) => (
            <g key={i}>
              <circle cx={f(b.x)} cy={f(b.y)} r={f(b.r)} fill="rgba(255,244,214,0.22)" stroke="rgba(255,250,232,0.8)" strokeWidth="0.6" />
              <circle cx={f(b.x - b.r * 0.3)} cy={f(b.y - b.r * 0.3)} r={f(Math.max(0.35, b.r * 0.28))} fill="#fff" />
            </g>
          ))}

          {/* ===== зародыш (спора) ===== */}
          {spore && (
            <g>
              <ellipse
                cx={CX}
                cy={f(L)}
                rx={f(Rmax * (0.18 + 0.5 * hatchProgress))}
                ry={f(Rmax * (0.18 + 0.5 * hatchProgress) * K)}
                fill="rgba(255,248,228,0.22)"
                filter={U("soft3")}
              />
              <g className="tk-bob">
                <circle cx={CX} cy={f(L + 12)} r="20" fill="rgba(255,236,180,0.28)" filter={U("soft6")} className="tk-glow" />
                <ellipse cx={CX} cy={f(L + 12)} rx="10" ry="11" fill={U("seed")} />
                <ellipse cx={f(CX - 3.4)} cy={f(L + 8)} rx="3" ry="2" fill="rgba(255,255,255,0.8)" />
                <circle cx={f(CX + 5)} cy={f(L + 17)} r="1.6" fill="rgba(255,255,255,0.55)" />
              </g>
            </g>
          )}

          {/* ===== тень под блином, нити позади ===== */}
          {!spore && (
            <>
              <ellipse cx={CX} cy={f(yBot + ry * 0.8)} rx={f(R * 0.98)} ry={f(ry * 1.6)} fill="rgba(30,12,2,0.3)" filter={U("soft3")} />
              {strands
                .filter((s) => !s.front)
                .map((s) => (
                  <g key={s.i} className="tk-sway" style={{ animationDuration: `${s.sway}s`, animationDelay: `${s.delay}s` }}>
                    <path d={s.d} fill={U("strand")} opacity="0.9" />
                  </g>
                ))}
            </>
          )}
        </g>

        {/* ============ мифическое сияние ============ */}
        {(mythic || mutated) && !spore && (
          <ellipse
            cx={CX}
            cy={f(yTop + T * 0.4)}
            rx={f(auraRx * 1.15)}
            ry={f(auraRx * 0.42 + T)}
            fill={U("aura")}
            className="tk-glow"
          />
        )}

        {/* ============ SCOBY ============ */}
        {!spore && (
          <g clipPath={U("clipIn")}>
            <g className="tk-bob">
              <g filter={U("skin")}>
                {layers.map((ly) => (
                  <g key={ly.key}>
                    <path d={ly.d} fill={ly.color} />
                    <path d={ly.d} fill={U("scSide")} />
                    {ly.key > 0 && <path d={ly.hi} fill="none" stroke="rgba(255,250,232,0.3)" strokeWidth="1.1" />}
                    <path d={ly.crease} fill="none" stroke={ly.last ? "rgba(52,24,6,0.45)" : "rgba(60,30,8,0.42)"} strokeWidth={ly.last ? 1.3 : 0.9} />
                  </g>
                ))}
                {/* верхняя поверхность */}
                <ellipse cx={CX} cy={f(yTop)} rx={f(R)} ry={f(ry)} fill={U("scTop")} />
                <g clipPath={U("clipTop")}>
                  <g transform={`translate(${f(CX)} ${f(yTop)}) scale(1 ${K})`}>
                    {stains.map((s, i) => (
                      <ellipse key={i} cx={f(s.x)} cy={f(s.y)} rx={f(s.rx)} ry={f(s.ry)} fill={rgba(mix("#8a5a28", base, 0.3), 0.2)} filter={U("soft3")} />
                    ))}
                    {wrinkles.map((d, i) => (
                      <path key={i} d={d} fill="none" stroke={rgba(tEdge, 0.2)} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                    ))}
                    {pits.map((p, i) => (
                      <circle key={i} cx={f(p.x)} cy={f(p.y)} r={f(p.r)} fill={U("pit")} />
                    ))}
                    {l.pattern === "rings" &&
                      [0.8, 0.56, 0.33].map((k) => <circle key={k} r={f(R * k)} fill="none" stroke={rgba(tEdge, 0.45)} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
                    {l.pattern === "spots" &&
                      [
                        [-0.5, -0.12, 0.11],
                        [-0.15, 0.3, 0.08],
                        [0.38, 0.1, 0.1],
                        [0.62, -0.28, 0.07],
                        [0.1, -0.42, 0.08],
                      ].map(([x, y, r], i) => <circle key={i} cx={f(x * R)} cy={f(y * R)} r={f(r * R)} fill={rgba(tEdge, 0.38)} />)}
                    {l.pattern === "stripes" &&
                      [-0.5, 0, 0.5].map((k) => (
                        <path key={k} d={`M${f(-R * 0.8)} ${f(R * k)}Q0 ${f(R * (k - 0.26))} ${f(R * 0.8)} ${f(R * k)}`} fill="none" stroke={rgba(tEdge, 0.42)} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      ))}
                    {l.pattern === "stars" &&
                      [
                        [-0.5, -0.1, 0.12],
                        [0.35, 0.2, 0.1],
                        [0.6, -0.3, 0.08],
                        [-0.1, 0.45, 0.07],
                      ].map(([x, y, r], i) => <Star key={i} cx={x * R} cy={y * R} r={r * R} fill={i % 2 ? "#d99a2b" : accent} opacity={0.85} />)}
                    {moldy &&
                      moldSpots.map((m, i) => (
                        <g key={i} filter={U("fuzz")}>
                          <circle cx={f(m.x)} cy={f(m.y)} r={f(m.r)} fill={U("mold")} />
                          <circle cx={f(m.x + m.r * 0.25)} cy={f(m.y - m.r * 0.2)} r={f(m.r * 0.38)} fill="rgba(240,250,236,0.9)" />
                        </g>
                      ))}
                    {dryJar && cracks.map((d, i) => <path key={i} d={d} fill="none" stroke="rgba(70,38,12,0.65)" strokeWidth="1.3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
                  </g>
                  {dryJar && <ellipse cx={CX} cy={f(yTop)} rx={f(R - 1)} ry={f(ry - 0.4)} fill="none" stroke="rgba(88,50,16,0.5)" strokeWidth="5" filter={U("soft1")} />}
                </g>
                {/* молодая плёнка — новый слой, который формируется сейчас */}
                <ellipse cx={CX} cy={f(yTop - 1.1)} rx={f(R * 0.8)} ry={f(ry * 0.8)} fill={rgba("#fffaf0", 0.14 + 0.34 * ((g * 6) % 1))} filter={U("soft1")} />
                <ellipse cx={CX} cy={f(yTop)} rx={f(R - 0.5)} ry={f(ry - 0.3)} fill="none" stroke="rgba(255,250,235,0.5)" strokeWidth="1" />
              </g>
              {/* глаза и аксессуары */}
              {hasFace && (
                <g transform={`translate(${f(CX)} ${f(faceY)}) scale(${f(fs)})`}>
                  <Eyes style={l.eyeStyle} happy={happy} sleeping={sleeping} ink={ink} />
                  {sad && !sleeping && <path d="M-30 -14 l14 4 M30 -14 l-14 4" stroke="rgba(60,30,8,0.55)" strokeWidth="2.2" strokeLinecap="round" fill="none" />}
                  {l.accessory === "glasses" || (l.accessory === "none" && elder && l.eyeStyle === "dot") ? <Accessory kind="glasses" /> : null}
                </g>
              )}
              {topAcc && (
                <g transform={`translate(${f(CX)} ${f(yTop + 4 + 27 * fa)}) scale(${f(fa)})`}>
                  <Accessory kind={l.accessory} />
                </g>
              )}
              {crown && (
                <g transform={`translate(${f(CX + R * 0.08)} ${f(yTop + 5)}) scale(${f(fa * 1.1)})`}>
                  <path d="M-15 0 L-18 -18 L-8 -9 L0 -22 L8 -9 L18 -18 L15 0 Z" fill="#f3b72f" stroke="#a06a0c" strokeWidth="1.4" strokeLinejoin="round" />
                  <path d="M-14 -2 H14" stroke="#fff0a8" strokeWidth="1.6" opacity="0.8" />
                  <circle cx="0" cy="-12" r="2.1" fill="#d94866" />
                  <circle cx="-9" cy="-7" r="1.4" fill="#4fa3e0" />
                  <circle cx="9" cy="-7" r="1.4" fill="#5ac27a" />
                </g>
              )}
            </g>
          </g>
        )}

        {/* ============ передние нити ============ */}
        {!spore && (
          <g clipPath={U("clipIn")}>
            {strands
              .filter((s) => s.front)
              .map((s) => (
                <g key={s.i} className="tk-sway" style={{ animationDuration: `${s.sway}s`, animationDelay: `${s.delay}s` }}>
                  <path d={s.d} fill={U("strand")} />
                  {s.bead && <ellipse cx={f(s.bead.x)} cy={f(s.bead.y)} rx={f(s.bead.r)} ry={f(s.bead.r * 1.25)} fill="rgba(78,40,12,0.55)" />}
                </g>
              ))}
          </g>
        )}

        {/* пузырьки, прилипшие к стеклу */}
        <g clipPath={U("clipIn")}>
          {wallBubbles.map((b, i) => (
            <g key={i}>
              <circle cx={f(b.x)} cy={f(b.y)} r={f(b.r)} fill="rgba(255,238,196,0.14)" stroke="rgba(255,247,226,0.62)" strokeWidth="0.6" />
              <circle cx={f(b.x - b.r * 0.34)} cy={f(b.y - b.r * 0.36)} r={f(Math.max(0.3, b.r * 0.26))} fill="#fff" />
            </g>
          ))}
        </g>

        {/* ============ этикетка ============ */}
        <g>
          <rect x={f(labelX + 1)} y={f(labelY + 3)} width={f(labelW)} height={labelH} rx="5" fill="rgba(0,0,0,0.32)" filter={U("soft1")} />
          <rect x={f(labelX)} y={f(labelY)} width={f(labelW)} height={labelH} rx="5" fill={U("paper")} />
          <rect x={f(labelX)} y={f(labelY)} width={f(labelW)} height={labelH} rx="5" fill="#000" filter={U("paperGrain")} opacity="0.5" />
          <rect x={f(labelX)} y={f(labelY)} width={f(labelW)} height={labelH} rx="5" fill="none" stroke="rgba(120,84,40,0.55)" strokeWidth="1" />
          <rect x={f(labelX + 4)} y={f(labelY + 4)} width={f(labelW - 8)} height={labelH - 8} rx="3" fill="none" stroke="rgba(150,110,60,0.35)" strokeWidth="0.8" strokeDasharray="2.5 3" />
          <rect x={f(CX - 14)} y={f(labelY - 4)} width="28" height="9" rx="1.5" fill="rgba(255,214,120,0.7)" transform={`rotate(-3 ${f(CX)} ${f(labelY)})`} />
          <text x={CX} y={f(labelY + 17)} textAnchor="middle" style={{ fontFamily: "var(--font-display)" }} fontSize={f(Math.min(10.5, (labelW - 14) / (safeName.length * 0.86)))} fontWeight="800" fill="#4a2410">
            {safeName}
          </text>
          <text x={CX} y={f(labelY + 28)} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="6.6" fontWeight="800" letterSpacing="1.2" fill="#8a4c16">
            {teaLabel.toUpperCase()}
          </text>
          <text x={CX} y={f(labelY + 38)} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="6" fontWeight="700" letterSpacing="0.9" fill="#a98458">
            {stageInfo.label.toUpperCase()}
          </text>
          {l.tagline && (
            <text x={CX} y={f(labelY + 47)} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="5.8" fontWeight="700" fontStyle="italic" fill="#7a5630">
              {l.tagline.length > 34 ? `${l.tagline.slice(0, 33)}…` : l.tagline}
            </text>
          )}
        </g>

        {/* ============ стекло спереди ============ */}
        <g>
          {/* след испарившегося чая */}
          {showTide && (
            <path
              d={`M${f(CX - jar.hwIn(tideY))} ${f(tideY)}A${f(jar.hwIn(tideY))} ${f(jar.hwIn(tideY) * K)} 0 0 0 ${f(CX + jar.hwIn(tideY))} ${f(tideY)}`}
              fill="none"
              stroke={rgba(liqDark, 0.32)}
              strokeWidth="1.6"
              strokeDasharray="5 3 1 3"
              opacity="0.5"
            />
          )}
          {/* толщина стекла */}
          <path d={`${jar.outline} ${jar.inner}`} fillRule="evenodd" fill="rgba(235,248,245,0.1)" />
          <path d={jar.outline} fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1.3" />
          <path d={jar.inner} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.8" />
          <path d={jar.outline} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="0.6" transform="translate(0.4 0.4)" />
          {/* блики */}
          <path d={jar.band(-1, 7, 14, jar.rimY + 18, jar.yb + 4)} fill={U("hiL")} filter={U("soft1")} />
          <path d={jar.band(-1, 4.5, 2.2, jar.rimY + 24, jar.yb - 6)} fill="rgba(255,255,255,0.78)" />
          <path d={jar.band(1, 6, 6, jar.rimY + 34, jar.yb - 10)} fill="rgba(255,255,255,0.2)" filter={U("soft1")} />
          <path d={jar.band(1, 3.6, 1.3, jar.rimY + 38, jar.yb - 14)} fill="rgba(255,255,255,0.4)" />
          <path
            d={`M${f(CX - jar.hwIn(jar.yb + 10) * 0.7)} ${f(jar.innerBottom - 2.5)}Q${f(CX)} ${f(jar.innerBottom + 1.5)} ${f(CX + jar.hwIn(jar.yb + 10) * 0.7)} ${f(jar.innerBottom - 2.5)}`}
            fill="none"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          {/* ободок */}
          <path d={`${rimOuter} ${rimInner}`} fillRule="evenodd" fill="rgba(255,255,255,0.15)" />
          <path
            d={`M${f(CX - jar.rimRx)} ${f(jar.rimY)}A${f(jar.rimRx)} ${f(jar.rimRy)} 0 0 0 ${f(CX + jar.rimRx)} ${f(jar.rimY)}`}
            fill="none"
            stroke="rgba(255,255,255,0.66)"
            strokeWidth="2.1"
          />
          <path
            d={`M${f(CX - rIn)} ${f(jar.rimY)}A${f(rIn)} ${f(jar.rimRy - 0.9)} 0 0 0 ${f(CX + rIn)} ${f(jar.rimY)}`}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />
          <ellipse cx={f(CX - jar.rimRx * 0.62)} cy={f(jar.rimY + jar.rimRy * 0.86)} rx="9" ry="1.4" fill="rgba(255,255,255,0.8)" transform={`rotate(14 ${f(CX - jar.rimRx * 0.62)} ${f(jar.rimY + jar.rimRy * 0.86)})`} />
          {drops.map((d, i) => (
            <circle key={i} cx={f(d.x)} cy={f(d.y)} r={f(d.r)} fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.5)" strokeWidth="0.5" opacity={0.35 + filth * 0.5} />
          ))}
        </g>

        {/* грязь на стекле */}
        {filth > 0.12 && (
          <g clipPath={U("clipOut")} opacity={clamp(filth * 1.1, 0, 0.9)}>
            <path d={jar.outline} fill="rgba(120,98,66,0.14)" />
            {smudges.map((s, i) => (
              <ellipse key={i} cx={f(s.x)} cy={f(s.y)} rx={f(s.rx)} ry={f(s.ry)} fill="rgba(235,225,200,0.22)" transform={`rotate(${f(s.rot)} ${f(s.x)} ${f(s.y)})`} filter={U("soft1")} />
            ))}
          </g>
        )}

        {/* сон: ночной оттенок */}
        {sleeping && (
          <g clipPath={U("clipOut")}>
            <path d={jar.outline} fill="rgba(24,34,110,0.2)" />
            <ellipse cx={f(CX + hwMax * 0.5)} cy={f(jar.rimY + 40)} rx="46" ry="60" fill="rgba(120,150,255,0.12)" filter={U("soft6")} />
          </g>
        )}

        {/* кислинка: мошки над банкой */}
        {sour && (
          <g>
            {[0, 1, 2].map((i) => (
              <g key={i} className="tk-flit" style={{ animationDelay: `${-i * 1.3}s`, animationDuration: `${4.5 + i}s` }}>
                <g transform={`translate(${f(CX - 34 + i * 30)} ${f(jar.topY - 12 - (i % 2) * 14)})`}>
                  <ellipse cx="-2.4" cy="-1.5" rx="2.6" ry="1.2" fill="rgba(220,230,240,0.55)" />
                  <ellipse cx="2.4" cy="-1.5" rx="2.6" ry="1.2" fill="rgba(220,230,240,0.55)" />
                  <ellipse cx="0" cy="0" rx="1.4" ry="2" fill="#2a1a10" />
                </g>
              </g>
            ))}
          </g>
        )}

        {/* облегчённый режим: пузырьки без canvas */}
        {lite && (
          <g clipPath={U("clipIn")}>
            {[0, 1, 2, 3, 4].map((i) => {
              const rr = rng(seed + 9000 + i);
              const y = jar.innerBottom - 24;
              return (
                <circle
                  key={i}
                  className="tk-rise"
                  cx={f(CX + (rr() * 2 - 1) * hwL * 0.7)}
                  cy={f(y)}
                  r={f(1.2 + rr() * 1.6)}
                  fill="rgba(255,244,214,0.2)"
                  stroke="rgba(255,250,232,0.75)"
                  strokeWidth="0.6"
                  style={{ animationDelay: `${-rr() * 5}s`, animationDuration: `${4 + rr() * 3}s`, ["--rise" as string]: `${Math.max(30, y - L - 8)}px` }}
                />
              );
            })}
          </g>
        )}
      </svg>

      {!lite && <TankFx geo={geo} activity={activity} fizz={clamp(l.fizz, 1, 10)} sleeping={sleeping} filth={filth} event={fx} />}
    </div>
  );
}
