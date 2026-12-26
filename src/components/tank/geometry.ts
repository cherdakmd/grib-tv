import { JAR_SHAPES } from "@/lib/game";
import { f } from "./utils";

// ===========================================================================
// Геометрия стеклянной банки. Мы смотрим на неё чуть сверху: каждое горизонтальное
// сечение — эллипс с отношением осей K. Профиль боковой стенки задаётся функцией
// полуширины от высоты, а дно — суперэллипс (скруглённый «прямоугольник»).
// Из этого строятся внешний контур, внутренний контур (под жидкость),
// блики вдоль стенки и допустимые уровни чая.
// ===========================================================================

export const K = 0.2;
export const CX = 160;
const WALL = 4.5; // толщина стенки
const BASE = 7; // толщина дна

type Profile = {
  hwAt: (u: number) => number; // u: 0 (горлышко) … 1 (низ боковой стенки)
  n: number; // показатель суперэллипса дна
  corner: number; // глубина скругления дна сверх перспективы
  liquidTop: (rimY: number, yb: number) => number;
};

function profileOf(id: string, w: number): Profile {
  const half = w / 2;
  switch (id) {
    case "tall":
      return { hwAt: () => half, n: 2.7, corner: 14, liquidTop: (r) => r + 30 };
    case "pot":
      return { hwAt: (u) => half - 12 * u, n: 3, corner: 12, liquidTop: (r) => r + 30 };
    case "round":
      return {
        hwAt: (u) => half * 0.66 + half * 0.34 * Math.sin(Math.min(1, u / 0.5) * Math.PI / 2),
        n: 2,
        corner: 74,
        liquidTop: (r) => r + 48,
      };
    case "flask":
      return {
        hwAt: (u) => (u < 0.2 ? 34 : 34 + (88 - 34) * ((u - 0.2) / 0.8)),
        n: 3,
        corner: 6,
        liquidTop: (r, yb) => r + (yb - r) * 0.2 + 18,
      };
    default:
      return { hwAt: () => half, n: 2.7, corner: 16, liquidTop: (r) => r + 30 };
  }
}

function bottomHw(y: number, hwB: number, yb: number, bh: number, n: number): number {
  const s = (y - yb) / bh;
  if (s <= 0) return hwB;
  if (s >= 1) return 0;
  const sin = Math.pow(s, n / 2);
  const cos = Math.sqrt(Math.max(0, 1 - sin * sin));
  return hwB * Math.pow(cos, 2 / n);
}

function outlinePath(hwFn: (y: number) => number, rimY: number, yb: number, hwB: number, bh: number, n: number): string {
  const right: Array<[number, number]> = [];
  const S = 28;
  for (let i = 0; i <= S; i += 1) {
    const y = rimY + ((yb - rimY) * i) / S;
    right.push([hwFn(y), y]);
  }
  const B = 18;
  for (let j = 1; j <= B; j += 1) {
    const th = (j / B) * (Math.PI / 2);
    right.push([hwB * Math.pow(Math.cos(th), 2 / n), yb + bh * Math.pow(Math.sin(th), 2 / n)]);
  }
  const r = right.map(([hw, y]) => `${f(CX + hw)} ${f(y)}`);
  const l = right.map(([hw, y]) => `${f(CX - hw)} ${f(y)}`).reverse();
  return `M${r.join("L")}L${l.join("L")}Z`;
}

export type Jar = {
  id: string;
  rimY: number;
  rimRx: number;
  rimRy: number;
  yb: number;
  bottomY: number;
  innerBottom: number;
  outline: string;
  inner: string;
  hwOut: (y: number) => number;
  hwIn: (y: number) => number;
  liquidY: (fill: number) => number;
  /** Полоса блика вдоль стенки: side −1 слева, +1 справа. */
  band: (side: 1 | -1, inset: number, width: number, y0: number, y1: number) => string;
  topY: number;
  base: number;
};

const cache = new Map<string, Jar>();

export function getJar(id: string): Jar {
  const hit = cache.get(id);
  if (hit) return hit;
  const s = JAR_SHAPES[id] ?? JAR_SHAPES.classic;
  const p = profileOf(id in JAR_SHAPES ? id : "classic", s.w);
  const hwTop = p.hwAt(0);
  const hwB = p.hwAt(1);
  const rimY = s.y + K * hwTop;
  const bottomY = s.y + s.h;
  const bh = K * hwB + p.corner;
  const yb = bottomY - bh;
  const sideH = yb - rimY;
  const hwSide = (y: number) => p.hwAt(Math.max(0, Math.min(1, (y - rimY) / sideH)));

  const hwOut = (y: number) => (y <= yb ? hwSide(y) : bottomHw(y, hwB, yb, bh, p.n));
  const bhIn = bh - BASE;
  const hwBIn = hwB - WALL;
  const hwIn = (y: number) => (y <= yb ? Math.max(0, hwSide(y) - WALL) : bottomHw(y, hwBIn, yb, bhIn, p.n));
  const innerBottom = yb + bhIn;

  const outline = outlinePath(hwSide, rimY, yb, hwB, bh, p.n);
  const inner = outlinePath((y) => Math.max(0, hwSide(y) - WALL), rimY, yb, hwBIn, bhIn, p.n);

  const lMax = innerBottom - 46;
  const lMin = Math.min(lMax - 40, p.liquidTop(rimY, yb));
  const liquidY = (fill: number) => lMax - Math.max(0, Math.min(1, fill)) * (lMax - lMin);

  const band = (side: 1 | -1, inset: number, width: number, y0: number, y1: number) => {
    const N = 24;
    const a: string[] = [];
    const b: string[] = [];
    for (let i = 0; i <= N; i += 1) {
      const t = i / N;
      const y = y0 + (y1 - y0) * t;
      const taper = 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * t), 0.55);
      const edge = hwIn(y) - inset;
      a.push(`${f(CX + side * edge)} ${f(y)}`);
      b.push(`${f(CX + side * (edge - width * taper))} ${f(y)}`);
    }
    return `M${a.join("L")}L${b.reverse().join("L")}Z`;
  };

  const jar: Jar = {
    id,
    rimY,
    rimRx: hwTop,
    rimRy: K * hwTop,
    yb,
    bottomY,
    innerBottom,
    outline,
    inner,
    hwOut,
    hwIn,
    liquidY,
    band,
    topY: s.y,
    base: hwB,
  };
  cache.set(id, jar);
  return jar;
}
