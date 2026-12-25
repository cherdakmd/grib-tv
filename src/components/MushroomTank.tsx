import { MUTATION_PALETTE, TEA_TYPES, stageMeta } from "@/lib/game";

// Deterministic bubble field so every render stays stable.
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

export type MushroomTankProps = {
  name: string;
  teaType: string;
  liquidColor: string;
  growth: number;
  happiness: number;
  stage: string;
  mutation: number;
  className?: string;
};

export default function MushroomTank({
  name,
  teaType,
  liquidColor,
  growth,
  happiness,
  stage,
  mutation,
  className,
}: MushroomTankProps) {
  const scobyScale = 0.6 + (Math.max(0, Math.min(100, growth)) / 100) * 0.66;
  const happy = happiness >= 66;
  const sad = happiness < 38;
  const elder = stage === "elder";
  const mythic = stage === "mythic" || growth >= 90;
  const baby = stage === "baby" && growth < 12;
  const teaLabel = TEA_TYPES[teaType]?.label ?? "Домашний чай";
  const safeName = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  const accent = MUTATION_PALETTE[mutation % MUTATION_PALETTE.length];
  const stageInfo = stageMeta(stage);

  return (
    <svg viewBox="0 0 320 400" className={className} role="img" aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}`}>
      <defs>
        <radialGradient id="tank-aura" cx="50%" cy="46%" r="55%">
          <stop offset="0%" stopColor={mythic ? "#ffd166" : accent} stopOpacity="0.5" />
          <stop offset="60%" stopColor={accent} stopOpacity="0.16" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="scoby-grad" x1="0" y1="-30" x2="0" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E9C8" />
          <stop offset="55%" stopColor="#ECD7AC" />
          <stop offset="100%" stopColor="#D3B583" />
        </linearGradient>
        <linearGradient id="crown-grad" x1="0" y1="-24" x2="0" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE28A" />
          <stop offset="100%" stopColor="#E0A52E" />
        </linearGradient>
        <clipPath id="jar-clip">
          <rect x="58" y="78" width="204" height="286" rx="38" />
        </clipPath>
      </defs>

      {/* ambient aura */}
      <ellipse cx="160" cy="214" rx="152" ry="172" fill="url(#tank-aura)" className="glow-pulse" />

      {/* table shadow */}
      <ellipse cx="160" cy="374" rx="98" ry="15" fill="#241206" opacity="0.3" />

      {/* glass body base */}
      <rect x="58" y="78" width="204" height="286" rx="38" fill="rgba(255,255,255,0.14)" />

      {/* clipped contents */}
      <g clipPath="url(#jar-clip)">
        {/* tea volume */}
        <rect x="58" y="172" width="204" height="196" fill={liquidColor} />
        <rect x="58" y="262" width="204" height="106" fill="#2A1206" opacity="0.16" />
        <ellipse cx="160" cy="172" rx="102" ry="9.5" fill={liquidColor} />
        <ellipse cx="160" cy="170.5" rx="96" ry="6.5" fill="#FFFFFF" opacity="0.16" />

        {/* rising bubbles */}
        {BUBBLES.map((b, i) => (
          <circle key={i} cx={b.cx} cy="340" r={b.r} fill="#FFE9C2" opacity="0">
            <animate attributeName="cy" values="344;182" dur={`${b.dur}s`} begin={`${b.begin}s`} repeatCount="indefinite" />
            <animate attributeName="opacity" values="0;0.85;0.55;0" keyTimes="0;0.18;0.8;1" dur={`${b.dur}s`} begin={`${b.begin}s`} repeatCount="indefinite" />
          </circle>
        ))}

        {/* SCOBY character */}
        <g className="scoby-bob">
          <g transform={`translate(160 168) scale(${scobyScale})`}>
            <ellipse cx="0" cy="18" rx="80" ry="11" fill="#3A1E0D" opacity="0.18" />
            <path
              d="M-82 2 C-82 -20 -58 -30 0 -30 C58 -30 82 -20 82 2 C82 24 58 32 0 32 C-58 32 -82 24 -82 2 Z"
              fill="url(#scoby-grad)"
              stroke="#B8945F"
              strokeWidth="2.4"
            />
            <path
              d="M-78 9 C-50 27 50 27 78 9 C74 25 52 31 0 31 C-52 31 -74 25 -78 9 Z"
              fill="#C9A86A"
              opacity="0.55"
            />
            {/* mutation spots */}
            {mutation > 0 &&
              SPOTS.map((s, i) => (
                <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={MUTATION_PALETTE[(mutation + i) % MUTATION_PALETTE.length]} opacity="0.85" />
              ))}

            {/* blush */}
            <ellipse cx="-34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5" />
            <ellipse cx="34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5" />

            {/* eyes */}
            {sad ? (
              <>
                <path d="M-26 -3 q6 -6 12 0" stroke="#4D2A12" strokeWidth="3.4" fill="none" strokeLinecap="round" />
                <path d="M14 -3 q6 -6 12 0" stroke="#4D2A12" strokeWidth="3.4" fill="none" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="-20" cy="-4" r={happy ? 5.2 : 4.4} fill="#3A1E0D" />
                <circle cx="20" cy="-4" r={happy ? 5.2 : 4.4} fill="#3A1E0D" />
                <circle cx="-18.2" cy="-6" r="1.7" fill="#FFFFFF" />
                <circle cx="21.8" cy="-6" r="1.7" fill="#FFFFFF" />
              </>
            )}

            {/* elder glasses */}
            {elder && (
              <g fill="rgba(255,255,255,0.1)" stroke="#6B4A22" strokeWidth="2.4">
                <circle cx="-20" cy="-4" r="11.5" />
                <circle cx="20" cy="-4" r="11.5" />
                <path d="M-8.5 -4 h17" fill="none" />
                <path d="M-31.5 -5 l-9 -3" fill="none" strokeLinecap="round" />
                <path d="M31.5 -5 l9 -3" fill="none" strokeLinecap="round" />
              </g>
            )}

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
            {mythic && (
              <g transform="translate(0 -38)">
                <path
                  d="M-23 2 L-23 -15 L-9 -5 L0 -22 L9 -5 L23 -15 L23 2 Z"
                  fill="url(#crown-grad)"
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

        {/* paper label */}
        <g>
          <rect x="102" y="252" width="116" height="58" rx="12" fill="#F9EEDA" stroke="#CBB184" strokeWidth="1.6" />
          <rect x="108" y="258" width="104" height="46" rx="8" fill="none" stroke="#E3D3AE" strokeWidth="1" strokeDasharray="3 4" />
          <text
            x="160"
            y="277"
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
            y="295"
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
            y="305.5"
            textAnchor="middle"
            style={{ fontFamily: "var(--font-sans)" }}
            fontSize="7.5"
            fontWeight="700"
            letterSpacing="1"
            fill="#B08A55"
          >
            {stageInfo.emoji} {stageInfo.label.toUpperCase()}
          </text>
        </g>
      </g>

      {/* glass outline + highlights */}
      <rect x="58" y="78" width="204" height="286" rx="38" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="3" />
      <rect x="74" y="98" width="15" height="226" rx="7.5" fill="#FFFFFF" opacity="0.2" />
      <rect x="78" y="104" width="5" height="58" rx="2.5" fill="#FFFFFF" opacity="0.38" />
      {[132, 162, 192, 222, 252].map((y) => (
        <line key={y} x1="238" y1={y} x2="250" y2={y} stroke="rgba(255,255,255,0.4)" strokeWidth="2.4" strokeLinecap="round" />
      ))}

      {/* cloth cover */}
      <path d="M50 86 C68 58 252 58 270 86 L263 102 C236 83 84 83 57 102 Z" fill="#EFE2C6" stroke="#D8C197" strokeWidth="2" />
      {[86, 108, 130, 190, 212, 234].map((x, i) => (
        <circle key={x} cx={x} cy={i % 2 ? 78 : 84} r="2.2" fill="#D8C197" />
      ))}
      <rect x="57" y="88" width="206" height="12" rx="6" fill="#C9A86A" />
      <rect x="57" y="88" width="206" height="5" rx="2.5" fill="#E0C48C" />
      <g transform="translate(160 94)">
        <ellipse cx="-9" cy="0" rx="10" ry="6.5" fill="#B98F4F" />
        <ellipse cx="9" cy="0" rx="10" ry="6.5" fill="#B98F4F" />
        <circle cx="0" cy="0" r="5.5" fill="#9C7438" />
      </g>

      {/* sparkles above the cloth */}
      <g fill="#FFE28A">
        <path d="M40 40 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4 Z" className="spin-slow" />
        <path d="M282 52 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8 Z" className="glow-pulse" />
        <path d="M250 22 l1.5 3.8 3.8 1.5 -3.8 1.5 -1.5 3.8 -1.5 -3.8 -3.8 -1.5 3.8 -1.5 Z" className="glow-pulse" />
      </g>
    </svg>
  );
}
