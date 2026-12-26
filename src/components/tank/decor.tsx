// Глаза, аксессуары и узоры SCOBY — из «студии гриба». Лицо рисуется
// на верхней плёнке гриба, аксессуары «стоят» на ней.

export function Star({ cx, cy, r, fill, opacity = 1 }: { cx: number; cy: number; r: number; fill: string; opacity?: number }) {
  const inner = r * 0.42;
  const points: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : inner;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return <polygon points={points.join(" ")} fill={fill} opacity={opacity} />;
}

export function Eyes({ style, happy, ink }: { style: string; happy: boolean; ink: string }) {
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

/** Очки лежат на «лице», остальное стоит на поверхности гриба. */
export function Glasses() {
  return (
    <g fill="rgba(255,255,255,0.12)" stroke="#6B4A22" strokeWidth="2.4">
      <circle cx="-20" cy="-4" r="11.5" />
      <circle cx="20" cy="-4" r="11.5" />
      <path d="M-8.5 -4 h17" fill="none" />
      <path d="M-31.5 -5 l-9 -3" fill="none" strokeLinecap="round" />
      <path d="M31.5 -5 l9 -3" fill="none" strokeLinecap="round" />
    </g>
  );
}

/** Стоячие аксессуары — основание в точке (0,0). */
export function Standing({ kind }: { kind: string }) {
  switch (kind) {
    case "bow":
      return (
        <g transform="translate(-38 -4)">
          <path d="M0 0 C-16 -10 -18 8 0 4 Z" fill="#FF7FA8" stroke="#C0446E" strokeWidth="1.6" />
          <path d="M0 0 C16 -10 18 8 0 4 Z" fill="#FF7FA8" stroke="#C0446E" strokeWidth="1.6" />
          <circle cx="0" cy="2" r="4" fill="#E85C88" stroke="#C0446E" strokeWidth="1.4" />
        </g>
      );
    case "hat":
      return (
        <g transform="translate(-2 4)">
          <ellipse cx="0" cy="2" rx="36" ry="6" fill="#000" opacity="0.22" />
          <rect x="-24" y="-28" width="48" height="26" rx="4" fill="#3A2A4A" stroke="#241A30" strokeWidth="2" />
          <rect x="-24" y="-14" width="48" height="7" fill="#D94866" />
          <rect x="-34" y="-4" width="68" height="8" rx="4" fill="#241A30" />
        </g>
      );
    case "flower":
      return (
        <g transform="translate(40 -6)">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="0" cy="-7" rx="4.4" ry="7" fill="#FFB3C8" transform={`rotate(${angle})`} />
          ))}
          <circle cx="0" cy="0" r="4.2" fill="#FFD166" stroke="#D8A22E" strokeWidth="1.2" />
        </g>
      );
    case "cap":
      return (
        <g transform="translate(0 2)">
          <path d="M-34 2 C-34 -22 34 -22 34 2 Z" fill="#4E7FE0" stroke="#2F5AAE" strokeWidth="2" />
          <path d="M6 2 C38 0 46 4 46 8 C30 12 10 10 6 2 Z" fill="#3D6ACC" stroke="#2F5AAE" strokeWidth="2" />
          <circle cx="0" cy="-12" r="3.4" fill="#DCE8FF" />
        </g>
      );
    default:
      return null;
  }
}

export function Crown({ gradientId }: { gradientId: string }) {
  return (
    <g>
      <ellipse cx="0" cy="3" rx="28" ry="5" fill="#000" opacity="0.2" />
      <path
        d="M-23 2 L-23 -15 L-9 -5 L0 -22 L9 -5 L23 -15 L23 2 Z"
        fill={`url(#${gradientId})`}
        stroke="#A9740F"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="-11.5" cy="-5" r="2.8" fill="#FF5A2C" />
      <circle cx="0" cy="-11" r="3.2" fill="#9146FF" />
      <circle cx="11.5" cy="-5" r="2.8" fill="#3FC978" />
    </g>
  );
}

export function Pattern({ kind, edge, toneDark, accent }: { kind: string; edge: string; toneDark: string; accent: string }) {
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
            <circle key={`${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} fill={edge} opacity="0.4" />
          ))}
        </g>
      );
    case "stripes":
      return (
        <g stroke={edge} strokeWidth="3" opacity="0.3" strokeLinecap="round" fill="none">
          <path d="M-66 4 q66 -14 132 0" />
          <path d="M-56 16 q56 -10 112 0" />
          <path d="M-40 -14 q40 -8 80 0" />
        </g>
      );
    case "rings":
      return (
        <g fill="none" stroke={edge} strokeWidth="2" opacity="0.35">
          <ellipse cx="0" cy="2" rx="66" ry="24" />
          <ellipse cx="0" cy="2" rx="46" ry="16" />
          <ellipse cx="0" cy="2" rx="26" ry="9" />
        </g>
      );
    case "stars":
      return (
        <g>
          <Star cx={-40} cy={-6} r={6} fill={accent} opacity={0.8} />
          <Star cx={30} cy={8} r={5} fill={accent} opacity={0.75} />
          <Star cx={50} cy={-14} r={4} fill={toneDark} opacity={0.65} />
          <Star cx={-14} cy={18} r={3.4} fill={accent} opacity={0.65} />
        </g>
      );
    default:
      return null;
  }
}
