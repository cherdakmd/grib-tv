"use client";

import { useId } from "react";
import {
  ACCESSORIES,
  JAR_SHAPES,
  MUTATION_PALETTE,
  SCOBY_TONES,
  TEA_TYPES,
  clamp,
  normalizeLook,
  stageMeta,
  type MushroomLook,
} from "@/lib/game";
import { Crown, Eyes, Glasses, Pattern, Standing, Star } from "./tank/decor";
import { buildJar } from "./tank/geometry";
import { f, mix, rnd } from "./tank/utils";

// ===========================================================================
// MushroomTank — живой чайный гриб (SCOBY) в стеклянной банке.
//
// Рисуем «как в жизни»: толстая слоистая плёнка плавает у поверхности чая,
// сверху нарастает светлый молодой слой, снизу свисают бурые дрожжевые нити,
// на дне лежит осадок, поднимаются пузырьки углекислоты, банка накрыта марлей
// на резинке. Всё параметризуется студией: форма банки, цвет, глаза,
// аксессуар, узор и «газировка». Тамагочи-слой (уровень чая, чистота, сон,
// болезни, возраст) тоже отражается на банке.
// ===========================================================================

const PERSP = 0.2; // отношение вертикальной полуоси эллипса к горизонтальной
const INK = "#3A1E0D";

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
};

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
}: MushroomTankProps) {
  const rawId = useId();
  const uid = `mt${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;

  const l = normalizeLook(look);
  const shapeKey = JAR_SHAPES[l.jarShape] ? l.jarShape : "classic";
  const shape = JAR_SHAPES[shapeKey];
  const jar = buildJar(shapeKey, shape);
  const tone = SCOBY_TONES[l.scobyTone] ?? SCOBY_TONES.cream;
  const cx = jar.cx;

  // ---- состояние --------------------------------------------------------
  const growthPct = clamp(growth, 0, 100);
  const gF = growthPct / 100;
  const happy = happiness >= 66;
  const sad = happiness < 38;
  const elder = stage === "elder" || ageDays >= 14;
  const old = ageDays >= 4 && !elder;
  const mythic = stage === "mythic" || growth >= 90;
  const spore = stage === "spore" && hatchProgress < 1;
  const filth = clamp(1 - clamp(cleanliness, 0, 100) / 60, 0, 1);
  const moldy = ailments.includes("mold");
  const sour = ailments.includes("sour");
  const dryJar = ailments.includes("dry");
  const teaLabel = TEA_TYPES[teaType]?.label ?? "Домашний чай";
  const safeName = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);
  const accessory = l.accessory === "none" && elder && l.eyeStyle === "dot" ? "glasses" : l.accessory;
  const ageFactor = clamp(ageDays / 14, 0, 1);

  // ---- уровень чая ------------------------------------------------------
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = Math.round(shape.y + shape.h * (0.16 + 0.56 * (1 - fill)));
  const surfHalf = jar.halfAt(teaY);
  const surfRy = clamp(surfHalf * PERSP, 6, 22);

  // ---- цвета чая --------------------------------------------------------
  let teaMid = mix(liquidColor, "#8a4a14", 0.12);
  if (sour) teaMid = mix(teaMid, "#6b2d10", 0.3);
  if (filth > 0) teaMid = mix(teaMid, "#5b4a2a", filth * 0.32);
  const teaTop = mix(teaMid, "#ffe6a8", 0.3);
  const teaDeep = mix(teaMid, "#1c0b03", 0.55);

  // ---- SCOBY ------------------------------------------------------------
  const R = Math.max(14, surfHalf * (0.4 + 0.58 * Math.pow(gF, 0.5)) - 1.5);
  const ry = Math.max(3.5, R * PERSP);
  const T = 7 + 26 * gF + (elder ? 4 : 0);
  const topY = teaY - 2.5 - gF * 1.5;
  const base = mix(tone.mid, "#dcc38f", 0.55);
  const baseLight = mix(tone.light, "#f1e2b8", 0.55);
  const baseDark = mix(tone.dark, "#9a6a34", 0.62);
  const edge = mix(tone.edge, "#6a4420", 0.4);
  const wrinkle = 1.4 + gF * 1.4 + ageFactor * 2.2 + (old ? 0.5 : 0);
  const skinSeed = 3 + Math.round(shape.w) % 17;
  const faceScale = clamp(R / 72, 0.45, 1.25);
  const layers = clamp(1 + Math.floor(gF * 6), 1, 7);

  // ---- пузырьки ---------------------------------------------------------
  const fizz = clamp(l.fizz, 1, 10);
  const bubbleCount = Math.round(4 + (fizz / 10) * 14);
  const bubbleSpread = Math.max(14, jar.halfAt(teaY + 30) - 12);
  const bubbleBottom = jar.bottom - 26;
  const bubbleTop = topY + T + 4;

  // ---- лицо -------------------------------------------------------------
  const eyeStyle = sleeping ? "sleepy" : l.eyeStyle;
  const mouth = sleeping
    ? "M-6 14 q6 3 12 0"
    : sad
      ? "M-10 18 q10 -8 20 0"
      : happy
        ? "M-11 11 q11 11 22 0"
        : "M-8 14 q8 5 16 0";

  // ---- строки/клипы -----------------------------------------------------
  const id = (s: string) => `${uid}-${s}`;
  const url = (s: string) => `url(#${uid}-${s})`;
  const bodyH = jar.bottom - jar.top;

  // ---- метка на банке ---------------------------------------------------
  const labelW = Math.min(138, jar.halfAt(jar.bottom - 70) * 2 - 14);
  const labelH = l.tagline ? 72 : 56;
  const labelX = cx - labelW / 2;
  const labelY = jar.bottom - 22 - labelH;

  // ---- боковые блики по контуру банки -----------------------------------
  const stripe = (offset: number, width: number, from: number, to: number) => {
    const pts: string[] = [];
    const back: string[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i += 1) {
      const y = from + ((to - from) * i) / steps;
      const hw = jar.halfAt(y) + 5;
      const x = cx - hw * offset;
      pts.push(`${f(x)} ${f(y)}`);
      back.push(`${f(x + width * (0.7 + 0.3 * Math.sin((i / steps) * Math.PI)))} ${f(y)}`);
    }
    return `M${pts.join(" L")} L${back.reverse().join(" L")} Z`;
  };
  const stripeR = (offset: number, width: number, from: number, to: number) => {
    const pts: string[] = [];
    const back: string[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i += 1) {
      const y = from + ((to - from) * i) / steps;
      const hw = jar.halfAt(y) + 5;
      const x = cx + hw * offset;
      pts.push(`${f(x)} ${f(y)}`);
      back.push(`${f(x - width)} ${f(y)}`);
    }
    return `M${pts.join(" L")} L${back.reverse().join(" L")} Z`;
  };

  // ---- осадок -----------------------------------------------------------
  const sedH = 9 + ageFactor * 8 + filth * 16 + (sour ? 5 : 0);
  const sedY = jar.bottom - sedH;
  let sedPath = `M0 ${jar.bottom + 12} V${f(sedY)}`;
  for (let i = 0; i <= 16; i += 1) {
    const x = i * 20;
    const y = sedY + (rnd(i, 9) - 0.5) * 7 + Math.sin(i * 0.9) * 2.5;
    sedPath += ` L${x} ${f(y)}`;
  }
  sedPath += ` V${jar.bottom + 12} Z`;

  // ---- нити дрожжей -----------------------------------------------------
  const strandCount = Math.round(5 + gF * 9 + (elder ? 3 : 0) + filth * 3);
  const strandColor = mix("#6a4520", teaMid, 0.18);
  const strands = Array.from({ length: strandCount }, (_, i) => {
    const u = (i + 0.5) / strandCount;
    const dx = (u * 2 - 1) * R * 0.88 + (rnd(i, 2) - 0.5) * 9;
    const ax = cx + dx;
    const ay = topY + T + ry * Math.sqrt(Math.max(0, 1 - (dx / R) ** 2)) - 2;
    const len = 12 + Math.pow(rnd(i, 3), 1.6) * (30 + gF * 58);
    const bend = (rnd(i, 4) - 0.5) * 26;
    const w = 1.6 + rnd(i, 5) * 3.2;
    const wig = 1.2 + rnd(i, 8) * 3;
    const phase = rnd(i, 10) * 6.28;
    // сужающаяся извилистая нить: центр-линия + нормаль
    const left: string[] = [];
    const right: string[] = [];
    const N = 12;
    for (let k = 0; k <= N; k += 1) {
      const t = k / N;
      const x = ax + bend * t * t + Math.sin(t * 7 + phase) * wig * t;
      const y = ay + len * t;
      const hwid = (w * (1 - t * 0.82)) / 2 + 0.15;
      left.push(`${f(x - hwid)} ${f(y)}`);
      right.push(`${f(x + hwid)} ${f(y)}`);
    }
    const d = `M${left.join(" L")} L${right.reverse().join(" L")} Z`;
    const tipX = ax + bend + Math.sin(7 + phase) * wig;
    return { ax, ay, d, w, tip: [tipX, ay + len] as const, dur: 3.8 + rnd(i, 6) * 3.4, amp: 1.5 + rnd(i, 7) * 3, i, len };
  });

  // ---- плесень и пятна на поверхности -----------------------------------
  const patch = (i: number, salt: number) => {
    const a = rnd(i, salt) * Math.PI * 2;
    const d = Math.sqrt(rnd(i, salt + 5)) * 0.78;
    return { x: cx + Math.cos(a) * R * d, y: topY + Math.sin(a) * ry * d };
  };
  const brownSpots = Array.from({ length: Math.round(2 + ageFactor * 7 + gF * 3) }, (_, i) => ({
    ...patch(i, 21),
    r: 2 + rnd(i, 22) * 4.5,
  }));
  const moldPatches = moldy
    ? Array.from({ length: 4 }, (_, i) => ({ ...patch(i, 31), r: 6 + rnd(i, 32) * 9 }))
    : [];
  const mutationBlots =
    mutation > 0
      ? Array.from({ length: Math.min(6, 2 + Math.floor(mutation / 2)) }, (_, i) => ({
          ...patch(i, 41),
          r: 4 + rnd(i, 42) * 6,
          color: MUTATION_PALETTE[(mutation + i) % MUTATION_PALETTE.length],
        }))
      : [];

  // ---- мотыльки-взвесь, капли конденсата --------------------------------
  const motes = Array.from({ length: 16 + Math.round(filth * 14) }, (_, i) => {
    const hw = Math.max(10, jar.halfAt(teaY + 40) - 10);
    return {
      x: cx + (rnd(i, 51) * 2 - 1) * hw,
      y: teaY + 24 + rnd(i, 52) * Math.max(20, jar.bottom - teaY - 60),
      r: 0.7 + rnd(i, 53) * 1.4,
      dur: 7 + rnd(i, 54) * 8,
      dx: (rnd(i, 55) - 0.5) * 12,
      o: 0.2 + rnd(i, 56) * 0.35,
    };
  });
  const gap = teaY - surfRy - jar.top;
  const drops =
    gap > 34
      ? Array.from({ length: 9 }, (_, i) => {
          const hw = jar.halfAt(jar.top + 40);
          return {
            x: cx + (rnd(i, 61) * 2 - 1) * (hw - 6),
            y: jar.top + 34 + rnd(i, 62) * Math.max(4, gap - 34),
            r: 1 + rnd(i, 63) * 2.1,
          };
        })
      : [];

  // ---- пена по краю поверхности -----------------------------------------
  const foam = Array.from({ length: 14 }, (_, i) => {
    const a = rnd(i, 71) * Math.PI * 2;
    const k = 0.9 + rnd(i, 72) * 0.1;
    return {
      x: cx + Math.cos(a) * (surfHalf - 3) * k,
      y: teaY + Math.sin(a) * (surfRy - 1.5) * k,
      r: 1.3 + rnd(i, 73) * 2.6,
    };
  });

  // ---- тряпочка на горлышке --------------------------------------------
  const hw = jar.mouthW / 2 + 7;
  const cry = jar.mouthW / 2 * PERSP + 2;
  const top = jar.top;
  const clothPts: string[] = [];
  const steps = 34;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = cx - hw + 2 * hw * t;
    const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2));
    clothPts.push(`${f(x)} ${f(top - cry * k + 1)}`);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const t = i / steps;
    const x = cx - hw + 2 * hw * t;
    const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2));
    const wave = Math.sin(t * Math.PI * 9) * 2.6 + Math.sin(t * Math.PI * 4 + 1) * 1.6;
    clothPts.push(`${f(x)} ${f(top + 20 + cry * k * 1.05 + wave + (1 - k) * 4)}`);
  }
  const clothPath = `M${clothPts.join(" L")} Z`;
  const bandPts: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = cx - hw + 3 + (2 * hw - 6) * t;
    const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2));
    bandPts.push(`${f(x)} ${f(top + 9 + cry * k * 0.95)}`);
  }
  const bandPath = `M${bandPts.join(" L")}`;
  const folds = Array.from({ length: 9 }, (_, i) => {
    const t = (i + 0.7) / 9.6;
    const x = cx - hw + 2 * hw * t;
    const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2));
    const y1 = top + 9 + cry * k * 0.95;
    const y2 = top + 20 + cry * k * 1.05 + 2;
    return { x, y1, y2, o: i % 2 ? 0.13 : 0.09 };
  });

  // ---- прочее -----------------------------------------------------------
  const glow = mythic ? "#ffd166" : happy ? mix(accent, "#ffcf7a", 0.45) : sad ? "#7f8fb0" : accent;
  const showFlies = sour || filth > 0.55 || moldy;
  const lightA = 0.1 + (happy ? 0.06 : 0);

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, ${JAR_SHAPES[l.jarShape]?.label ?? "банка"}, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <style>{`
          @keyframes ${uid}-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(1.6px) } }
          @keyframes ${uid}-pulse { 0%,100% { opacity: .55 } 50% { opacity: 1 } }
          @keyframes ${uid}-twinkle { 0%,100% { opacity: .15; transform: scale(.7) } 50% { opacity: 1; transform: scale(1.1) } }
          .${uid}-bob { animation: ${uid}-bob 5.5s ease-in-out infinite; }
          .${uid}-pulse { animation: ${uid}-pulse 4.5s ease-in-out infinite; }
          .${uid}-tw { animation: ${uid}-twinkle 3s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
          @media (prefers-reduced-motion: reduce) { .${uid}-bob, .${uid}-pulse, .${uid}-tw { animation: none; } }
        `}</style>

        <clipPath id={id("clip")}>
          <path d={jar.path} />
        </clipPath>

        {/* свечение вокруг банки */}
        <radialGradient id={id("aura")} cx="50%" cy="48%" r="55%">
          <stop offset="0%" stopColor={glow} stopOpacity={mythic ? 0.55 : 0.4} />
          <stop offset="60%" stopColor={glow} stopOpacity="0.13" />
          <stop offset="100%" stopColor={glow} stopOpacity="0" />
        </radialGradient>

        {/* стекло: цилиндрическое затенение */}
        <linearGradient id={id("glass")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.26" />
          <stop offset="14%" stopColor="#fff" stopOpacity="0.06" />
          <stop offset="55%" stopColor="#fff" stopOpacity="0.02" />
          <stop offset="88%" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={id("shine")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="70%" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0.02" />
        </linearGradient>

        {/* чай: светлее у поверхности, тёмный на дне */}
        <linearGradient id={id("tea")} x1="0" y1={teaY} x2="0" y2={jar.bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={teaTop} />
          <stop offset="22%" stopColor={teaMid} />
          <stop offset="100%" stopColor={teaDeep} />
        </linearGradient>
        <radialGradient id={id("surface")} cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor={mix(teaTop, "#fff", 0.28)} />
          <stop offset="70%" stopColor={teaTop} />
          <stop offset="100%" stopColor={teaMid} />
        </radialGradient>
        <linearGradient id={id("sed")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4a2a10" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#1c0d04" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id={id("shaft")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff2cf" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#fff2cf" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id("bubble")} cx="38%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="28%" stopColor="#fff6dc" stopOpacity="0.22" />
          <stop offset="82%" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0.75" />
        </radialGradient>

        {/* SCOBY */}
        <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={baseLight} />
          <stop offset="38%" stopColor={base} />
          <stop offset="100%" stopColor={baseDark} />
        </linearGradient>
        <radialGradient id={id("top")} cx="46%" cy="36%" r="74%">
          <stop offset="0%" stopColor={mix(baseLight, "#fff", 0.35)} />
          <stop offset="55%" stopColor={base} />
          <stop offset="100%" stopColor={mix(base, edge, 0.55)} />
        </radialGradient>
        <radialGradient id={id("baby")} cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#fffdf3" stopOpacity="0.92" />
          <stop offset="70%" stopColor="#fbf1d6" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#f2e2b9" stopOpacity="0.3" />
        </radialGradient>
        <radialGradient id={id("jelly")} cx="40%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#fffbe6" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#f5e3b3" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#d9bd82" stopOpacity="0.7" />
        </radialGradient>
        <linearGradient id={id("crown")} x1="0" y1="-24" x2="0" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE28A" />
          <stop offset="100%" stopColor="#E0A52E" />
        </linearGradient>

        {/* ткань */}
        <linearGradient id={id("cloth")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f6edd8" />
          <stop offset="100%" stopColor="#dccaa0" />
        </linearGradient>
        <radialGradient id={id("clothTop")} cx="45%" cy="40%" r="70%">
          <stop offset="0%" stopColor="#fbf5e6" />
          <stop offset="100%" stopColor="#e6d7b3" />
        </radialGradient>
        <pattern id={id("gauze")} width="3.2" height="3.2" patternUnits="userSpaceOnUse">
          <path d="M0 .4 H3.2 M.4 0 V3.2" stroke="#8a7447" strokeWidth=".55" opacity=".5" />
        </pattern>

        {/* этикетка */}
        <linearGradient id={id("kraft")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fbf0d8" />
          <stop offset="100%" stopColor="#ecd9ae" />
        </linearGradient>

        {/* ---------- фильтры ---------- */}
        <filter id={id("wobble")} filterUnits="userSpaceOnUse" x={cx - R - 12} y={topY - ry - 12} width={2 * R + 24} height={T + 2 * ry + 26}>
          <feTurbulence type="fractalNoise" baseFrequency="0.03 0.09" numOctaves="2" seed={skinSeed} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={3.2 + gF * 2.4 + ageFactor * 2} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={id("skin")} filterUnits="userSpaceOnUse" x={cx - R - 6} y={topY - ry - 6} width={2 * R + 12} height={2 * ry + 12}>
          <feTurbulence type="fractalNoise" baseFrequency="0.026 0.11" numOctaves="4" seed={skinSeed + 2} result="noise" />
          <feDiffuseLighting in="noise" surfaceScale={wrinkle} diffuseConstant="1.15" lightingColor="#ffffff" result="lit">
            <feDistantLight azimuth="235" elevation="55" />
          </feDiffuseLighting>
          <feComposite in="lit" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={id("layers")} filterUnits="userSpaceOnUse" x={cx - R - 6} y={topY - 2} width={2 * R + 12} height={T + ry + 10}>
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.32" numOctaves="3" seed={skinSeed + 5} result="noise" />
          <feDiffuseLighting in="noise" surfaceScale="2.4" diffuseConstant="1.1" lightingColor="#ffffff" result="lit">
            <feDistantLight azimuth="250" elevation="48" />
          </feDiffuseLighting>
          <feComposite in="lit" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={id("fuzz")} x="-40%" y="-40%" width="180%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feGaussianBlur in="d" stdDeviation="0.5" />
        </filter>
        <filter id={id("blur2")} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <filter id={id("blur5")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={id("soft")} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="0.6" />
        </filter>
        <filter id={id("fabric")} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="9" result="n" />
          <feDiffuseLighting in="n" surfaceScale="1.2" diffuseConstant="1.05" lightingColor="#fff" result="lit">
            <feDistantLight azimuth="225" elevation="60" />
          </feDiffuseLighting>
          <feComposite in="lit" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={id("smudge")} x="-30%" y="-30%" width="160%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="6" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {/* ============ окружение ============ */}
      <ellipse cx={cx} cy="214" rx="154" ry="176" fill={url("aura")} className={`${uid}-pulse`} />

      {mythic && (
        <g opacity="0.5">
          {Array.from({ length: 9 }, (_, i) => (
            <polygon
              key={i}
              points="160,214 150,-40 170,-40"
              fill="#ffe9a8"
              opacity={0.1 + (i % 3) * 0.04}
              transform={`rotate(${i * 40} 160 214)`}
            />
          ))}
          <animateTransform attributeName="transform" type="rotate" from="0 160 214" to="360 160 214" dur="140s" repeatCount="indefinite" />
        </g>
      )}

      {/* тень на столе и отсвет чая */}
      <ellipse cx={cx} cy={jar.bottom + 8} rx={jar.halfAt(jar.bottom - 20) + 26} ry="14" fill="#1a0b03" opacity="0.38" filter={url("blur5")} />
      <ellipse cx={cx + 8} cy={jar.bottom + 10} rx={jar.halfAt(jar.bottom - 20) * 0.8} ry="8" fill={teaMid} opacity="0.4" filter={url("blur5")} />
      <ellipse cx={cx} cy={jar.bottom + 4} rx={jar.halfAt(jar.bottom - 12) + 8} ry="7" fill="#1a0b03" opacity="0.4" />

      {/* ============ стекло: задняя стенка ============ */}
      <path d={jar.path} fill="rgba(235,248,245,0.08)" />

      {/* ============ содержимое банки ============ */}
      <g clipPath={url("clip")}>
        {/* объём чая */}
        <rect x="0" y={teaY} width="320" height={Math.max(0, jar.bottom - teaY + 20)} fill={url("tea")} />
        {sour && <rect x="0" y={teaY} width="320" height={Math.max(0, jar.bottom - teaY + 20)} fill="#7A3B12" opacity="0.14" />}
        {filth > 0 && <rect x="0" y={teaY} width="320" height={Math.max(0, jar.bottom - teaY + 20)} fill="#6B5230" opacity={0.08 + filth * 0.22} />}

        {/* поверхность чая, вид сверху-спереди */}
        <ellipse cx={cx} cy={teaY} rx={surfHalf} ry={surfRy} fill={url("surface")} />
        <ellipse cx={cx - surfHalf * 0.2} cy={teaY - surfRy * 0.35} rx={surfHalf * 0.55} ry={surfRy * 0.34} fill="#fff" opacity="0.2" filter={url("blur2")} />
        <path
          d={`M${f(cx - surfHalf)} ${teaY} A${f(surfHalf)} ${f(surfRy)} 0 0 0 ${f(cx + surfHalf)} ${teaY}`}
          fill="none"
          stroke="#fff3cf"
          strokeWidth="1.6"
          opacity="0.6"
        />

        {/* лучи света в толще чая */}
        <g opacity={lightA * 3} style={{ mixBlendMode: "screen" }}>
          <polygon points={`${cx - surfHalf * 0.7},${teaY} ${cx - surfHalf * 0.3},${teaY} ${cx + 10},${jar.bottom} ${cx - surfHalf * 0.55},${jar.bottom}`} fill={url("shaft")}>
            <animate attributeName="opacity" values="0.5;1;0.5" dur="7s" repeatCount="indefinite" />
          </polygon>
          <polygon points={`${cx + surfHalf * 0.15},${teaY} ${cx + surfHalf * 0.4},${teaY} ${cx + surfHalf * 0.95},${jar.bottom} ${cx + surfHalf * 0.55},${jar.bottom}`} fill={url("shaft")}>
            <animate attributeName="opacity" values="1;0.4;1" dur="9s" repeatCount="indefinite" />
          </polygon>
        </g>

        {/* осадок на дне */}
        <path d={sedPath} fill={url("sed")} />
        <path d={sedPath} fill="none" stroke="#7a4a1e" strokeWidth="2" opacity="0.3" filter={url("soft")} />
        {Array.from({ length: 6 + Math.round(filth * 6) }, (_, i) => (
          <ellipse
            key={`sd${i}`}
            cx={cx + (rnd(i, 81) * 2 - 1) * jar.halfAt(jar.bottom - 14)}
            cy={sedY + 1 + rnd(i, 82) * (sedH * 0.5)}
            rx={3 + rnd(i, 83) * 7}
            ry={1.6 + rnd(i, 84) * 2.4}
            fill="#8a5a2a"
            opacity="0.28"
          />
        ))}

        {/* взвесь дрожжей */}
        {motes.map((m, i) => (
          <circle key={`mo${i}`} cx={m.x} cy={m.y} r={m.r} fill="#ffeab8" opacity={m.o}>
            <animate attributeName="cy" values={`${f(m.y)};${f(m.y - 16)};${f(m.y)}`} dur={`${m.dur}s`} repeatCount="indefinite" />
            <animate attributeName="cx" values={`${f(m.x)};${f(m.x + m.dx)};${f(m.x)}`} dur={`${m.dur * 1.3}s`} repeatCount="indefinite" />
          </circle>
        ))}

        {/* пузырьки CO₂ поднимаются и застревают под плёнкой */}
        {Array.from({ length: bubbleCount }, (_, i) => {
              const bx = cx + (rnd(i, 91) * 2 - 1) * bubbleSpread;
              const r = 1.4 + rnd(i, 92) * (1.6 + fizz * 0.28);
              const dur = (4.6 + rnd(i, 93) * 5) * (1.3 - fizz * 0.05);
              const begin = -rnd(i, 94) * dur;
              const endY = spore ? teaY + 6 : bubbleTop + rnd(i, 95) * 4;
              return (
                <circle key={`bb${i}`} cx={bx} cy={bubbleBottom} r={r} fill={url("bubble")} opacity="0">
                  <animate attributeName="cy" values={`${bubbleBottom};${f(endY)}`} dur={`${f(dur)}s`} begin={`${f(begin)}s`} repeatCount="indefinite" />
                  <animate attributeName="cx" values={`${f(bx)};${f(bx + (rnd(i, 96) - 0.5) * 14)};${f(bx - (rnd(i, 97) - 0.5) * 10)};${f(bx)}`} dur={`${f(dur)}s`} begin={`${f(begin)}s`} repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0;0.95;0.9;0" keyTimes="0;0.12;0.85;1" dur={`${f(dur)}s`} begin={`${f(begin)}s`} repeatCount="indefinite" />
                </circle>
              );
            })}

        {/* перекис: острые «уксусные» искры */}
        {sour &&
          [0.22, 0.4, 0.62, 0.8].map((k, i) => (
            <path
              key={`so${i}`}
              d={`M${f(cx - surfHalf + surfHalf * 2 * k)} ${teaY + 60 + i * 28} l5 -12 l5 12 z`}
              fill="#FFD9A0"
              opacity="0.3"
            />
          ))}

        {/* ============ спора ============ */}
        {spore && (
          <g className={`${uid}-bob`}>
            <ellipse cx={cx} cy={teaY + 3} rx={26 + hatchProgress * 16} ry="7" fill="#1a0b03" opacity="0.25" filter={url("blur2")} />
            <g transform={`translate(${cx} ${teaY + 8}) scale(${0.8 + hatchProgress * 0.55})`}>
              <path d="M-26 0 C-26 -20 -10 -30 2 -29 C20 -28 28 -14 27 2 C26 18 8 26 -4 25 C-18 24 -26 14 -26 0 Z" fill={url("jelly")} stroke="#cdb273" strokeWidth="1.4" opacity="0.96" />
              <ellipse cx="-7" cy="-13" rx="10" ry="6" fill="#fff" opacity="0.5" />
              <circle cx="1" cy="0" r={6 + hatchProgress * 3} fill="#b78d49" opacity="0.4" filter={url("blur2")} className={`${uid}-pulse`} />
              <g stroke="#9a7233" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity={0.2 + hatchProgress * 0.65}>
                <path d={`M-4 ${-26 + hatchProgress * 6} l5 11 l-5 9`} />
                <path d={`M12 ${-22 + hatchProgress * 5} l-3 12 l6 7`} />
              </g>
            </g>
            <text x={cx} y={teaY - surfRy - 10} textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFE9C2" opacity="0.9" style={{ paintOrder: "stroke" }} stroke="rgba(40,20,5,0.5)" strokeWidth="3">
              {Math.round(hatchProgress * 100)}%
            </text>
          </g>
        )}

        {/* ============ SCOBY ============ */}
        {!spore && (
          <g className={`${uid}-bob`}>
            {/* дрожжевая муть под плёнкой */}
            <ellipse cx={cx} cy={topY + T + ry + 8} rx={R * 0.85} ry="9" fill="#5a3a14" opacity="0.22" filter={url("blur5")} />

            {/* дрожжевые нити */}
            <g filter={url("soft")}>
              {strands.map((s) => (
                <g key={`st${s.i}`}>
                  <animateTransform attributeName="transform" type="rotate" values={`${-s.amp} ${f(s.ax)} ${f(s.ay)};${s.amp} ${f(s.ax)} ${f(s.ay)};${-s.amp} ${f(s.ax)} ${f(s.ay)}`} dur={`${f(s.dur)}s`} repeatCount="indefinite" />
                  <path d={s.d} fill={strandColor} opacity={0.62 + (s.i % 3) * 0.1} />
                  {s.len > 34 && <ellipse cx={s.tip[0]} cy={s.tip[1] - 2} rx={s.w * 0.55} ry={s.w * 1.4} fill={mix(strandColor, "#2b1608", 0.3)} opacity="0.55" />}
                </g>
              ))}
            </g>

            {/* пластина гриба: боковая стенка + верх */}
            <g filter={url("wobble")}>
              {/* тень от пластины на поверхности */}
              <path
                d={`M${f(cx - R)} ${f(topY)} V${f(topY + T)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(topY + T)} V${f(topY)} A${f(R)} ${f(ry)} 0 0 1 ${f(cx - R)} ${f(topY)} Z`}
                fill={url("wall")}
              />
              {/* слои */}
              <path
                d={`M${f(cx - R)} ${f(topY)} V${f(topY + T)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(topY + T)} V${f(topY)} A${f(R)} ${f(ry)} 0 0 1 ${f(cx - R)} ${f(topY)} Z`}
                fill="#fff"
                filter={url("layers")}
                opacity="0.55"
                style={{ mixBlendMode: "multiply" }}
              />
              {Array.from({ length: layers }, (_, i) => {
                const y = topY + (T * (i + 1)) / (layers + 1) + (rnd(i, 101) - 0.5) * 2;
                return (
                  <g key={`ly${i}`} fill="none">
                    <path d={`M${f(cx - R)} ${f(y)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(y)}`} stroke={mix(edge, "#3a200c", 0.4)} strokeWidth="1.1" opacity="0.4" />
                    <path d={`M${f(cx - R)} ${f(y + 1.3)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(y + 1.3)}`} stroke="#fff3cf" strokeWidth="0.9" opacity="0.28" />
                  </g>
                );
              })}
              {/* чай поверх боковой стенки — плёнка под водой темнее */}
              <path
                d={`M${f(cx - R)} ${f(topY + 4)} V${f(topY + T)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(topY + T)} V${f(topY + 4)} A${f(R)} ${f(ry)} 0 0 1 ${f(cx - R)} ${f(topY + 4)} Z`}
                fill={teaMid}
                opacity="0.26"
              />
              {/* скругление торца — тень по бокам */}
              <path
                d={`M${f(cx - R)} ${f(topY)} V${f(topY + T)} A${f(R)} ${f(ry)} 0 0 0 ${f(cx + R)} ${f(topY + T)} V${f(topY)} A${f(R)} ${f(ry)} 0 0 1 ${f(cx - R)} ${f(topY)} Z`}
                fill="none"
                stroke={edge}
                strokeWidth="1.4"
                opacity="0.55"
              />

              {/* верхняя поверхность */}
              <ellipse cx={cx} cy={topY} rx={R} ry={ry} fill={url("top")} />
              <ellipse cx={cx} cy={topY} rx={R} ry={ry} fill="#fff" filter={url("skin")} opacity="0.62" style={{ mixBlendMode: "multiply" }} />
              {/* влажный глянец и тёмный контур */}
              <ellipse cx={cx - R * 0.22} cy={topY - ry * 0.34} rx={R * 0.5} ry={ry * 0.26} fill="#fff" opacity="0.3" filter={url("blur2")} />
              <ellipse cx={cx} cy={topY} rx={R - 0.8} ry={ry - 0.5} fill="none" stroke={edge} strokeWidth="1.3" opacity="0.5" />
              <ellipse cx={cx} cy={topY} rx={R * 0.93} ry={ry * 0.9} fill="none" stroke="#fff6dc" strokeWidth="0.9" opacity="0.24" />

              {/* бурые дрожжевые пятна, чем старше — тем больше */}
              {brownSpots.map((s, i) => (
                <ellipse key={`bs${i}`} cx={s.x} cy={s.y} rx={s.r * 1.7} ry={s.r * 0.6} fill="#6e4720" opacity={0.18 + ageFactor * 0.16} filter={url("blur2")} />
              ))}

              {/* молодая прозрачная плёнка — новый слой растёт сверху */}
              {(() => {
                const frac = ((growthPct * 7.3) % 12) / 12;
                const br = R * (0.3 + 0.64 * frac);
                return (
                  <g>
                    <ellipse cx={cx + R * 0.05} cy={topY - 0.6} rx={br} ry={Math.max(2, br * PERSP)} fill={url("baby")} />
                    <ellipse cx={cx + R * 0.05} cy={topY - 0.6} rx={br} ry={Math.max(2, br * PERSP)} fill="none" stroke="#fff" strokeWidth="1" opacity="0.5" />
                  </g>
                );
              })()}

              {/* мутации: цветные пятна */}
              {mutationBlots.map((b, i) => (
                <ellipse key={`mu${i}`} cx={b.x} cy={b.y} rx={b.r * 1.6} ry={b.r * 0.62} fill={b.color} opacity="0.55" filter={url("blur2")} />
              ))}

              {/* засуха: трещины */}
              {dryJar && (
                <g stroke="#6e4a22" strokeWidth="1.1" strokeLinecap="round" fill="none" opacity="0.65">
                  <path d={`M${f(cx - R * 0.5)} ${f(topY - ry * 0.2)} l${f(R * 0.18)} ${f(ry * 0.3)} l${f(R * 0.1)} ${f(-ry * 0.2)} l${f(R * 0.14)} ${f(ry * 0.35)}`} />
                  <path d={`M${f(cx + R * 0.3)} ${f(topY - ry * 0.4)} l${f(R * 0.12)} ${f(ry * 0.35)} l${f(-R * 0.06)} ${f(ry * 0.3)}`} />
                  <path d={`M${f(cx - R * 0.1)} ${f(topY + ry * 0.2)} l${f(R * 0.2)} ${f(ry * 0.2)} l${f(R * 0.08)} ${f(-ry * 0.25)}`} />
                </g>
              )}
            </g>

            {/* плесень: пушистые пятна */}
            {moldPatches.map((p, i) => (
              <g key={`ml${i}`} filter={url("fuzz")}>
                <ellipse cx={p.x} cy={p.y} rx={p.r * 1.5} ry={p.r * 0.7} fill="#7e9a64" opacity="0.8" />
                <ellipse cx={p.x + 1.5} cy={p.y - 0.8} rx={p.r} ry={p.r * 0.46} fill="#e6e9d6" opacity="0.92" />
                <circle cx={p.x - p.r * 0.5} cy={p.y + 0.5} r={p.r * 0.22} fill="#4f6f58" opacity="0.8" />
                <circle cx={p.x + p.r * 0.6} cy={p.y - 1} r={p.r * 0.18} fill="#2f4a3f" opacity="0.7" />
              </g>
            ))}

            {/* лицо — на верхней плёнке */}
            <g transform={`translate(${f(cx)} ${f(topY + ry * 0.05)}) scale(${f(faceScale, 3)} ${f(faceScale * 0.5, 3)})`}>
              <Pattern kind={l.pattern} edge={tone.edge} toneDark={tone.dark} accent={accent} />
              <g opacity="0.92">
                <Eyes style={eyeStyle} happy={happy} ink={INK} />
                <path d={mouth} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" opacity="0.8" />
                {happy && !sleeping && (
                  <g fill="#e8798a" opacity="0.4">
                    <ellipse cx="-32" cy="9" rx="7" ry="4" />
                    <ellipse cx="32" cy="9" rx="7" ry="4" />
                  </g>
                )}
              </g>
              {accessory === "glasses" && <Glasses />}
            </g>

            {/* стоящие аксессуары и корона */}
            <g transform={`translate(${f(cx)} ${f(topY - 1)}) scale(${f(faceScale * 0.92, 3)})`}>
              {accessory !== "glasses" && <Standing kind={accessory} />}
              {mythic && accessory !== "hat" && (
                <g transform="translate(0 -2)">
                  <Crown gradientId={id("crown")} />
                </g>
              )}
            </g>

            {/* пена и пузырьки на самой плёнке */}
            {Array.from({ length: 6 }, (_, i) => {
              const p = patch(i, 111);
              return <circle key={`sb${i}`} cx={p.x} cy={p.y} r={0.9 + rnd(i, 112) * 1.5} fill={url("bubble")} opacity="0.9" />;
            })}
          </g>
        )}

        {/* пена по краю поверхности */}
        {foam.map((b, i) => (
          <circle key={`fo${i}`} cx={b.x} cy={b.y} r={b.r} fill={url("bubble")} opacity="0.9">
            <animate attributeName="opacity" values="0.9;0.55;0.9" dur={`${3 + rnd(i, 74) * 3}s`} repeatCount="indefinite" />
          </circle>
        ))}

        {/* налёт и муть в объёме */}
        {filth > 0 &&
          [0.2, 0.4, 0.6, 0.78].map((k, i) => (
            <circle
              key={`dt${i}`}
              cx={cx + (k * 2 - 1) * (surfHalf - 14)}
              cy={teaY + 40 + ((jar.bottom - teaY) * 0.5 * ((i % 3) + 1)) / 3}
              r={2 + filth * 2}
              fill="#4E3B1C"
              opacity={0.15 + filth * 0.3}
            />
          ))}

        {/* высохшие следы чая на стекле над уровнем */}
        {(dryJar || fill < 0.45) && (
          <g fill="none" stroke="#8b5a22" strokeWidth="2.2" opacity="0.2">
            {[0, 1, 2].map((i) => {
              const y = teaY - 14 - i * 11;
              const hh = jar.halfAt(y);
              return y > jar.top + 40 ? <path key={`tm${i}`} d={`M${f(cx - hh)} ${f(y)} A${f(hh)} ${f(hh * PERSP)} 0 0 0 ${f(cx + hh)} ${f(y)}`} strokeDasharray={`${14 + i * 6} ${5 + i * 3}`} /> : null;
            })}
          </g>
        )}

        {/* конденсат под тряпочкой */}
        {drops.map((d, i) => (
          <g key={`dr${i}`}>
            <circle cx={d.x} cy={d.y} r={d.r} fill="#fff" opacity="0.22" />
            <circle cx={d.x - d.r * 0.3} cy={d.y - d.r * 0.3} r={d.r * 0.35} fill="#fff" opacity="0.75" />
          </g>
        ))}

        {/* бумажная этикетка */}
        <g transform={`rotate(-1.2 ${cx} ${labelY + labelH / 2})`}>
          <rect x={labelX + 1.5} y={labelY + 3} width={labelW} height={labelH} rx="5" fill="#1a0b03" opacity="0.22" filter={url("blur2")} />
          <rect x={labelX} y={labelY} width={labelW} height={labelH} rx="5" fill={url("kraft")} stroke="#cbb184" strokeWidth="1.2" />
          <rect x={labelX + 5} y={labelY + 5} width={labelW - 10} height={labelH - 10} rx="3" fill="none" stroke="#c9a96b" strokeWidth="0.9" strokeDasharray="3 3" opacity="0.8" />
          <text x={cx} y={labelY + 23} textAnchor="middle" style={{ fontFamily: "var(--font-display)" }} fontSize="12" fontWeight="800" fill="#572E13">
            {safeName}
          </text>
          <text x={cx} y={labelY + 38} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="8" fontWeight="800" letterSpacing="1.4" fill="#975316">
            {teaLabel.toUpperCase()}
          </text>
          <text x={cx} y={labelY + 50} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="7" fontWeight="700" letterSpacing="1" fill="#B08A55">
            {stageInfo.emoji} {stageInfo.label.toUpperCase()}
          </text>
          {l.tagline && (
            <text x={cx} y={labelY + 64} textAnchor="middle" style={{ fontFamily: "var(--font-sans)" }} fontSize="6.8" fontWeight="700" fontStyle="italic" fill="#8A6438">
              {l.tagline.length > 28 ? `${l.tagline.slice(0, 27)}…` : l.tagline}
            </text>
          )}
          <rect x={cx - 16} y={labelY - 4} width="32" height="9" fill="#f4e8c6" opacity="0.55" transform={`rotate(2 ${cx} ${labelY})`} />
        </g>

        {/* ночь: банка тускнеет */}
        {sleeping && <rect x="0" y="0" width="320" height="400" fill="#0b1236" opacity="0.38" />}
      </g>

      {/* ============ стекло: передний план ============ */}
      <path d={jar.path} fill={url("glass")} />
      {/* внутренний край стекла (толщина) */}
      <g clipPath={url("clip")}>
        <path d={jar.path} fill="none" stroke="#bff0df" strokeWidth="12" opacity="0.22" />
        <path d={jar.path} fill="none" stroke="#fff" strokeWidth="4" opacity="0.14" />
        {/* толстое дно */}
        <rect x="0" y={jar.bottom - 16} width="320" height="24" fill="#fff" opacity="0.1" />
        <path d={`M${f(cx - jar.halfAt(jar.bottom - 14))} ${jar.bottom - 14} Q${cx} ${jar.bottom - 6} ${f(cx + jar.halfAt(jar.bottom - 14))} ${jar.bottom - 14}`} stroke="#fff" strokeWidth="2" fill="none" opacity="0.4" />
        {/* окно-софтбокс слева */}
        <path d={stripe(0.9, 14, jar.top + 36, jar.bottom - 34)} fill={url("shine")} opacity="0.7" />
        <path d={stripe(0.66, 5, jar.top + 46, jar.top + bodyH * 0.42)} fill="#fff" opacity="0.5" />
        <path d={stripeR(0.9, 6, jar.top + 50, jar.bottom - 52)} fill="#fff" opacity="0.28" />
        <path d={stripeR(0.74, 2.5, jar.top + 70, jar.top + bodyH * 0.5)} fill="#fff" opacity="0.22" />
      </g>
      <path d={jar.path} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2.2" />
      <path d={jar.path} fill="none" stroke="rgba(160,225,210,0.5)" strokeWidth="0.8" transform="translate(0.6 0.6)" />

      {/* кромка горлышка (видна из-под тряпочки) */}
      <ellipse cx={cx} cy={top + 1} rx={jar.mouthW / 2 + 1} ry={(jar.mouthW / 2) * PERSP} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.4" />

      {/* трещины на стекле при пересыхании */}
      {dryJar && (
        <g stroke="rgba(255,255,255,0.55)" strokeWidth="1.4" fill="none" strokeLinecap="round">
          <path d={`M${f(cx - 60)} ${jar.bottom - 40} l10 -16 l-6 -14`} />
          <path d={`M${f(cx + 56)} ${jar.bottom - 60} l-12 -14 l4 -12`} />
        </g>
      )}

      {/* отпечатки и пыль на стекле */}
      {filth > 0.12 && (
        <g fill="#d8c79c" opacity={0.12 + filth * 0.3}>
          <ellipse cx={cx + surfHalf * 0.45} cy={teaY + 60} rx="16" ry="22" filter={url("smudge")} />
          <ellipse cx={cx - surfHalf * 0.5} cy={jar.bottom - 90} rx="12" ry="26" filter={url("smudge")} />
          <ellipse cx={cx + 10} cy={jar.bottom - 40} rx="26" ry="9" filter={url("smudge")} />
          {[0.12, 0.35, 0.55, 0.75, 0.88].map((k, i) => (
            <circle key={`ds${i}`} cx={cx - surfHalf + surfHalf * 2 * k} cy={teaY + 30 + i * 22} r={1.2 + (i % 2)} />
          ))}
        </g>
      )}

      {/* ============ тряпочка + резинка ============ */}
      <g>
        <path d={clothPath} fill="#1a0b03" opacity="0.2" transform="translate(1.5 2.5)" filter={url("soft")} />
        <path d={clothPath} fill={url("cloth")} />
        <path d={clothPath} fill="#fff" filter={url("fabric")} opacity="0.4" style={{ mixBlendMode: "multiply" }} />
        <path d={clothPath} fill={url("gauze")} opacity="0.28" />
        <ellipse cx={cx} cy={top + 1} rx={hw - 1.5} ry={cry} fill={url("clothTop")} />
        <ellipse cx={cx} cy={top + 1} rx={hw - 1.5} ry={cry} fill={url("gauze")} opacity="0.3" />
        <ellipse cx={cx - hw * 0.25} cy={top - cry * 0.3} rx={hw * 0.45} ry={cry * 0.4} fill="#fff" opacity="0.4" filter={url("blur2")} />
        {folds.map((fd, i) => (
          <line key={`fd${i}`} x1={fd.x} y1={fd.y1} x2={fd.x + (i % 2 ? 2 : -2)} y2={fd.y2} stroke="#6b5530" strokeWidth="2.6" strokeLinecap="round" opacity={fd.o} />
        ))}
        <path d={clothPath} fill="none" stroke="#c9b383" strokeWidth="1" opacity="0.8" />
        <path d={bandPath} fill="none" stroke="#5a1f12" strokeWidth="5" strokeLinecap="round" />
        <path d={bandPath} fill="none" stroke="#b5482c" strokeWidth="3" strokeLinecap="round" />
        <path d={bandPath} fill="none" stroke="#f08a66" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" transform="translate(0 -1)" />
      </g>

      {/* мухи-дрозофилы */}
      {showFlies &&
        [0, 1].map((i) => (
          <g key={`fl${i}`} opacity="0.85">
            <animateMotion
              dur={`${5 + i * 2.3}s`}
              repeatCount="indefinite"
              path={i ? "M240 120 c-30 -18 -60 12 -90 -6 s-30 24 -62 6 s30 -30 60 -14 s60 14 92 14" : "M96 150 c26 -22 56 -4 80 -26 s36 16 70 4 s-40 38 -74 20 s-48 -8 -76 2"}
            />
            <ellipse cx="0" cy="0" rx="2.4" ry="1.7" fill="#2a1a10" />
            <ellipse cx="-1.5" cy="-2.2" rx="2.6" ry="1.1" fill="#fff" opacity="0.6" transform="rotate(-20)">
              <animate attributeName="ry" values="1.1;0.3;1.1" dur="0.12s" repeatCount="indefinite" />
            </ellipse>
          </g>
        ))}

      {/* сон: звёзды и «z z z» */}
      {sleeping && (
        <g>
          <g fill="#FFE9C2" opacity="0.92" style={{ fontFamily: "var(--font-display)" }} fontWeight="800">
            <text x={cx + surfHalf + 6} y={top + 56} fontSize="17">z</text>
            <text x={cx + surfHalf + 20} y={top + 36} fontSize="13">z</text>
            <text x={cx + surfHalf + 32} y={top + 20} fontSize="9">z</text>
          </g>
          {[
            [40, 80, 5],
            [284, 120, 4],
            [30, 240, 3.2],
          ].map(([x, y, r], i) => (
            <Star key={`ns${i}`} cx={x} cy={y} r={r} fill="#CFE0FF" opacity={0.75} />
          ))}
        </g>
      )}

      {/* искры мифического гриба */}
      {mythic && (
        <g>
          {[
            [70, 120, 6],
            [262, 96, 5],
            [48, 250, 4],
            [276, 262, 5],
            [250, 180, 3.4],
          ].map(([x, y, r], i) => (
            <g key={`sp${i}`} className={`${uid}-tw`} style={{ animationDelay: `${i * 0.55}s` }}>
              <Star cx={x} cy={y} r={r} fill="#FFE28A" />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
