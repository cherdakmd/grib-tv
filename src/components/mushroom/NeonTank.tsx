import {
  ACCESSORIES,
  JAR_SHAPES,
  MUTATION_PALETTE,
  NEON_ACCENTS,
  SCOBY_TONES,
  TEA_TYPES,
  clamp,
  normalizeLook,
  stageMeta,
} from "@/lib/game";
import { mix, rndSeq, round, seedOf } from "./shapes";
import type { TankProps } from "./types";

// ===========================================================================
// NeonTank — «кибер-банка»: тёмный корпус, неоновые трубки вместо контуров,
// светящееся желе и сканлайн внутри стекла. Геометрия рисуется один раз в
// <defs>, а на холст выводится дважды: размытая копия для свечения и резкая
// сверху. Так что фильтров всего два, а не по одному на элемент.
// ===========================================================================

export default function NeonTank({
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
  // Палитра трубок: пользователь выбирает акцент в студии.
  const pal = NEON_ACCENTS[l.neonAccent] ?? NEON_ACCENTS.cyan;
  const CYAN = pal.tube;
  const MAGENTA = pal.sign;
  const LIME = pal.warm;
  const stageInfo = stageMeta(stage);
  const accessory = l.accessory === "none" && elder && l.eyeStyle === "dot" ? "glasses" : l.accessory;

  const cx = shape.x + shape.w / 2;
  const bottom = shape.y + shape.h;
  const top = shape.y;
  const fill = clamp((Number(volumeMl) - 300) / 1700, 0.06, 1);
  const teaY = shape.y + shape.h * (0.16 + 0.56 * (1 - fill));
  // у колбы горло уже — линию поверхности рисуем по реальной ширине
  const span = shape.path
    ? 72 + (176 - 72) * clamp((teaY - (shape.y + 58)) / (shape.y + 306 - (shape.y + 58)), 0, 1)
    : shape.w - 4;
  const spanX = cx - span / 2;

  const grown = growthPct / 100;
  // Рост: от тонкой плёнки к толстому диску, плюс слои по возрасту.
  const prx = (shape.w / 2 - 16) * (0.38 + grown * 0.62);
  const pry = prx * (0.3 + grown * 0.1);
  const layers = Math.max(1, Math.min(6, 1 + Math.floor(Number(ageDays) / 2)));
  const pellY = teaY - pry * 0.2;

  const uid = `neon-${l.jarShape}-${l.scobyTone}-${l.eyeStyle}-${l.pattern}-${l.accessory}-${mutation}-${Math.round(growthPct)}`;
  const seed = seedOf(uid);

  const eyeDX = prx * 0.32;
  const eyeDY = -pry * 0.08;
  const eyeR = clamp(prx * 0.13, 4.4, 11);
  const mouthY = pry * 0.42;
  const mouthW = prx * 0.17;

  const r = Math.min(shape.rx ?? 20, shape.w / 2 - 2, shape.h / 2 - 2);
  const jarOutline =
    shape.path ??
    `M${shape.x + r} ${shape.y} h${shape.w - r * 2} a${r} ${r} 0 0 1 ${r} ${r} v${shape.h - r * 2} a${r} ${r} 0 0 1 ${-r} ${r} h${-(shape.w - r * 2)} a${r} ${r} 0 0 1 ${-r} ${-r} v${-(shape.h - r * 2)} a${r} ${r} 0 0 1 ${r} ${-r} z`;
  const labelW = Math.min(148, shape.w - 30);
  const labelH = l.tagline ? 58 : 44;
  const labelX = cx - labelW / 2;
  const labelY = bottom - 26 - labelH;
  const clothW =
    shape.w * (l.jarShape === "flask" ? 0.62 : l.jarShape === "round" ? 0.58 : l.jarShape === "pot" ? 0.9 : 0.94);
  const clothX = cx - clothW / 2;

  return (
    <svg
      viewBox="0 0 320 400"
      className={className}
      role="img"
      aria-label={`Чайный гриб «${name}», стадия ${stageInfo.label}, неоновая сцена, ${
        JAR_SHAPES[l.jarShape]?.label ?? "банка"
      }, ${ACCESSORIES[l.accessory]?.label ?? "без аксессуара"}`}
    >
      <defs>
        <linearGradient id={`${uid}-tea`} x1="0" y1={teaY} x2="0" y2={bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={CYAN} stopOpacity="0.3" />
          <stop offset="55%" stopColor={MAGENTA} stopOpacity="0.18" />
          <stop offset="100%" stopColor="#140a24" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor={MAGENTA} stopOpacity="0.35" />
          <stop offset="65%" stopColor={CYAN} stopOpacity="0.1" />
          <stop offset="100%" stopColor={CYAN} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-label`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={CYAN} />
          <stop offset="100%" stopColor={MAGENTA} />
        </linearGradient>
        <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={`${uid}-glow-s`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <clipPath id={`${uid}-clip`}>
          {shape.path ? (
            <path d={shape.path} />
          ) : (
            <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} />
          )}
        </clipPath>
        <clipPath id={`${uid}-face`}>
          <ellipse cx="0" cy="0" rx={prx} ry={pry} />
        </clipPath>

        {/* ---- неоновая геометрия ---- */}
        <g id={`${uid}-neon`} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {/* банка */}
          <path d={jarOutline} stroke={CYAN} strokeWidth="2.4" />
          <ellipse
            cx={cx}
            cy={top + 5}
            rx={Math.max(8, clothW / 2)}
            ry="7"
            stroke={CYAN}
            strokeWidth="1.6"
            opacity="0.7"
          />
          <path d={`M${shape.x + 16} ${top + 26} v${shape.h * 0.6}`} stroke={CYAN} strokeWidth="3" opacity="0.55" />
          <path
            d={`M${shape.x + shape.w - 16} ${top + 30} v${shape.h * 0.5}`}
            stroke={MAGENTA}
            strokeWidth="2"
            opacity="0.45"
          />

          {/* поверхность чая */}
          <line x1={spanX} y1={teaY} x2={cx - prx - 4} y2={teaY} stroke={CYAN} strokeWidth="2" opacity="0.85" />
          <line x1={cx + prx + 4} y1={teaY} x2={spanX + span} y2={teaY} stroke={CYAN} strokeWidth="2" opacity="0.85" />

          {/* ткань */}
          <path
            d={`M${clothX} ${top + 12} C${clothX + 8} ${top - 10} ${clothX + clothW - 8} ${top - 10} ${clothX + clothW} ${top + 12}`}
            stroke={MAGENTA}
            strokeWidth="2"
            opacity="0.85"
            strokeDasharray="8 5"
          />
          <path
            d={`M${clothX + 4} ${top + 14} q${clothW / 2 - 4} 10 ${clothW - 8} 0`}
            stroke={CYAN}
            strokeWidth="1.4"
            opacity="0.5"
            strokeDasharray="4 4"
          />
          <path d={`M${clothX} ${top + 12} v6`} stroke={MAGENTA} strokeWidth="2" opacity="0.7" />
          <path d={`M${clothX + clothW} ${top + 12} v6`} stroke={MAGENTA} strokeWidth="2" opacity="0.7" />

          {/* желе */}
          {!spore && (
            <g transform={`translate(${round(cx)} ${round(pellY)})`}>
              <g className="neon-pulse">
                <ellipse cx="0" cy="0" rx={round(prx)} ry={round(pry)} stroke={MAGENTA} strokeWidth="2.6" />
                {Array.from({ length: layers }).map((_, i) => {
                  const k = 0.86 - (i / (layers + 1)) * 0.62;
                  return (
                    <ellipse
                      key={`layer-${i}`}
                      cx="0"
                      cy={round(pry * 0.06 * i)}
                      rx={round(prx * k)}
                      ry={round(pry * k)}
                      stroke={i % 2 ? CYAN : MAGENTA}
                      strokeWidth={i % 2 ? 1 : 1.3}
                      opacity={0.5 - i * 0.04}
                    />
                  );
                })}
                <path
                  d={`M${round(-prx)} 0 q${round(prx)} ${round(pry * 0.7)} ${round(prx * 2)} 0`}
                  stroke={CYAN}
                  strokeWidth="1.2"
                  opacity="0.5"
                />
              </g>

              {/* лицо */}
              <g clipPath={`url(#${uid}-face)`}>
                {sleeping || sad || l.eyeStyle === "sleepy" ? (
                  <g stroke={CYAN} strokeWidth="2">
                    <path
                      d={`M${round(-eyeDX - eyeR)} ${round(eyeDY)} q${round(eyeR)} ${round(eyeR * 0.7)} ${round(eyeR * 2)} 0`}
                    />
                    <path
                      d={`M${round(eyeDX - eyeR)} ${round(eyeDY)} q${round(eyeR)} ${round(eyeR * 0.7)} ${round(eyeR * 2)} 0`}
                    />
                  </g>
                ) : l.eyeStyle === "heart" ? (
                  <g stroke={MAGENTA} strokeWidth="2" fill="none">
                    {[-1, 1].map((side) => (
                      <path
                        key={side}
                        d={`M${round(side * eyeDX)} ${round(eyeDY + eyeR * 0.7)} C${round(side * eyeDX - eyeR * 1.2)} ${round(
                          eyeDY - eyeR * 0.4,
                        )} ${round(side * eyeDX - eyeR * 0.4)} ${round(eyeDY - eyeR * 1.2)} ${round(side * eyeDX)} ${round(
                          eyeDY - eyeR * 0.4,
                        )} C${round(side * eyeDX + eyeR * 0.4)} ${round(eyeDY - eyeR * 1.2)} ${round(side * eyeDX + eyeR * 1.2)} ${round(
                          eyeDY - eyeR * 0.4,
                        )} ${round(side * eyeDX)} ${round(eyeDY + eyeR * 0.7)} Z`}
                      />
                    ))}
                  </g>
                ) : l.eyeStyle === "star" ? (
                  <g fill="#ffd166" stroke="none">
                    {[-1, 1].map((side) => {
                      const ex = side * eyeDX;
                      const k = eyeR * 0.34;
                      return (
                        <path
                          key={side}
                          d={`M${round(ex)} ${round(eyeDY - eyeR)} L${round(ex + k)} ${round(eyeDY - k)} L${round(ex + eyeR)} ${round(
                            eyeDY,
                          )} L${round(ex + k)} ${round(eyeDY + k)} L${round(ex)} ${round(eyeDY + eyeR)} L${round(ex - k)} ${round(
                            eyeDY + k,
                          )} L${round(ex - eyeR)} ${round(eyeDY)} L${round(ex - k)} ${round(eyeDY - k)} Z`}
                        />
                      );
                    })}
                  </g>
                ) : (
                  <g stroke="none">
                    <circle
                      cx={round(-eyeDX)}
                      cy={round(eyeDY)}
                      r={l.eyeStyle === "sparkle" ? eyeR * 1.05 : eyeR * 0.85}
                      fill={CYAN}
                    />
                    <circle
                      cx={round(eyeDX)}
                      cy={round(eyeDY)}
                      r={l.eyeStyle === "sparkle" ? eyeR * 1.05 : eyeR * 0.85}
                      fill={CYAN}
                    />
                    <circle cx={round(-eyeDX)} cy={round(eyeDY)} r={eyeR * 0.36} fill="#ffffff" opacity="0.9" />
                    <circle cx={round(eyeDX)} cy={round(eyeDY)} r={eyeR * 0.36} fill="#ffffff" opacity="0.9" />
                  </g>
                )}

                {/* рот трубкой */}
                {sleeping ? null : happy ? (
                  <path
                    d={`M${round(-mouthW)} ${round(mouthY)} Q0 ${round(mouthY + mouthW * 0.9)} ${round(mouthW)} ${round(mouthY)}`}
                    stroke={sad ? MAGENTA : LIME}
                    strokeWidth="2"
                    fill="none"
                  />
                ) : (
                  <path
                    d={
                      sad
                        ? `M${round(-mouthW)} ${round(mouthY + mouthW * 0.6)} Q0 ${round(mouthY - mouthW * 0.2)} ${round(mouthW)} ${round(mouthY + mouthW * 0.6)}`
                        : `M${round(-mouthW)} ${round(mouthY)} q${round(mouthW)} ${round(mouthW * 0.5)} ${round(mouthW * 2)} 0`
                    }
                    stroke={sad ? MAGENTA : CYAN}
                    strokeWidth="1.8"
                    fill="none"
                  />
                )}

                {/* аксессуары */}
                {accessory === "glasses" && (
                  <g stroke={LIME} strokeWidth="1.8" fill="none">
                    <circle cx={round(-eyeDX)} cy={round(eyeDY)} r={round(eyeR * 1.8)} />
                    <circle cx={round(eyeDX)} cy={round(eyeDY)} r={round(eyeR * 1.8)} />
                    <path d={`M${round(-eyeDX + eyeR * 1.8)} ${round(eyeDY)} h${round(eyeDX * 2 - eyeR * 3.6)}`} />
                  </g>
                )}
                {accessory === "bow" && (
                  <g
                    transform={`translate(${round(-prx * 0.55)} ${round(-pry * 0.85)})`}
                    stroke={MAGENTA}
                    strokeWidth="2"
                    fill="none"
                  >
                    <path d="M0 0 L-15 -7 L-15 7 Z" />
                    <path d="M0 0 L15 -7 L15 7 Z" />
                    <circle cx="0" cy="0" r="2.6" />
                  </g>
                )}
                {accessory === "hat" && (
                  <g transform={`translate(0 ${round(-pry * 1.02)})`} stroke={CYAN} strokeWidth="2" fill="none">
                    <path d="M-26 -8 h52" />
                    <path d="M-16 -8 v-22 h32 v22" />
                    <path d="M-16 -18 h32" />
                  </g>
                )}
                {accessory === "flower" && (
                  <g
                    transform={`translate(${round(prx * 0.5)} ${round(-pry * 0.9)})`}
                    stroke={LIME}
                    strokeWidth="1.6"
                    fill="none"
                  >
                    {[0, 72, 144, 216, 288].map((deg) => (
                      <ellipse key={deg} cx="0" cy="-7" rx="4" ry="7" transform={`rotate(${deg})`} />
                    ))}
                    <circle cx="0" cy="0" r="3" />
                  </g>
                )}
                {accessory === "cap" && (
                  <g transform={`translate(0 ${round(-pry * 1.02)})`} stroke={CYAN} strokeWidth="2" fill="none">
                    <path d="M-26 2 C-28 -20 28 -20 26 2 Z" />
                    <path d="M24 0 C40 -4 48 0 46 5" />
                  </g>
                )}
              </g>

              {/* корона */}
              {mythic && accessory !== "hat" && (
                <g transform={`translate(0 ${round(-Math.min(pry * 0.7, Math.max(10, pellY - (shape.y + 34))))})`}>
                  <path
                    d="M-18 2 L-18 -10 L-8 -3 L0 -15 L8 -3 L18 -10 L18 2 Z"
                    stroke="#ffd166"
                    strokeWidth="2"
                    fill="none"
                  />
                </g>
              )}

              {/* росток */}
              {baby && (
                <g transform={`translate(0 ${round(-pry * 0.95)})`} stroke={LIME} strokeWidth="1.8" fill="none">
                  <path d="M0 0 v-14" />
                  <path d="M0 -10 C-9 -12 -12 -19 -11 -22" />
                  <path d="M0 -12 C9 -15 12 -21 11 -25" />
                </g>
              )}
            </g>
          )}

          {/* спора */}
          {spore && (
            <g transform={`translate(${round(cx)} ${round(teaY + 50)})`}>
              <g className="neon-pulse">
                <ellipse
                  cx="0"
                  cy="0"
                  rx={round(28 + hatchProgress * 18)}
                  ry={round(32 + hatchProgress * 18)}
                  stroke={CYAN}
                  strokeWidth="2"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx={round(16 + hatchProgress * 10)}
                  ry={round(20 + hatchProgress * 10)}
                  stroke={MAGENTA}
                  strokeWidth="1.4"
                  opacity="0.8"
                />
                <path
                  d={`M-12 ${round(-14 + hatchProgress * 8)} l6 9 l-4 8`}
                  stroke={LIME}
                  strokeWidth="1.6"
                  opacity="0.9"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx={round(10 + hatchProgress * 6)}
                  ry={round(13 + hatchProgress * 6)}
                  stroke={LIME}
                  strokeWidth="1"
                  opacity="0.6"
                />
              </g>
              <text
                x="0"
                y={round(-42 + hatchProgress * 6)}
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fill={CYAN}
                opacity="0.9"
                style={{ fontFamily: "ui-monospace, monospace" }}
              >
                {Math.round(hatchProgress * 100)}%
              </text>
            </g>
          )}
        </g>
      </defs>

      {/* ---------- корпус ---------- */}
      <rect x="6" y="18" width="308" height="368" rx="18" fill="#07050f" opacity="0.92" />
      <rect x="6" y="18" width="308" height="368" rx="18" fill={`url(#${uid}-aura)`} />
      <rect x="6" y="18" width="308" height="368" rx="18" fill="none" stroke={CYAN} strokeWidth="1" opacity="0.35" />
      <g stroke={CYAN} strokeWidth="0.6" opacity="0.12">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <line key={`gv-${i}`} x1={26 + i * 44} y1="26" x2={26 + i * 44} y2="378" />
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <line key={`gh-${i}`} x1="10" y1={40 + i * 44} x2="310" y2={40 + i * 44} />
        ))}
      </g>

      {/* ---------- чай ---------- */}
      <g clipPath={`url(#${uid}-clip)`}>
        <rect x={shape.x} y={teaY} width={shape.w} height={bottom - teaY} fill={`url(#${uid}-tea)`} />
        {sour && <rect x={shape.x} y={teaY} width={shape.w} height={bottom - teaY} fill={LIME} opacity="0.08" />}
        {filth > 0 && (
          <rect x={shape.x} y={teaY} width={shape.w} height={bottom - teaY} fill="#6b5230" opacity={filth * 0.2} />
        )}

        {/* пузырьки-искры */}
        {Array.from({ length: 8 }).map((_, i) => {
          const rnd = rndSeq(seed + i * 11);
          const bx = shape.x + 16 + rnd() * (shape.w - 32);
          return (
            <g key={`nb-${i}`} transform={`translate(${round(bx)} ${round(teaY + 6)})`}>
              <g className="neon-rise" style={{ animationDelay: `${-i * 0.8}s` }}>
                <circle
                  cx="0"
                  cy={round(bottom - teaY - 10)}
                  r={i % 3 === 0 ? 2.6 : 1.6}
                  fill={i % 2 ? CYAN : MAGENTA}
                  opacity="0.9"
                />
              </g>
            </g>
          );
        })}

        {/* сканлайн (можно отключить в студии) */}
        {l.neonScan && (
          <g className="neon-scan">
            <rect x={shape.x} y={teaY} width={shape.w} height="2" fill={CYAN} opacity="0.25" />
            <rect x={shape.x} y={teaY + 4} width={shape.w} height="1" fill={CYAN} opacity="0.12" />
          </g>
        )}

        {/* заливка желе */}
        {!spore && (
          <g transform={`translate(${round(cx)} ${round(pellY)})`}>
            <ellipse cx="0" cy="0" rx={round(prx)} ry={round(pry)} fill={MAGENTA} opacity="0.14" />
            <ellipse
              cx="0"
              cy="0"
              rx={round(prx)}
              ry={round(pry)}
              fill="none"
              stroke={MAGENTA}
              strokeWidth="0.8"
              opacity="0.5"
            />
          </g>
        )}

        {/* пыль на стекле */}
        {filth > 0.25 &&
          [0.22, 0.52, 0.74].map((k, i) => (
            <g key={`glitch-${i}`} opacity={0.12 + filth * 0.16}>
              <rect
                x={shape.x + shape.w * k - 14}
                y={shape.y + 60 + i * 42}
                width="28"
                height="2"
                fill={i % 2 ? CYAN : MAGENTA}
              />
              <rect
                x={shape.x + shape.w * k - 6}
                y={shape.y + 66 + i * 42}
                width="20"
                height="1.5"
                fill={i % 2 ? MAGENTA : CYAN}
              />
              <rect
                x={shape.x + shape.w * k - 10}
                y={shape.y + 72 + i * 42}
                width="14"
                height="1.5"
                fill={CYAN}
                opacity="0.7"
              />
            </g>
          ))}

        {/* пересыхание */}
        {dryJar && (
          <g className="dry-crack" stroke="#ffffff" strokeWidth="1.2" fill="none" opacity="0.45">
            {/* просевшая кромка чая — неоновая нить */}
            <path
              d={`M${shape.x + 3} ${teaY + (bottom - teaY) * 0.42} q${shape.w * 0.5} 8 ${shape.w - 6} 0`}
              stroke={MAGENTA}
              opacity="0.5"
            />
            <path d={`M${shape.x + shape.w * 0.26} ${teaY + (bottom - teaY) * 0.62} l9 -14 l-5 -12`} />
            <path d={`M${shape.x + shape.w * 0.72} ${teaY + (bottom - teaY) * 0.54} l-10 -12 l3 -10`} />
          </g>
        )}
      </g>

      {/* ---------- неон: свечение + резкие линии ---------- */}
      <use href={`#${uid}-neon`} filter={`url(#${uid}-glow)`} opacity="0.85" />
      <use href={`#${uid}-neon`} />

      {/* ---------- этикетка-вывеска ---------- */}
      <g>
        <rect x={labelX} y={labelY} width={labelW} height={labelH} rx="6" fill="#0a0714" opacity="0.9" />
        <rect
          x={labelX}
          y={labelY}
          width={labelW}
          height={labelH}
          rx="6"
          fill="none"
          stroke={`url(#${uid}-label)`}
          strokeWidth="1.6"
        />
        <rect
          x={labelX}
          y={labelY}
          width={labelW}
          height={labelH}
          rx="6"
          fill="none"
          stroke={MAGENTA}
          strokeWidth="3"
          opacity="0.28"
          filter={`url(#${uid}-glow-s)`}
        />
        <g className="neon-flicker">
          <text
            x={cx}
            y={labelY + 23}
            textAnchor="middle"
            fontSize="12"
            fontWeight="800"
            fill="#ffffff"
            opacity="0.95"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {safeName}
          </text>
          <text
            x={cx}
            y={labelY + 37}
            textAnchor="middle"
            fontSize="7.5"
            fontWeight="800"
            letterSpacing="2"
            fill={CYAN}
            style={{ fontFamily: "var(--font-sans)" }}
          >
            {teaLabel.toUpperCase()}
          </text>
          {l.tagline && (
            <text
              x={cx}
              y={labelY + 50}
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="700"
              fill={MAGENTA}
              opacity="0.85"
              style={{ fontFamily: "var(--font-sans)" }}
            >
              {l.tagline.length > 28 ? `${l.tagline.slice(0, 27)}…` : l.tagline}
            </text>
          )}
        </g>
      </g>

      {/* ---------- сон ---------- */}
      {sleeping && (
        <g fill={CYAN} opacity="0.8" style={{ fontFamily: "var(--font-display)" }} fontWeight="800">
          <text x={cx + shape.w * 0.28} y={shape.y + shape.h * 0.24} fontSize="14" className="zzz">
            z
          </text>
          <text
            x={cx + shape.w * 0.36}
            y={shape.y + shape.h * 0.18}
            fontSize="10"
            className="zzz"
            style={{ animationDelay: "0.9s" }}
          >
            z
          </text>
        </g>
      )}

      {/* дымок плесени */}
      {moldy && (
        <g className="mold-spread" fill={LIME} opacity="0.3" filter={`url(#${uid}-glow-s)`}>
          <ellipse cx={cx - prx * 0.4} cy={pellY - pry * 0.3} rx="22" ry="10" />
          <ellipse cx={cx + prx * 0.5} cy={pellY + pry * 0.1} rx="18" ry="9" />
        </g>
      )}

      {/* подпись стиля */}
      <text
        x={cx}
        y="380"
        textAnchor="middle"
        fontSize="6.5"
        letterSpacing="3"
        fill={mix(accent, CYAN, 0.6)}
        opacity="0.55"
        style={{ fontFamily: "ui-monospace, monospace" }}
      >
        GRIB.TV · NEON
      </text>
    </svg>
  );
}
