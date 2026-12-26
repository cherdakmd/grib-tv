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

// ===========================================================================
// ToonTank — the cartoon SCOBY in its jar, fully parametrized by the studio:
// jar shape, SCOBY colour, eyes, accessory, pattern and bubble intensity.
// Used by the simulator, the collection, the editor preview and the OBS overlay.
// ===========================================================================

const BUBBLES = [
  { cx: 92, r: 3.4, dur: 5.4, begin: 0 },
  { cx: 112, r: 2.2, dur: 4.6, begin: 1.2 },
  { cx: 132, r: 4.1, dur: 6.2, begin: 0.6 },
  { cx: 150, r: 2.6, dur: 4.2, begin: 2.1 },
  { cx: 170, r: 3.6, dur: 5.8, begin: 0.3 },
  { cx: 188, r: 2.1, dur: 4.9, begin: 1.7 },
  { cx: 208, r: 3.1, dur: 6.6, begin: 2.8 },
  { cx: 222, r: 2.4, dur: 4.4, begin: 0.9 },
  { cx: 102, r: 1.8, dur: 3.9, begin: 2.6 },
  { cx: 142, r: 1.9, dur: 4.1, begin: 3.2 },
  { cx: 180, r: 1.7, dur: 3.7, begin: 2.4 },
  { cx: 214, r: 1.8, dur: 4.3, begin: 3.6 },
];

const SPOTS = [
  { x: -46, y: -6, r: 5 },
  { x: 44, y: 2, r: 4 },
  { x: -12, y: 14, r: 3.4 },
  { x: 26, y: -16, r: 3 },
  { x: -60, y: 12, r: 2.8 },
];

import type { TankProps } from "./types";

export type { TankProps };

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

