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
import { blobPath, mix, rndSeq, round, seedOf } from "./shapes";
import type { TankProps } from "./types";

// ===========================================================================
// WatercolorTank — «этюд» на бумаге: размытые пятна чая, тушь вместо контуров,
// затёки пигмента и мягкая зернистость. Никаких градиентных «стёкол»: всё
// строится из пятен (wash) и штрихов (ink), а край пятна «плывёт» благодаря
// одному фильтру с feTurbulence + feDisplacementMap.
// ===========================================================================

const PAPER = "#f8f1e4";
const INK = "#3c2e26";
const INK_SOFT = "#6b5949";

/** Дрожащий контур банки: точки по периметру со сдвигом по шуму. */
function wobblyJar(x: number, y: number, w: number, h: number, r: number, seed: number): string {
  const rnd = rndSeq(seed);
  const jitter = (v: number, amp = 1.6) => v + (rnd() - 0.5) * amp * 2;
  const step = 22;
  const pts: Array<[number, number]> = [];

  // правый бок сверху вниз
  for (let yy = y + r; yy <= y + h - r; yy += step) pts.push([jitter(x + w), jitter(yy)]);
  // низ
  for (let xx = x + w - r; xx >= x + r; xx -= step) pts.push([jitter(xx), jitter(y + h)]);
  // левый бок снизу вверх
  for (let yy = y + h - r; yy >= y + r; yy -= step) pts.push([jitter(x), jitter(yy)]);
  // горло
  for (let xx = x + r; xx <= x + w - r; xx += step) pts.push([jitter(xx), jitter(y)]);

  return pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${round(px)} ${round(py)}`).join(" ") + " Z";
}

export default function WatercolorTank({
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
  const filth = clamp(1 - clamp(cleanliness, 0, 100) / 60, 0, 1);
  const moldy = ailments.includes("mold");
  const sour = ailments.includes("sour");
  const dryJar = ailments.includes("dry");
  const teaLabel = TEA_TYPES[teaType]?.label ?? "Домашний чай";
  const safeName = name.length > 12 ? `${name.slice(0, 11)}…` : name;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);
  const accessory = l.accessory === "none" && elder && l.eyeStyle === "dot" ? "glasses" : l.accessory;

  const cx = shape.x + shape.w / 2;
  const top = shape.y;
  const bottom = shape.y + shape.h;
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = shape.y + shape.h * (0.16 + 0.56 * (1 - fill));
  // у колбы горло уже — рисуем поверхность по фактической ширине сосуда
  const span = shape.path ? 74 + (176 - 74) * clamp((teaY - (shape.y + 58)) / 248, 0, 1) : shape.w - 6;
  const spanX = shape.x + (shape.w - span) / 2;
  // ткань на горле не шире самого горла
  const clothW = shape.path ? 74 : shape.w - 14;
  const grown = growthPct / 100;
  // Рост: пятно расширяется, слои пигмента копятся по возрасту.
  const prx = (shape.w / 2 - 18) * (0.4 + grown * 0.6);
  const pry = prx * (0.3 + grown * 0.1);
  const layers = Math.max(1, Math.min(6, 1 + Math.floor(Number(ageDays) / 2)));
  const pellY = teaY - pry * 0.22;

  const uid = `wc-${l.jarShape}-${l.scobyTone}-${l.eyeStyle}-${l.accessory}-${l.pattern}-${mutation}-${Math.round(growthPct)}`;
  const seed = seedOf(uid);
  const rnd = rndSeq(seed);

  const eyeDX = prx * 0.32;
  const eyeDY = -pry * 0.05;
  const eyeR = clamp(prx * 0.1, 3.6, 9);
  const mouthW = prx * 0.16;
  const mouthY = pry * 0.34;

  const jarPath = shape.path ?? wobblyJar(shape.x, shape.y, shape.w, shape.h, Math.min(shape.rx, 34), seed);
  const blob = blobPath(seed + 7, prx, pry, 0.11, 26);
  const labelW = Math.min(140, shape.w - 34);
  const labelH = l.tagline ? 54 : 40;
  const labelX = cx - labelW / 2;
  const labelY = bottom - 30 - labelH;

  // пятна чая: три круга со смещением — так wash выглядит живым
  const washes = Array.from({ length: 5 }).map((_, i) => {
    const r2 = rndSeq(seed + 31 + i * 5);
    return { x: shape.x + 20 + r2() * (shape.w - 40), y: teaY + 30 + r2() * (bottom - teaY - 50), r: 30 + r2() * 40 };
  });

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, акварельный этюд, ${
        JAR_SHAPES[l.jarShape]?.label ?? "банка"
      }, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <filter id={`${uid}-rough`} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="3" seed={seed % 100} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={`${uid}-soft`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id={`${uid}-edge`} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed={(seed + 13) % 100} result="n2" />
          <feDisplacementMap in="SourceGraphic" in2="n2" scale="4.5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <pattern id={`${uid}-grain`} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.5" fill="#b9a78c" opacity="0.5" />
          <circle cx="4" cy="3.5" r="0.4" fill="#c9b79b" opacity="0.4" />
          <circle cx="2.6" cy="5" r="0.35" fill="#a9967c" opacity="0.35" />
        </pattern>
        <radialGradient id={`${uid}-paper`} cx="42%" cy="34%" r="72%">
          <stop offset="0%" stopColor="#fdfaf2" />
          <stop offset="70%" stopColor={PAPER} />
          <stop offset="100%" stopColor="#eee2cd" />
        </radialGradient>
        <radialGradient id={`${uid}-wash`} cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor={mix(liquidColor, "#ffffff", 0.35)} stopOpacity="0.62" />
          <stop offset="70%" stopColor={liquidColor} stopOpacity="0.5" />
          <stop offset="100%" stopColor={mix(liquidColor, "#3a1d08", 0.35)} stopOpacity="0.34" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          {shape.path ? (
            <path d={shape.path} />
          ) : (
            <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} />
          )}
        </clipPath>
      </defs>

      {/* ---------- бумага ---------- */}
      <rect width="320" height="400" fill={`url(#${uid}-paper)`} />
      <rect width="320" height="400" fill={`url(#${uid}-grain)`} opacity="0.5" />
      <ellipse cx="160" cy="392" rx="118" ry="10" fill="#c9b79b" opacity="0.35" filter={`url(#${uid}-soft)`} />

      {/* ---------- пятно чая (wash) ---------- */}
      <g clipPath={`url(#${uid}-clip)`} filter={`url(#${uid}-rough)`}>
        <rect x={shape.x - 6} y={teaY} width={shape.w + 12} height={bottom - teaY + 6} fill={`url(#${uid}-wash)`} />
        {washes.map((w, i) => (
          <circle
            key={`wash-${i}`}
            cx={w.x}
            cy={w.y}
            r={w.r}
            fill={mix(liquidColor, i % 2 ? "#8a3d12" : "#ffffff", 0.3)}
            opacity="0.16"
          />
        ))}
        {sour && (
          <rect
            x={shape.x - 6}
            y={teaY}
            width={shape.w + 12}
            height={bottom - teaY + 6}
            fill="#9bbf5a"
            opacity="0.14"
          />
        )}
        {filth > 0.2 && (
          <rect
            x={shape.x - 6}
            y={teaY}
            width={shape.w + 12}
            height={bottom - teaY + 6}
            fill="#7a6242"
            opacity={filth * 0.16}
          />
        )}
      </g>

      {/* ---------- стекло: тушь ---------- */}
      <g stroke={INK} fill="none" strokeLinecap="round" strokeLinejoin="round" filter={`url(#${uid}-edge)`}>
        <path d={jarPath} strokeWidth="1.9" opacity="0.8" />
        <path d={jarPath} strokeWidth="1.2" opacity="0.28" transform="translate(1.8 2.2)" />
        <path
          d={`M${shape.x + 16} ${top + 34} q-3 ${shape.h * 0.3} 1 ${shape.h * 0.55}`}
          strokeWidth="3"
          opacity="0.3"
          stroke="#ffffff"
        />
        <path
          d={`M${shape.x + shape.w - 18} ${top + 40} q-2 ${shape.h * 0.24} 0 ${shape.h * 0.44}`}
          strokeWidth="2"
          opacity="0.22"
          stroke="#ffffff"
        />
        <path d={`M${spanX} ${teaY} q${span / 2} 5 ${span} 0`} strokeWidth="1.2" opacity="0.4" />
      </g>

      {/* ---------- ткань ---------- */}
      <g filter={`url(#${uid}-edge)`}>
        {/* полотно поверх горла */}
        <path
          d={`M${cx - clothW / 2} ${top + 10} C${cx - clothW / 2 + 4} ${top - 12} ${cx + clothW / 2 - 4} ${top - 12} ${cx + clothW / 2} ${top + 10} C${cx + clothW * 0.3} ${
            top + 22
          } ${cx + clothW * 0.12} ${top + 18} ${cx} ${top + 24} C${cx - clothW * 0.14} ${top + 18} ${cx - clothW * 0.3} ${top + 22} ${cx - clothW / 2} ${top + 10} Z`}
          fill={mix(tone.light, "#ecd9b0", 0.55)}
          opacity="0.9"
        />
        {/* подол и складки */}
        <path
          d={`M${cx - clothW / 2} ${top + 10} C${cx - clothW / 2 + 4} ${top - 12} ${cx + clothW / 2 - 4} ${top - 12} ${cx + clothW / 2} ${top + 10}`}
          fill="none"
          stroke={INK}
          strokeWidth="1.5"
          opacity="0.55"
          strokeLinecap="round"
        />
        <path
          d={`M${cx - clothW * 0.3} ${top + 14} q${clothW * 0.16} -8 ${clothW * 0.3} -2`}
          fill="none"
          stroke={INK_SOFT}
          strokeWidth="1"
          opacity="0.4"
          strokeLinecap="round"
        />
        {/* узелок сбоку */}
        <path
          d={`M${cx + clothW * 0.42} ${top + 2} q9 12 -3 22`}
          fill="none"
          stroke={INK_SOFT}
          strokeWidth="1.2"
          opacity="0.5"
          strokeLinecap="round"
        />
      </g>

      {/* ---------- SCOBY ---------- */}
      {!spore && (
        // clipPath считается в системе координат самого элемента: обрезаем во
        // внешней группе, а translate держим внутри — иначе гриб уезжает из кадра.
        <g clipPath={`url(#${uid}-clip)`}>
          <g transform={`translate(${round(cx)} ${round(pellY)})`}>
            <g className="wc-sway">
              <g filter={`url(#${uid}-edge)`}>
                {/* тень-затёк под желе */}
                <ellipse
                  cx="0"
                  cy={round(pry * 0.5)}
                  rx={round(prx * 0.95)}
                  ry={round(pry * 0.5)}
                  fill={tone.edge}
                  opacity="0.25"
                />
                {/* основное пятно */}
                <path d={blob} fill={tone.mid} opacity="0.92" />
                {/* подсветка сверху */}
                <path
                  d={blob}
                  transform={`translate(${round(-prx * 0.06)} ${round(-pry * 0.14)}) scale(0.86)`}
                  fill={tone.light}
                  opacity="0.85"
                />
                {/* затёки пигмента */}
                {Array.from({ length: 4 }).map((_, i) => {
                  const r2 = rndSeq(seed + 61 + i * 3);
                  const bx = (r2() - 0.5) * prx * 1.5;
                  const by = (r2() - 0.5) * pry * 1.2;
                  return (
                    <circle
                      key={`bloom-${i}`}
                      cx={round(bx)}
                      cy={round(by)}
                      r={round(4 + r2() * 7)}
                      fill={tone.dark}
                      opacity="0.16"
                    />
                  );
                })}
                {/* тёмный край снизу — «мокрый» контур */}
                <path d={blob} fill="none" stroke={tone.edge} strokeWidth="1.6" opacity="0.5" />
              </g>

              <g filter={`url(#${uid}-rough)`}>
                {/* узор поверх пятна */}
                {l.pattern === "spots" &&
                  Array.from({ length: 5 }).map((_, i) => {
                    const r2 = rndSeq(seed + 81 + i * 4);
                    return (
                      <circle
                        key={`sp-${i}`}
                        cx={round((r2() - 0.5) * prx * 1.5)}
                        cy={round(pry * 0.45 + (r2() - 0.5) * pry * 0.6)}
                        r={round(3 + r2() * 4)}
                        fill={accent}
                        opacity="0.2"
                      />
                    );
                  })}
                {/* слои пигмента — по одному за ~2 суток */}
                {Array.from({ length: layers }).map((_, i) => {
                  const k = 0.95 - (i / (layers + 1)) * 0.66;
                  return (
                    <ellipse
                      key={`rg-${i}`}
                      cx="0"
                      cy={round(pry * 0.08)}
                      rx={round(prx * k)}
                      ry={round(pry * k)}
                      fill="none"
                      stroke={tone.edge}
                      strokeWidth="1.1"
                      opacity={0.24 - i * 0.02}
                    />
                  );
                })}
                {l.pattern === "stripes" &&
                  [-0.5, 0, 0.5].map((k, i) => (
                    <path
                      key={`st-${i}`}
                      d={`M${round(-prx * 0.8)} ${round(pry * k)} q${round(prx * 0.8)} ${round(pry * 0.25)} ${round(prx * 1.6)} 0`}
                      fill="none"
                      stroke={accent}
                      strokeWidth="2.4"
                      opacity="0.22"
                      strokeLinecap="round"
                    />
                  ))}
                {l.pattern === "stars" &&
                  [-0.6, 0, 0.6].map((k, i) => (
                    <g
                      key={`sr-${i}`}
                      transform={`translate(${round(prx * k * 0.85)} ${round(pry * 0.55 + k * 4)})`}
                      fill={accent}
                      opacity="0.3"
                    >
                      <circle cx="0" cy="0" r={round(2.4 + i)} />
                      <circle cx={round(4 + i)} cy={round(-3)} r={round(1.4 + i * 0.4)} />
                    </g>
                  ))}
                {/* плесень */}
                {moldy &&
                  [0, 1, 2].map((i) => (
                    <circle
                      className={i === 0 ? "mold-spread" : undefined}
                      key={`mold-${i}`}
                      cx={round(-prx * 0.5 + i * prx * 0.5)}
                      cy={round(-pry * 0.4 + i * pry * 0.25)}
                      r={round(6 + i * 3)}
                      fill="#8a9a4e"
                      opacity="0.3"
                    />
                  ))}
              </g>

              {/* лицо: тушь */}
              <g stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round">
                {sleeping || sad || l.eyeStyle === "sleepy" ? (
                  <>
                    <path
                      d={`M${round(-eyeDX - eyeR)} ${round(eyeDY)} q${round(eyeR)} ${round(eyeR * 0.8)} ${round(eyeR * 2)} 0`}
                    />
                    <path
                      d={`M${round(eyeDX - eyeR)} ${round(eyeDY)} q${round(eyeR)} ${round(eyeR * 0.8)} ${round(eyeR * 2)} 0`}
                    />
                  </>
                ) : l.eyeStyle === "heart" ? (
                  <>
                    {[-1, 1].map((side) => (
                      <path
                        key={side}
                        d={`M${round(side * eyeDX)} ${round(eyeDY + eyeR * 0.7)} C${round(side * eyeDX - eyeR * 1.3)} ${round(eyeDY - eyeR * 0.5)} ${round(
                          side * eyeDX - eyeR * 0.5,
                        )} ${round(eyeDY - eyeR * 1.3)} ${round(side * eyeDX)} ${round(eyeDY - eyeR * 0.45)} C${round(side * eyeDX + eyeR * 0.5)} ${round(
                          eyeDY - eyeR * 1.3,
                        )} ${round(side * eyeDX + eyeR * 1.3)} ${round(eyeDY - eyeR * 0.5)} ${round(side * eyeDX)} ${round(eyeDY + eyeR * 0.7)}`}
                        fill={mix(INK, "#b04a5a", 0.5)}
                        stroke="none"
                      />
                    ))}
                  </>
                ) : l.eyeStyle === "star" ? (
                  [-1, 1].map((side) => (
                    <g key={side} stroke="none" fill={INK}>
                      <circle cx={round(side * eyeDX)} cy={round(eyeDY)} r={round(eyeR * 0.9)} />
                      <circle
                        cx={round(side * eyeDX - eyeR * 0.3)}
                        cy={round(eyeDY - eyeR * 0.35)}
                        r={round(eyeR * 0.28)}
                        fill="#fdf8ee"
                      />
                    </g>
                  ))
                ) : l.eyeStyle === "sparkle" ? (
                  [-1, 1].map((side) => (
                    <g key={side}>
                      <circle
                        cx={round(side * eyeDX)}
                        cy={round(eyeDY)}
                        r={round(eyeR * 1.05)}
                        fill={INK}
                        stroke="none"
                      />
                      <circle
                        cx={round(side * eyeDX + eyeR * 0.35)}
                        cy={round(eyeDY - eyeR * 0.4)}
                        r={round(eyeR * 0.3)}
                        fill="#fdf8ee"
                        stroke="none"
                      />
                      <circle
                        cx={round(side * eyeDX - eyeR * 0.35)}
                        cy={round(eyeDY + eyeR * 0.35)}
                        r={round(eyeR * 0.18)}
                        fill="#fdf8ee"
                        stroke="none"
                      />
                    </g>
                  ))
                ) : (
                  <g fill={INK} stroke="none">
                    <ellipse cx={round(-eyeDX)} cy={round(eyeDY)} rx={round(eyeR * 0.8)} ry={round(eyeR)} fill={INK} />
                    <ellipse cx={round(eyeDX)} cy={round(eyeDY)} rx={round(eyeR * 0.8)} ry={round(eyeR)} fill={INK} />
                    <circle
                      cx={round(-eyeDX + eyeR * 0.3)}
                      cy={round(eyeDY - eyeR * 0.4)}
                      r={round(eyeR * 0.26)}
                      fill="#fdf8ee"
                    />
                    <circle
                      cx={round(eyeDX + eyeR * 0.3)}
                      cy={round(eyeDY - eyeR * 0.4)}
                      r={round(eyeR * 0.26)}
                      fill="#fdf8ee"
                    />
                  </g>
                )}

                {!sleeping && (
                  <>
                    {/* румянец — лёгкий затёк */}
                    <ellipse
                      cx={round(-eyeDX - eyeR * 1.6)}
                      cy={round(eyeDY + eyeR * 1.5)}
                      rx={round(eyeR * 0.9)}
                      ry={round(eyeR * 0.55)}
                      fill={mix(tone.edge, "#c06070", 0.6)}
                      opacity="0.35"
                      stroke="none"
                    />
                    <ellipse
                      cx={round(eyeDX + eyeR * 1.6)}
                      cy={round(eyeDY + eyeR * 1.5)}
                      rx={round(eyeR * 0.9)}
                      ry={round(eyeR * 0.55)}
                      fill={mix(tone.edge, "#c06070", 0.6)}
                      opacity="0.35"
                      stroke="none"
                    />
                  </>
                )}

                {sleeping ? null : happy ? (
                  <path
                    d={`M${round(-mouthW)} ${round(mouthY)} Q0 ${round(mouthY + mouthW * 1.1)} ${round(mouthW)} ${round(mouthY)}`}
                    strokeWidth="2"
                  />
                ) : (
                  <path
                    d={
                      sad
                        ? `M${round(-mouthW)} ${round(mouthY + mouthW * 0.5)} Q0 ${round(mouthY - mouthW * 0.3)} ${round(mouthW)} ${round(mouthY + mouthW * 0.5)}`
                        : `M${round(-mouthW)} ${round(mouthY)} q${round(mouthW)} ${round(mouthW * 0.5)} ${round(mouthW * 2)} 0`
                    }
                    strokeWidth="1.6"
                  />
                )}

                {/* аксессуары */}
                {accessory === "glasses" && (
                  <g strokeWidth="1.5">
                    <circle cx={round(-eyeDX)} cy={round(eyeDY)} r={round(eyeR * 1.9)} />
                    <circle cx={round(eyeDX)} cy={round(eyeDY)} r={round(eyeR * 1.9)} />
                    <path d={`M${round(-eyeDX + eyeR * 1.9)} ${round(eyeDY)} h${round(eyeDX * 2 - eyeR * 3.8)}`} />
                  </g>
                )}
                {accessory === "bow" && (
                  <g transform={`translate(${round(-prx * 0.55)} ${round(-pry * 0.9)})`} strokeWidth="1.5">
                    <path d="M0 0 L-14 -7 L-14 7 Z" fill={mix(INK, "#c06070", 0.6)} />
                    <path d="M0 0 L14 -7 L14 7 Z" fill={mix(INK, "#c06070", 0.6)} />
                    <circle cx="0" cy="0" r="2.4" fill={INK} />
                  </g>
                )}
                {accessory === "hat" && (
                  <g transform={`translate(0 ${round(-pry * 1.02)})`} strokeWidth="1.5">
                    <path d="M-24 -6 h48" />
                    <path d="M-15 -6 v-18 q15 -6 30 0 v18" />
                    <path d="M-15 -16 h30" opacity="0.6" />
                  </g>
                )}
                {accessory === "flower" && (
                  <g transform={`translate(${round(prx * 0.5)} ${round(-pry * 0.92)})`} strokeWidth="1.3">
                    {[0, 72, 144, 216, 288].map((deg) => (
                      <ellipse
                        key={deg}
                        cx="0"
                        cy="-6"
                        rx="3.4"
                        ry="6"
                        transform={`rotate(${deg})`}
                        fill={mix(tone.light, "#f0b6b6", 0.5)}
                      />
                    ))}
                    <circle cx="0" cy="0" r="2.6" fill="#e2a83c" stroke="none" />
                  </g>
                )}
                {accessory === "cap" && (
                  <g transform={`translate(0 ${round(-pry * 1.02)})`} strokeWidth="1.5">
                    <path d="M-25 2 Q-20 -16 0 -16 Q20 -16 25 2 Z" fill={mix(accent, "#ffffff", 0.35)} />
                    <path d="M22 0 q14 -3 16 4" />
                  </g>
                )}

                {mythic && accessory !== "hat" && (
                  <g
                    transform={`translate(0 ${round(-Math.min(pry * 0.72, Math.max(10, pellY - (top + 30))))})`}
                    strokeWidth="1.4"
                  >
                    <path d="M-16 2 L-16 -9 L-7 -3 L0 -14 L7 -3 L16 -9 L16 2 Z" fill="#e8c66a" />
                  </g>
                )}

                {baby && (
                  <g transform={`translate(0 ${round(-pry * 0.95)})`} strokeWidth="1.4">
                    <path d="M0 0 v-13" />
                    <path d="M0 -9 q-8 -3 -10 -10" fill="#9bbf5a" />
                    <path d="M0 -11 q8 -4 10 -11" fill="#9bbf5a" />
                  </g>
                )}
              </g>
            </g>
          </g>
        </g>
      )}

      {/* ---------- спора ---------- */}
      {spore && (
        <g transform={`translate(${round(cx)} ${round(teaY + 52)})`}>
          <g className="wc-sway">
            <g className="wc-bloom">
              <g filter={`url(#${uid}-rough)`}>
                <ellipse
                  cx="0"
                  cy="0"
                  rx={round(24 + hatchProgress * 14)}
                  ry={round(28 + hatchProgress * 14)}
                  fill={tone.mid}
                  opacity="0.7"
                />
                <ellipse
                  cx={round(-6)}
                  cy={round(-6)}
                  rx={round(14 + hatchProgress * 8)}
                  ry={round(16 + hatchProgress * 8)}
                  fill={tone.light}
                  opacity="0.8"
                />
              </g>
              <g stroke={INK} fill="none" strokeWidth="1.4" strokeLinecap="round">
                <path d={`M-10 ${round(-6 + hatchProgress * 4)} l6 7 l-3 7`} />
                <path d={`M${round(5 + hatchProgress * 4)} ${round(-2 + hatchProgress * 3)} l5 6`} opacity="0.7" />
              </g>
            </g>
            <text
              x="0"
              y={round(-42 - hatchProgress * 4)}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill={INK_SOFT}
              style={{ fontFamily: "var(--font-sans)" }}
            >
              {Math.round(hatchProgress * 100)}%
            </text>
          </g>
        </g>
      )}

      {/* ---------- грязь и сухость ---------- */}
      {filth > 0.3 && (
        <g opacity={0.1 + filth * 0.18} filter={`url(#${uid}-rough)`}>
          {[0.22, 0.5, 0.76].map((k, i) => (
            <ellipse key={`sm-${i}`} cx={shape.x + shape.w * k} cy={top + 60 + i * 46} rx="14" ry="18" fill="#8a7455" />
          ))}
        </g>
      )}
      {dryJar && (
        <g
          className="dry-crack"
          stroke={INK_SOFT}
          strokeWidth="1.2"
          fill="none"
          opacity="0.5"
          filter={`url(#${uid}-edge)`}
        >
          {/* просевшая кромка чая — сухая волнистая линия */}
          <path
            d={`M${shape.x + 5} ${teaY + (bottom - teaY) * 0.42} q${shape.w * 0.25} 7 ${shape.w * 0.5} 0 q${shape.w * 0.25} -7 ${shape.w * 0.5} 0`}
            opacity="0.6"
          />
          <path d={`M${shape.x + shape.w * 0.26} ${teaY + (bottom - teaY) * 0.6} l8 -13 l-4 -10`} />
          <path d={`M${shape.x + shape.w * 0.7} ${teaY + (bottom - teaY) * 0.52} l-9 -11 l3 -9`} />
        </g>
      )}

      {/* ---------- этикетка ---------- */}
      <ellipse
        cx={cx}
        cy={labelY + labelH}
        rx={labelW * 0.5}
        ry="5"
        fill="#8a7455"
        opacity="0.18"
        filter={`url(#${uid}-soft)`}
      />
      <g
        transform={`translate(${round(labelX)} ${round(labelY)}) rotate(-2 ${round(labelW / 2)} ${round(labelH / 2)})`}
      >
        <rect width={labelW} height={labelH} rx="3" fill="#fbf5e8" opacity="0.97" />
        <rect
          x="2.5"
          y="2.5"
          width={labelW - 5}
          height={labelH - 5}
          rx="1"
          fill="none"
          stroke={INK_SOFT}
          strokeWidth="1"
          opacity="0.55"
        />
        <text
          x={labelW / 2}
          y={18}
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill={INK}
          style={{ fontFamily: "var(--font-display)" }}
        >
          {safeName}
        </text>
        <text
          x={labelW / 2}
          y={31}
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="600"
          fill={INK_SOFT}
          style={{ fontFamily: "var(--font-sans)" }}
        >
          {teaLabel}
        </text>
        {l.tagline && (
          <text
            x={labelW / 2}
            y={42}
            textAnchor="middle"
            fontSize="7"
            fontWeight="600"
            fill={INK_SOFT}
            opacity="0.8"
            style={{ fontFamily: "var(--font-sans)", fontStyle: "italic" }}
          >
            {l.tagline.length > 26 ? `${l.tagline.slice(0, 25)}…` : l.tagline}
          </text>
        )}
      </g>

      {/* ---------- сон ---------- */}
      {sleeping && (
        <g fill={INK_SOFT} style={{ fontFamily: "var(--font-display)" }} fontWeight="700" opacity="0.7">
          <text x={cx + shape.w * 0.26} y={top + shape.h * 0.26} fontSize="13" className="zzz">
            z
          </text>
          <text
            x={cx + shape.w * 0.34}
            y={top + shape.h * 0.2}
            fontSize="9"
            className="zzz"
            style={{ animationDelay: "0.9s" }}
          >
            z
          </text>
        </g>
      )}
    </svg>
  );
}
