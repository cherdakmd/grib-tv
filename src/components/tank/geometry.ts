import type { JAR_SHAPES } from "@/lib/game";

type JarShape = (typeof JAR_SHAPES)[string];

export type JarGeo = {
  /** Контур стеклянного корпуса. */
  path: string;
  /** Горлышко (для тряпочки и резинки). */
  mouthX: number;
  mouthW: number;
  top: number;
  bottom: number;
  cx: number;
  /** Половина внутренней ширины банки на высоте y (с учётом толщины стекла). */
  halfAt: (y: number) => number;
};

const WALL = 7;
const CX = 160;

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Строит контур банки по её «форме» из студии и функцию внутренней ширины. */
export function buildJar(key: string, shape: JarShape): JarGeo {
  if (key === "flask" && shape.path) {
    const halfAt = (y: number) => {
      let h: number;
      if (y <= 118) h = 36;
      else if (y <= 330) h = 36 + 52 * ((y - 118) / 212);
      else h = 88 - 16 * ((y - 330) / 36) ** 2;
      return Math.max(10, h - WALL);
    };
    return { path: shape.path, mouthX: 124, mouthW: 72, top: 58, bottom: 366, cx: CX, halfAt };
  }

  if (key === "round") {
    const t = 92;
    const b = 354;
    const d =
      `M${CX - 62} ${t} H${CX + 62} ` +
      `C${CX + 62} ${t + 46} ${CX + 99} ${t + 62} ${CX + 99} ${t + 132} ` +
      `C${CX + 99} ${t + 212} ${CX + 70} ${b} ${CX} ${b} ` +
      `C${CX - 70} ${b} ${CX - 99} ${t + 212} ${CX - 99} ${t + 132} ` +
      `C${CX - 99} ${t + 62} ${CX - 62} ${t + 46} ${CX - 62} ${t} Z`;
    const halfAt = (y: number) => {
      const dy = y - t;
      let h: number;
      if (dy < 0) h = 62;
      else if (dy < 132) {
        const k = dy / 132;
        const s = k * k * (3 - 2 * k);
        h = 62 + 37 * s;
      } else if (dy < 200) h = 99;
      else {
        const k = clamp((dy - 200) / (b - t - 200), 0, 1);
        h = 99 * Math.sqrt(1 - k * k * 0.92);
      }
      return Math.max(10, h - WALL);
    };
    return { path: d, mouthX: CX - 62, mouthW: 124, top: t, bottom: b, cx: CX, halfAt };
  }

  // прямые банки: classic / tall / pot
  const { x, y, w, h } = shape;
  const rt = 10;
  const rb = Math.min(shape.rx, w / 2, 44);
  const d =
    `M${x + rt} ${y} H${x + w - rt} Q${x + w} ${y} ${x + w} ${y + rt} ` +
    `V${y + h - rb} Q${x + w} ${y + h} ${x + w - rb} ${y + h} ` +
    `H${x + rb} Q${x} ${y + h} ${x} ${y + h - rb} ` +
    `V${y + rt} Q${x} ${y} ${x + rt} ${y} Z`;
  const halfAt = (yy: number) => {
    let half = w / 2;
    const fromBottom = y + h - yy;
    if (fromBottom < rb) half = w / 2 - rb + Math.sqrt(Math.max(0, rb * rb - (rb - fromBottom) ** 2));
    return Math.max(10, half - WALL);
  };
  return { path: d, mouthX: x, mouthW: w, top: y, bottom: y + h, cx: x + w / 2, halfAt };
}
