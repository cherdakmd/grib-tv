import { STAGES, type GrowthPoint } from "@/lib/game";

// ===========================================================================
// GrowthChart — история роста гриба.
//
// Точки пишутся в тикере (раз в 15 минут), поэтому график честный: он показывает
// то, что реально происходило с питомцем, а не красивую синусоиду. Рисуется на
// сервере обычным SVG — клиентский JS не нужен.
// ===========================================================================

const W = 720;
const H = 150;
const PAD = { top: 14, right: 12, bottom: 20, left: 30 };

export default function GrowthChart({
  points,
  days,
  current,
  now,
  className,
}: {
  points: GrowthPoint[];
  days: number;
  current: number;
  /** Текущее время передаёт серверный компонент — так рендер остаётся чистым. */
  now: number;
  className?: string;
}) {
  const since = now - days * 86_400_000;
  const windowPoints = points.filter((p) => p.t >= since);
  const source = windowPoints.length >= 2 ? windowPoints : points.slice(-2);
  const span = Math.max(1, now - since);

  const x = (t: number) => PAD.left + ((t - since) / span) * (W - PAD.left - PAD.right);
  const y = (g: number) => PAD.top + (1 - g / 100) * (H - PAD.top - PAD.bottom);

  const coords = source.map((p) => [x(Math.max(p.t, since)), y(Math.max(0, Math.min(100, p.g)))] as const);
  const line = coords.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const area = coords.length
    ? `${line} L${coords[coords.length - 1][0].toFixed(1)} ${y(0).toFixed(1)} L${coords[0][0].toFixed(1)} ${y(0).toFixed(1)} Z`
    : "";

  const stageMarks = STAGES.filter((s) => s.min > 0 && s.min <= 92);

  if (source.length < 2) {
    return (
      <div className={className}>
        <p className="rounded-2xl border border-dashed border-tea-700/20 bg-cream-50/60 px-4 py-6 text-center text-[0.82rem] font-semibold text-tea-800/55">
          История только начинается: точка роста пишется раз в 15 минут. Оставьте приложение работать —
          и через час здесь появится кривая.
        </p>
      </div>
    );
  }

  return (
    <div className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="История роста SCOBY">
        <defs>
          <linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8a5a24" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#8a5a24" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* сетка по стадиям */}
        {stageMarks.map((s) => (
          <g key={s.id}>
            <line x1={PAD.left} y1={y(s.min)} x2={W - PAD.right} y2={y(s.min)} stroke="#8a5a24" strokeWidth="0.7" strokeDasharray="3 4" opacity="0.22" />
            <text x={PAD.left - 6} y={y(s.min) + 3} textAnchor="end" fontSize="8.5" fill="#6b5949" opacity="0.55" fontWeight="700">
              {s.min}
            </text>
          </g>
        ))}

        {/* оси */}
        <line x1={PAD.left} y1={y(0)} x2={W - PAD.right} y2={y(0)} stroke="#6b5949" strokeWidth="1" opacity="0.25" />
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={y(0)} stroke="#6b5949" strokeWidth="1" opacity="0.25" />

        {area && <path d={area} fill="url(#growth-fill)" />}
        {line && <path d={line} fill="none" stroke="#8a5a24" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />}
        {coords.length > 0 && (
          <circle cx={coords[coords.length - 1][0]} cy={coords[coords.length - 1][1]} r="3.6" fill="#5f8f3a" stroke="#fbf6ec" strokeWidth="1.6" />
        )}

        {/* подписи времени */}
        <text x={PAD.left} y={H - 5} fontSize="8.5" fill="#6b5949" opacity="0.55" fontWeight="700">
          {new Date(since).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
        </text>
        <text x={W - PAD.right} y={H - 5} textAnchor="end" fontSize="8.5" fill="#6b5949" opacity="0.55" fontWeight="700">
          сейчас · {Math.round(current * 10) / 10}%
        </text>
      </svg>
    </div>
  );
}