function Eyes({ style, happy, ink }: { style: string; happy: boolean; ink: string }) {
  if (style === "sleepy") {
    return (
      <g stroke={ink} strokeWidth="3.2" fill="none" strokeLinecap="round">
        <path d="M-26 -2 q6 6 12 0" />
        <path d="M14 -2 q6 6 12 0" />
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
        <Star cx={-20} cy={-4} r={7} fill={ink} />
        <Star cx={20} cy={-4} r={7} fill={ink} />
      </g>
    );
  }
  if (style === "sparkle") {
    return (
      <g>
        <circle cx="-20" cy="-4" r={happy ? 6.2 : 5.4} fill={ink} />
        <circle cx="20" cy="-4" r={happy ? 6.2 : 5.4} fill={ink} />
        <circle cx="-17.6" cy="-6.8" r="2.2" fill="#FFFFFF" />
        <circle cx="22.4" cy="-6.8" r="2.2" fill="#FFFFFF" />
        <circle cx="-23.2" cy="-1.4" r="1" fill="#FFFFFF" />
        <circle cx="16.8" cy="-1.4" r="1" fill="#FFFFFF" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="-20" cy="-4" r={happy ? 5.2 : 4.4} fill={ink} />
      <circle cx="20" cy="-4" r={happy ? 5.2 : 4.4} fill={ink} />
      <circle cx="-18.2" cy="-6" r="1.7" fill="#FFFFFF" />
      <circle cx="21.8" cy="-6" r="1.7" fill="#FFFFFF" />
    </g>
  );
}

function Accessory({ kind, edge }: { kind: string; edge: string }) {
  switch (kind) {
    case "glasses":
      return (
        <g fill="rgba(255,255,255,0.1)" stroke="#6B4A22" strokeWidth="2.4">
          <circle cx="-20" cy="-4" r="11.5" />
          <circle cx="20" cy="-4" r="11.5" />
          <path d="M-8.5 -4 h17" fill="none" />
          <path d="M-31.5 -5 l-9 -3" fill="none" strokeLinecap="round" />
          <path d="M31.5 -5 l9 -3" fill="none" strokeLinecap="round" />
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
      return <circle cx="0" cy="0" r="0.1" fill={edge} />;
  }
}

function Pattern({ kind, edge, toneDark, accent }: { kind: string; edge: string; toneDark: string; accent: string }) {
  switch (kind) {
    case "spots":
      return (
        <g>
          {[
            { x: -44, y: -8, r: 5 },
            { x: -14, y: 12, r: 3.6 },
            { x: 34, y: 4, r: 4.4 },
            { x: 56, y: -10, r: 3 },
          ].map((s) => (
            <circle key={`${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} fill={edge} opacity="0.45" />
          ))}
        </g>
      );
    case "stripes":
      return (
        <g stroke={edge} strokeWidth="3" opacity="0.35" strokeLinecap="round">
          <path d="M-66 4 q66 -14 132 0" fill="none" />
          <path d="M-56 16 q56 -10 112 0" fill="none" />
          <path d="M-40 -14 q40 -8 80 0" fill="none" />
        </g>
      );
    case "rings":
      return (
        <g fill="none" stroke={edge} strokeWidth="2" opacity="0.4">
          <ellipse cx="0" cy="2" rx="66" ry="24" />
          <ellipse cx="0" cy="2" rx="46" ry="16" />
          <ellipse cx="0" cy="2" rx="26" ry="9" />
        </g>
      );
    case "stars":
      return (
        <g>
          <Star cx={-40} cy={-6} r={6} fill={accent} opacity={0.85} />
          <Star cx={30} cy={8} r={5} fill={accent} opacity={0.8} />
          <Star cx={50} cy={-14} r={4} fill={toneDark} opacity={0.7} />
          <Star cx={-14} cy={18} r={3.4} fill={accent} opacity={0.7} />
        </g>
      );
    default:
      return null;
  }
}

export default function ToonTank({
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
  const scobyScale = (0.6 + (growthPct / 100) * 0.66) * Math.min(1, shape.w / 204);
  const happy = happiness >= 66;
  const sad = happiness < 38;
  const elder = stage === "elder" || ageDays >= 14;
  const old = ageDays >= 4 && !elder;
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

  const uid = `tank-${l.jarShape}-${l.scobyTone}-${l.eyeStyle}-${l.pattern}-${l.accessory}-${mutation}`;
  // Уровень чая: банка наполняется от чая и испаряется со временем.
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = Math.round(shape.y + shape.h * (0.16 + 0.56 * (1 - fill)));
  const labelW = Math.min(150, shape.w - 26);
  const labelH = l.tagline ? 76 : 58;
  const labelX = 160 - labelW / 2;
  const labelY = shape.y + shape.h - 24 - labelH;
  const ink = "#3A1E0D";

  const fizz = clamp(l.fizz, 1, 10);
  const bubbleCount = Math.round(2 + (fizz / 10) * 10);
  const speed = 1.35 - fizz * 0.07;
  const innerLeft = shape.x + 18;
  const innerWidth = shape.w - 36;

  const clip = shape.path ? (
    <path d={shape.path} />
  ) : (
    <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} />
  );

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, ${JAR_SHAPES[l.jarShape]?.label ?? "банка"}, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="46%" r="55%">
          <stop offset="0%" stopColor={mythic ? "#ffd166" : accent} stopOpacity="0.5" />
          <stop offset="60%" stopColor={accent} stopOpacity="0.16" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-scoby`} x1="0" y1="-30" x2="0" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={tone.light} />
          <stop offset="55%" stopColor={tone.mid} />
          <stop offset="100%" stopColor={tone.dark} />
        </linearGradient>
        <linearGradient id={`${uid}-crown`} x1="0" y1="-24" x2="0" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE28A" />
          <stop offset="100%" stopColor="#E0A52E" />
        </linearGradient>
        <clipPath id={`${uid}-clip`}>{clip}</clipPath>
      </defs>

      {/* ambient aura */}
      <ellipse cx="160" cy="214" rx="152" ry="172" fill={`url(#${uid}-aura)`} className="glow-pulse" />

      {/* table shadow */}
      <ellipse cx="160" cy="374" rx="98" ry="15" fill="#241206" opacity="0.3" />

      {/* glass body base */}
      {shape.path ? (
        <path d={shape.path} fill="rgba(255,255,255,0.14)" />
      ) : (
        <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} fill="rgba(255,255,255,0.14)" />
      )}

      {/* clipped contents */}
      <g clipPath={`url(#${uid}-clip)`}>
        {/* tea volume */}
        <rect x="0" y={teaY} width="320" height={Math.max(0, 400 - teaY)} fill={liquidColor} />
        <rect x="0" y={teaY + 90} width="320" height="200" fill="#2A1206" opacity="0.16" />
        <ellipse cx="160" cy={teaY} rx={shape.w / 2 - 2} ry="9.5" fill={liquidColor} />
        <ellipse cx="160" cy={teaY - 1.5} rx={shape.w / 2 - 8} ry="6.5" fill="#FFFFFF" opacity="0.16" />

        {/* перекис: уксусный оттенок и острые пузыри */}
        {sour && (
          <g>
            <rect x="0" y={teaY} width="320" height={Math.max(0, 400 - teaY)} fill="#7A3B12" opacity="0.22" />
            {[0.18, 0.36, 0.62, 0.8].map((k, i) => (
              <path
                key={`sour-${i}`}
                d={`M${shape.x + shape.w * k} ${teaY + 60 + i * 26} l6 -14 l6 14 z`}
                fill="#FFD9A0"
                opacity="0.35"
              />
            ))}
          </g>
        )}

        {/* налёт и муть: чем грязнее банка, тем гуще плёнка */}
        {filth > 0 && (
          <g>
            <rect
              x="0"
              y={teaY}
              width="320"
              height={Math.max(0, 400 - teaY)}
              fill="#6B5230"
              opacity={0.12 + filth * 0.28}
            />
            <ellipse cx="160" cy={teaY + 6} rx={shape.w / 2 - 6} ry="9" fill="#7C6A3A" opacity={0.25 + filth * 0.35} />
            {[0.22, 0.42, 0.62, 0.8, 0.34, 0.7].map((k, i) => (
              <circle
                key={`dirt-${i}`}
                cx={shape.x + 22 + (shape.w - 44) * k}
                cy={teaY + 40 + (shape.h * 0.5 * ((i % 3) + 1)) / 3}
                r={2 + filth * 2.4}
                fill="#4E3B1C"
                opacity={0.18 + filth * 0.35}
              />
            ))}
          </g>
        )}

        {/* rising bubbles */}
        {BUBBLES.slice(0, bubbleCount).map((b, i) => {
          const cx = innerLeft + ((b.cx - 92) / 130) * innerWidth;
          return (
            <circle
              key={`${uid}-b${i}`}
              cx={cx}
              cy={teaY + 168}
              r={b.r * (0.85 + fizz * 0.03)}
              fill="#FFE9C2"
              opacity="0"
            >
              <animate
                attributeName="cy"
                values={`${teaY + 172};${teaY + 8}`}
                dur={`${b.dur * speed}s`}
                begin={`${b.begin}s`}
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0;0.85;0.55;0"
                keyTimes="0;0.18;0.8;1"
                dur={`${b.dur * speed}s`}
                begin={`${b.begin}s`}
                repeatCount="indefinite"
              />
            </circle>
          );
        })}

        {/* спора: будущий гриб ещё внутри */}
        {spore && (
          <g className="scoby-bob">
            <g transform={`translate(160 ${teaY + 40}) scale(${0.7 + hatchProgress * 0.5})`}>
              <ellipse cx="0" cy="26" rx="52" ry="9" fill="#3A1E0D" opacity="0.2" />
              <ellipse cx="0" cy="0" rx="46" ry="52" fill={`url(#${uid}-scoby)`} stroke={tone.edge} strokeWidth="2.6" />
              <ellipse cx="-14" cy="-18" rx="14" ry="18" fill="#FFFFFF" opacity="0.28" />
              {/* трещины появляются по мере созревания */}
              <g
                stroke={tone.dark}
                strokeWidth="2.2"
                strokeLinecap="round"
                opacity={0.35 + hatchProgress * 0.5}
                fill="none"
              >
                <path d={`M-10 ${-26 + hatchProgress * 8} l6 12 l-5 10`} />
                <path d={`M12 ${-22 + hatchProgress * 6} l-4 14 l7 8`} />
              </g>
              <circle cx="-13" cy="4" r="3" fill={ink} opacity={Math.max(0, hatchProgress - 0.5) * 2} />
              <circle cx="13" cy="4" r="3" fill={ink} opacity={Math.max(0, hatchProgress - 0.5) * 2} />
            </g>
            <text
              x="160"
              y={teaY - 26}
              textAnchor="middle"
              fontSize="13"
              fontWeight="800"
              fill="#FFE9C2"
              opacity="0.85"
            >
              {Math.round(hatchProgress * 100)}%
            </text>
          </g>
        )}

        {/* SCOBY character */}
        {!spore && (
          <g className="scoby-bob">
            <g transform={`translate(160 ${teaY - 4}) scale(${scobyScale})`}>
              <ellipse cx="0" cy="18" rx="80" ry="11" fill="#3A1E0D" opacity="0.18" />
              <path
                d="M-82 2 C-82 -20 -58 -30 0 -30 C58 -30 82 -20 82 2 C82 24 58 32 0 32 C-58 32 -82 24 -82 2 Z"
                fill={`url(#${uid}-scoby)`}
                stroke={tone.edge}
                strokeWidth="2.4"
              />
              <path
                d="M-78 9 C-50 27 50 27 78 9 C74 25 52 31 0 31 C-52 31 -74 25 -78 9 Z"
                fill={tone.dark}
                opacity="0.55"
              />

              {/* patterns */}
              <Pattern kind={l.pattern} edge={tone.edge} toneDark={tone.dark} accent={accent} />

              {/* возрастные складки */}
              {(old || elder) && (
                <g stroke={tone.edge} strokeWidth="1.4" opacity={elder ? 0.5 : 0.32} fill="none">
                  <path d="M-46 -6 q10 6 20 0" />
                  <path d="M24 -8 q10 6 20 0" />
                  <path d="M-28 20 q12 5 24 0" />
                </g>
              )}

              {/* mutation spots */}
              {mutation > 0 &&
                SPOTS.map((s, i) => (
                  <circle
                    key={`m${i}`}
                    cx={s.x}
                    cy={s.y}
                    r={s.r}
                    fill={MUTATION_PALETTE[(mutation + i) % MUTATION_PALETTE.length]}
                    opacity="0.85"
                  />
                ))}

              {/* плесень: пушистые пятна */}
              {moldy && (
                <g className="mold-spread">
                  {[
                    { x: -58, y: -14, r: 13 },
                    { x: 48, y: 10, r: 15 },
                    { x: -20, y: -22, r: 10 },
                  ].map((p, i) => (
                    <g key={`mold-${i}`}>
                      <circle cx={p.x} cy={p.y} r={p.r} fill="#8FAE5A" opacity="0.55" />
                      <circle cx={p.x + 3} cy={p.y - 2} r={p.r * 0.55} fill="#B7CE7A" opacity="0.7" />
                      {[0, 60, 120, 180, 240, 300].map((deg) => (
                        <line
                          key={deg}
                          x1={p.x}
                          y1={p.y}
                          x2={p.x + Math.cos((deg * Math.PI) / 180) * (p.r + 5)}
                          y2={p.y + Math.sin((deg * Math.PI) / 180) * (p.r + 5)}
                          stroke="#7E9C4B"
                          strokeWidth="1.4"
                          opacity="0.6"
                          strokeLinecap="round"
                        />
                      ))}
                    </g>
                  ))}
                </g>
              )}

              {/* blush */}
              <ellipse cx="-34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5" />
              <ellipse cx="34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5" />

              <Eyes style={sleeping || sad ? "sleepy" : l.eyeStyle} happy={happy && !sleeping} ink={ink} />

              <Accessory kind={accessory} edge={tone.edge} />

              {/* mouth */}
              {happy ? (
                <>
                  <path d="M-13 9 Q0 25 13 9 Z" fill="#7A3B2E" />
                  <ellipse cx="0" cy="16.5" rx="5" ry="3.4" fill="#EF8F8F" />
                </>
              ) : sad ? (
                <path d="M-12 18 Q0 8 12 18" stroke="#4D2A12" strokeWidth="3.4" fill="none" strokeLinecap="round" />
              ) : (
                <path d="M-11 13 Q0 20 11 13" stroke="#4D2A12" strokeWidth="3.2" fill="none" strokeLinecap="round" />
              )}

              {/* baby sprout */}
              {baby && (
                <g>
                  <path d="M0 -30 V-42" stroke="#5F8F3E" strokeWidth="3" strokeLinecap="round" />
                  <path d="M0 -40 C-10 -42 -14 -50 -13 -55 C-6 -54 0 -49 0 -40 Z" fill="#7CB342" />
                  <path d="M0 -42 C10 -45 15 -53 14 -58 C7 -57 1 -51 0 -42 Z" fill="#9BD15F" />
                </g>
              )}

              {/* mythic crown */}
              {mythic && accessory !== "hat" && (
                <g transform="translate(0 -32)">
                  <path
                    d="M-23 2 L-23 -15 L-9 -5 L0 -22 L9 -5 L23 -15 L23 2 Z"
                    fill={`url(#${uid}-crown)`}
                    stroke="#A9740F"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <circle cx="-11.5" cy="-5" r="2.8" fill="#FF5A2C" />
                  <circle cx="0" cy="-11" r="3.2" fill="#9146FF" />
                  <circle cx="11.5" cy="-5" r="2.8" fill="#3FC978" />
                </g>
              )}
            </g>
          </g>
        )}

        {/* paper label */}
        <g>
          <rect
            x={labelX}
            y={labelY}
            width={labelW}
            height={labelH}
            rx="12"
            fill="#F9EEDA"
            stroke="#CBB184"
            strokeWidth="1.6"
          />
          <rect
            x={labelX + 6}
            y={labelY + 6}
            width={labelW - 12}
            height={labelH - 12}
            rx="8"
            fill="none"
            stroke="#E3D3AE"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <text
            x="160"
            y={labelY + 25}
            textAnchor="middle"
            style={{ fontFamily: "var(--font-display)" }}
            fontSize="12.5"
            fontWeight="800"
            fill="#572E13"
          >
            {safeName}
          </text>
          <text
            x="160"
            y={labelY + 41}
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
            x="160"
            y={labelY + 53}
            textAnchor="middle"
            style={{ fontFamily: "var(--font-sans)" }}
            fontSize="7.5"
            fontWeight="700"
            letterSpacing="1"
            fill="#B08A55"
          >
            {stageInfo.emoji} {stageInfo.label.toUpperCase()}
          </text>
          {l.tagline && (
            <text
              x="160"
              y={labelY + 67}
              textAnchor="middle"
              style={{ fontFamily: "var(--font-sans)" }}
              fontSize="7"
              fontWeight="700"
              fontStyle="italic"
              fill="#8A6438"
            >
              {l.tagline.length > 30 ? `${l.tagline.slice(0, 29)}…` : l.tagline}
            </text>
          )}
        </g>
      </g>

      {/* пересыхание: трещины по стеклу */}
      {dryJar && (
        <g className="dry-crack" stroke="rgba(255,255,255,0.55)" strokeWidth="1.6" fill="none" strokeLinecap="round">
          {/* просевшая кромка чая */}
          <path
            d={`M${shape.x + 5} ${teaY + (shape.y + shape.h - teaY) * 0.42} q${shape.w * 0.25} 7 ${shape.w * 0.5} 0 q${shape.w * 0.25} -7 ${shape.w * 0.5} 0`}
            opacity="0.6"
          />
          <path d={`M${shape.x + shape.w * 0.26} ${teaY + (shape.y + shape.h - teaY) * 0.62} l10 -16 l-6 -14`} />
          <path d={`M${shape.x + shape.w * 0.72} ${teaY + (shape.y + shape.h - teaY) * 0.52} l-12 -14 l4 -12`} />
        </g>
      )}

      {/* glass outline + highlights */}
      {shape.path ? (
        <path d={shape.path} fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="3" />
      ) : (
        <rect
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          rx={shape.rx}
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="3"
        />
      )}
      <rect
        x={shape.x + 16}
        y={shape.y + 20}
        width="15"
        height={shape.h * 0.79}
        rx="7.5"
        fill="#FFFFFF"
        opacity="0.2"
      />
      <rect x={shape.x + 20} y={shape.y + 26} width="5" height={shape.h * 0.2} rx="2.5" fill="#FFFFFF" opacity="0.38" />
      {[0.19, 0.29, 0.39, 0.49, 0.59].map((k) => (
        <line
          key={k}
          x1={shape.x + shape.w - 22}
          y1={shape.y + shape.h * k}
          x2={shape.x + shape.w - 10}
          y2={shape.y + shape.h * k}
          stroke="rgba(255,255,255,0.4)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ))}

      {/* cloth cover */}
      <path
        d={`M${shape.x - 8} ${shape.y + 8} C${shape.x + 10} ${shape.y - 20} ${shape.x + shape.w - 10} ${shape.y - 20} ${shape.x + shape.w + 8} ${shape.y + 8} L${shape.x + shape.w + 1} ${shape.y + 24} C${shape.x + shape.w - 26} ${shape.y + 5} ${shape.x + 26} ${shape.y + 5} ${shape.x - 1} ${shape.y + 24} Z`}
        fill="#EFE2C6"
        stroke="#D8C197"
        strokeWidth="2"
      />
      {[0.1, 0.22, 0.34, 0.66, 0.78, 0.9].map((k, i) => (
        <circle key={k} cx={shape.x + shape.w * k} cy={shape.y + (i % 2 ? 0 : 6)} r="2.2" fill="#D8C197" />
      ))}

      {/* сон: пузырьки «z z z» */}
      {sleeping && (
        <g fill="#FFE9C2" opacity="0.9" style={{ fontFamily: "var(--font-display)" }} fontWeight="800">
          <text x={shape.x + shape.w - 6} y={shape.y + 52} fontSize="16">
            z
          </text>
          <text x={shape.x + shape.w + 8} y={shape.y + 34} fontSize="12">
            z
          </text>
          <text x={shape.x + shape.w + 20} y={shape.y + 20} fontSize="9">
            z
          </text>
        </g>
      )}

      {/* лёгкая пыль на стекле */}
      {dirty && filth > 0.25 && (
        <g fill="#C9B48A" opacity={0.25 + filth * 0.35}>
          {[0.12, 0.35, 0.55, 0.75, 0.88].map((k, i) => (
            <circle key={`dust-${i}`} cx={shape.x + shape.w * k} cy={shape.y + 30 + i * 22} r={1.6 + (i % 2)} />
          ))}
        </g>
      )}
    </svg>
  );
}
