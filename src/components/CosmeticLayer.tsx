"use client";

import { cn, JAR_SHAPES } from "@/lib/game";
import { cosmeticById } from "@/lib/cosmetics";

// ===========================================================================
// CosmeticLayer.tsx — «косметика» поверх банки.
//
// Шляпки, наряды и стёкла рисуются отдельным SVG-слоем ровно в той же системе
// координат 320×400, что и сами банки, поэтому слой работает со всеми пятью
// стилями графики (real/toon/pixel/neon/watercolor) и не требует правок в
// каждом рендере. Геометрия берётся из JAR_SHAPES — той же, что у стекла.
// ===========================================================================

type Props = {
  look: { jarShape?: string; hat?: string; clothes?: string; jarSkin?: string } | null | undefined;
  className?: string;
};

export default function CosmeticLayer({ look, className }: Props) {
  const shape = JAR_SHAPES[look?.jarShape ?? "classic"] ?? JAR_SHAPES.classic;
  const hat = cosmeticById(look?.hat);
  const clothes = cosmeticById(look?.clothes);
  const skin = cosmeticById(look?.jarSkin);

  const cx = shape.x + shape.w / 2;
  const top = shape.y;
  const left = shape.x;
  const width = shape.w;
  const bottom = shape.y + shape.h;

  const hatColors = hat?.colors ?? { main: "#c8553d", accent: "#f2d0a4", dark: "#8f3a2a" };
  const clothesColors = clothes?.colors ?? { main: "#b1583f", accent: "#f2d0a4" };
  const skinColors = skin?.colors ?? { main: "#bfe6ff", accent: "#ffffff" };

  return (
    <svg
      viewBox="0 0 320 400"
      className={cn("pointer-events-none absolute inset-0 h-full w-full", className)}
      aria-hidden
      focusable="false"
    >
      {/* ---------- стекло: тон, иней, гравировка, свечение ---------- */}
      {skin && skin.id !== "jar-none" && (
        <g opacity={0.55}>
          {skin.id === "jar-glow" || skin.id === "jar-cosmic" ? (
            <defs>
              <filter id={`glow-${skin.id}`} x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="7" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
          ) : null}
          <rect
            x={left}
            y={top}
            width={width}
            height={shape.h}
            rx={shape.rx}
            fill={skinColors.main}
            fillOpacity={skin.id === "jar-frost" ? 0.14 : 0.08}
            stroke={skinColors.main}
            strokeOpacity={0.35}
            strokeWidth={2}
            filter={
              skin.id === "jar-glow" || skin.id === "jar-cosmic" ? `url(#glow-${skin.id})` : undefined
            }
          />
          {skin.id === "jar-frost" && (
            <path
              d={`M${left + 6} ${top + shape.h * 0.18} q ${width * 0.22} ${-shape.h * 0.05} ${width * 0.42} 0 q ${width * 0.2} ${shape.h * 0.04} ${width * 0.46} 0`}
              fill="none"
              stroke={skinColors.accent}
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray="6 9"
              opacity={0.8}
            />
          )}
          {skin.id === "jar-etched" && (
            <g fill="none" stroke={skinColors.accent} strokeWidth={1.4} opacity={0.75}>
              {[0.32, 0.48, 0.64, 0.8].map((k, i) => (
                <path
                  key={i}
                  d={`M${left + 14} ${top + shape.h * k} q ${width / 2} ${i % 2 ? 10 : -10} ${width - 28} 0`}
                />
              ))}
            </g>
          )}
          {skin.id === "jar-retro" && (
            <g>
              <rect
                x={left + width * 0.22}
                y={top + shape.h * 0.42}
                width={width * 0.56}
                height={shape.h * 0.22}
                rx={10}
                fill={skinColors.main}
                fillOpacity={0.5}
                stroke={skinColors.accent}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
              <text
                x={cx}
                y={top + shape.h * 0.56}
                textAnchor="middle"
                fontSize={13}
                fontWeight={800}
                fill="#3a2410"
                fontFamily="var(--font-manrope), sans-serif"
              >
                СВОЁ
              </text>
            </g>
          )}
          {skin.id === "jar-cosmic" && (
            <g fill={skinColors.accent}>
              {[
                [0.28, 0.3],
                [0.66, 0.22],
                [0.48, 0.55],
                [0.74, 0.68],
                [0.34, 0.78],
              ].map(([kx, ky], i) => (
                <circle key={i} cx={left + width * kx} cy={top + shape.h * ky} r={i % 2 ? 1.8 : 2.6} opacity={0.9} />
              ))}
            </g>
          )}
          {skin.id === "jar-amber" || skin.id === "jar-cobalt" ? (
            <rect
              x={left + 12}
              y={top + 18}
              width={width * 0.16}
              height={shape.h * 0.6}
              rx={width * 0.08}
              fill={skinColors.accent}
              opacity={0.25}
            />
          ) : null}
        </g>
      )}

      {/* ---------- наряд: чехол, фартук, шарф, смокинг, гирлянда, плащ ---------- */}
      {clothes && clothes.id !== "clothes-none" && (
        <g>
          {clothes.id === "clothes-scarf" && (
            <g>
              <rect x={left + width * 0.12} y={top + 2} width={width * 0.76} height={18} rx={9} fill={clothesColors.main} />
              <rect x={left + width * 0.12} y={top + 2} width={width * 0.76} height={7} rx={4} fill={clothesColors.accent} opacity={0.9} />
              <path
                d={`M${left + width * 0.7} ${top + 18} l 10 34 l 14 -6 l -8 -30 z`}
                fill={clothesColors.main}
                opacity={0.95}
              />
            </g>
          )}
          {clothes.id === "clothes-cozy" && (
            <g>
              <rect
                x={left - 4}
                y={top + shape.h * 0.6}
                width={width + 8}
                height={shape.h * 0.38}
                rx={16}
                fill={clothesColors.main}
                opacity={0.92}
              />
              <g stroke={clothesColors.accent} strokeWidth={2} opacity={0.8} fill="none">
                {[0.68, 0.76, 0.84, 0.92].map((k, i) => (
                  <path key={i} d={`M${left} ${top + shape.h * k} h ${width}`} strokeDasharray="8 6" />
                ))}
              </g>
            </g>
          )}
          {clothes.id === "clothes-apron" && (
            <g>
              <path
                d={`M${cx - width * 0.28} ${top + shape.h * 0.5} h ${width * 0.56} l ${-width * 0.04} ${shape.h * 0.44} h ${-width * 0.48} z`}
                fill={clothesColors.main}
                opacity={0.95}
              />
              <path
                d={`M${cx - width * 0.3} ${top + shape.h * 0.5} q ${width * 0.3} ${-18} ${width * 0.6} 0`}
                fill="none"
                stroke={clothesColors.accent}
                strokeWidth={4}
              />
              <rect
                x={cx - width * 0.1}
                y={top + shape.h * 0.66}
                width={width * 0.2}
                height={shape.h * 0.12}
                rx={6}
                fill={clothesColors.accent}
                opacity={0.5}
              />
            </g>
          )}
          {clothes.id === "clothes-tuxedo" && (
            <g>
              <path
                d={`M${left + 6} ${bottom - shape.h * 0.34} h ${width - 12} v ${shape.h * 0.3} q 0 8 -10 8 h ${-(width - 20)} q -10 0 -10 -8 z`}
                fill={clothesColors.main}
              />
              <path
                d={`M${cx} ${bottom - shape.h * 0.34} l ${-width * 0.16} ${shape.h * 0.26} l ${width * 0.16} 10 l ${width * 0.16} -10 z`}
                fill={clothesColors.accent}
                opacity={0.95}
              />
              <circle cx={cx} cy={bottom - shape.h * 0.18} r={4} fill={clothesColors.accent} />
            </g>
          )}
          {clothes.id === "clothes-garland" && (
            <g>
              <path
                d={`M${left + 8} ${top + shape.h * 0.3} q ${width / 4} 26 ${width / 2} 0 q ${width / 4} 26 ${width / 2 - 16} 0`}
                fill="none"
                stroke={clothesColors.main}
                strokeWidth={2}
                opacity={0.8}
              />
              {[0.2, 0.36, 0.52, 0.68, 0.84].map((k, i) => (
                <circle
                  key={i}
                  cx={left + width * k}
                  cy={top + shape.h * 0.3 + (i % 2 ? 20 : 8)}
                  r={4.5}
                  fill={i % 2 ? clothesColors.accent : clothesColors.main}
                >
                  <animate
                    attributeName="opacity"
                    values="1;0.35;1"
                    dur={`${1.6 + i * 0.25}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              ))}
            </g>
          )}
          {clothes.id === "clothes-cape" && (
            <g>
              <path
                d={`M${left + width * 0.1} ${top + shape.h * 0.22} q ${width * 0.4} -26 ${width * 0.8} 0 l ${width * 0.08} ${shape.h * 0.7} q ${-width * 0.48} 22 ${-width * 0.96} 0 z`}
                fill={clothesColors.main}
                opacity={0.55}
              />
              <circle cx={cx} cy={top + shape.h * 0.22} r={6} fill={clothesColors.accent} />
            </g>
          )}
          {clothes.id === "clothes-lab" && (
            <g>
              <path
                d={`M${cx - width * 0.3} ${top + shape.h * 0.46} h ${width * 0.6} l ${-width * 0.04} ${shape.h * 0.46} h ${-width * 0.52} z`}
                fill={clothesColors.main}
                opacity={0.95}
              />
              <rect
                x={cx - width * 0.06}
                y={top + shape.h * 0.58}
                width={width * 0.12}
                height={shape.h * 0.1}
                rx={3}
                fill={clothesColors.accent}
                opacity={0.7}
              />
              <path
                d={`M${cx} ${top + shape.h * 0.46} v ${shape.h * 0.46}`}
                stroke={clothesColors.accent}
                strokeWidth={1.5}
                opacity={0.5}
              />
            </g>
          )}
        </g>
      )}

      {/* ---------- шляпка на крышке ---------- */}
      {hat && hat.id !== "hat-none" && (
        <g>
          {hat.id === "hat-beanie" && (
            <g>
              <path
                d={`M${cx - width * 0.34} ${top - 2} q ${width * 0.06} -46 ${width * 0.34} -46 q ${width * 0.28} 0 ${width * 0.34} 46 z`}
                fill={hatColors.main}
              />
              <rect x={cx - width * 0.36} y={top - 8} width={width * 0.72} height={12} rx={6} fill={hatColors.accent} />
              <circle cx={cx} cy={top - 52} r={9} fill={hatColors.accent} />
            </g>
          )}
          {hat.id === "hat-cap" && (
            <g>
              <path
                d={`M${cx - width * 0.32} ${top - 2} q ${width * 0.02} -40 ${width * 0.32} -40 q ${width * 0.3} 0 ${width * 0.32} 40 z`}
                fill={hatColors.main}
              />
              <path
                d={`M${cx + width * 0.26} ${top - 4} q ${width * 0.24} 2 ${width * 0.22} 14 l ${-width * 0.3} 0 z`}
                fill={hatColors.dark ?? hatColors.main}
              />
            </g>
          )}
          {hat.id === "hat-straw" && (
            <g>
              <ellipse cx={cx} cy={top - 6} rx={width * 0.48} ry={12} fill={hatColors.main} />
              <path d={`M${cx - width * 0.22} ${top - 8} q ${width * 0.22} -30 ${width * 0.44} 0 z`} fill={hatColors.main} />
              <rect x={cx - width * 0.22} y={top - 18} width={width * 0.44} height={7} rx={3} fill={hatColors.accent} />
            </g>
          )}
          {hat.id === "hat-flower" && (
            <g>
              <path
                d={`M${cx - width * 0.3} ${top - 4} q ${width * 0.3} -22 ${width * 0.6} 0`}
                fill="none"
                stroke={hatColors.accent}
                strokeWidth={5}
                strokeLinecap="round"
              />
              {[-0.22, -0.06, 0.1, 0.26].map((kx, i) => (
                <g key={i}>
                  {[0, 72, 144, 216, 288].map((deg) => (
                    <ellipse
                      key={deg}
                      cx={cx + width * kx + Math.cos((deg * Math.PI) / 180) * 6}
                      cy={top - 12 + Math.sin((deg * Math.PI) / 180) * 6}
                      rx={4.5}
                      ry={3}
                      fill={hatColors.main}
                      transform={`rotate(${deg} ${cx + width * kx} ${top - 12})`}
                    />
                  ))}
                  <circle cx={cx + width * kx} cy={top - 12} r={3} fill={hatColors.accent} />
                </g>
              ))}
            </g>
          )}
          {hat.id === "hat-party" && (
            <g>
              <path d={`M${cx - 16} ${top - 4} L${cx} ${top - 54} L${cx + 16} ${top - 4} z`} fill={hatColors.main} />
              <circle cx={cx} cy={top - 56} r={6} fill={hatColors.accent} />
            </g>
          )}
          {hat.id === "hat-wizard" && (
            <g>
              <path
                d={`M${cx - 30} ${top - 4} L${cx + 2} ${top - 74} L${cx + 30} ${top - 4} z`}
                fill={hatColors.main}
              />
              <ellipse cx={cx} cy={top - 4} rx={38} ry={8} fill={hatColors.dark ?? hatColors.main} />
              {[
                [0.0, -26],
                [-0.35, -40],
                [0.3, -46],
              ].map(([dx, dy], i) => (
                <circle key={i} cx={cx + width * 0.1 * dx} cy={top + dy} r={2.4} fill={hatColors.accent} />
              ))}
            </g>
          )}
          {hat.id === "hat-headphones" && (
            <g>
              <path
                d={`M${cx - width * 0.34} ${top + 2} q ${width * 0.34} -48 ${width * 0.68} 0`}
                fill="none"
                stroke={hatColors.main}
                strokeWidth={6}
                strokeLinecap="round"
              />
              <rect x={cx - width * 0.4} y={top - 4} width={14} height={26} rx={7} fill={hatColors.main} />
              <rect x={cx + width * 0.4 - 14} y={top - 4} width={14} height={26} rx={7} fill={hatColors.main} />
              <circle cx={cx - width * 0.4 + 7} cy={top + 9} r={3} fill={hatColors.accent} />
              <circle cx={cx + width * 0.4 - 7} cy={top + 9} r={3} fill={hatColors.accent} />
            </g>
          )}
          {hat.id === "hat-crown" && (
            <g>
              <path
                d={`M${cx - 30} ${top - 6} l 6 -26 l 12 14 l 12 -22 l 12 22 l 12 -14 l 6 26 z`}
                fill={hatColors.main}
                stroke={hatColors.accent}
                strokeWidth={2}
              />
              {[-18, 0, 18].map((dx) => (
                <circle key={dx} cx={cx + dx} cy={top - 14} r={3} fill={hatColors.accent} />
              ))}
            </g>
          )}
          {hat.id === "hat-santa" && (
            <g>
              <path
                d={`M${cx - width * 0.3} ${top - 2} q ${width * 0.14} -46 ${width * 0.34} -42 q ${width * 0.26} 6 ${width * 0.28} 42 z`}
                fill={hatColors.main}
              />
              <rect x={cx - width * 0.32} y={top - 8} width={width * 0.64} height={12} rx={6} fill={hatColors.accent} />
              <circle cx={cx + width * 0.32} cy={top - 40} r={8} fill={hatColors.accent} />
            </g>
          )}
          {hat.id === "hat-antenna" && (
            <g>
              {[
                [-18, -44],
                [16, -52],
              ].map(([dx, dy], i) => (
                <g key={i}>
                  <path d={`M${cx + dx * 0.5} ${top - 4} q ${dx * 0.2} ${dy / 2} ${dx} ${dy}`} fill="none" stroke={hatColors.main} strokeWidth={2.5} />
                  <circle cx={cx + dx} cy={top + dy} r={5} fill={hatColors.accent}>
                    <animate attributeName="opacity" values="1;0.2;1" dur="1.8s" begin={`${i * 0.6}s`} repeatCount="indefinite" />
                  </circle>
                </g>
              ))}
            </g>
          )}
          {hat.id === "hat-halo" && (
            <g>
              <ellipse cx={cx} cy={top - 44} rx={34} ry={9} fill="none" stroke={hatColors.main} strokeWidth={6} opacity={0.9}>
                <animate attributeName="cy" values={`${top - 44};${top - 50};${top - 44}`} dur="3.2s" repeatCount="indefinite" />
              </ellipse>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
