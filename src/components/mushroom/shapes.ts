import { clamp } from "@/lib/game";

// ===========================================================================
// Общие утилиты отрисовки банки: детерминированный «шум» (один и тот же контур
// на сервере и клиенте), органические блобы, дуги и смешивание цветов.
// Используются всеми стилями: realistic, pixel, neon (и частично toon).
// ===========================================================================

export function seedOf(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

/** Детерминированный ГПСЧ: сервер и клиент рисуют один и тот же контур. */
export function rndSeq(seed: number): () => number {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
}

export function round(v: number): string {
  return v.toFixed(2);
}

/** Замкнутый «органический» контур: эллипс с мягкими неровностями края. */
export function blobPath(seed: number, rx: number, ry: number, wobble: number, n = 30): string {
  const rnd = rndSeq(seed);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (rnd() - 0.5) * 2 * wobble;
    pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k]);
  }
  let d = `M${round(pts[0][0])} ${round(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${round(p2[0])} ${round(p2[1])}`;
  }
  return `${d} Z`;
}

export function arcPath(rx: number, ry: number, from: number, to: number): string {
  const a0 = (from * Math.PI) / 180;
  const a1 = (to * Math.PI) / 180;
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M${round(Math.cos(a0) * rx)} ${round(Math.sin(a0) * ry)} A${round(rx)} ${round(ry)} 0 ${large} 1 ${round(
    Math.cos(a1) * rx,
  )} ${round(Math.sin(a1) * ry)}`;
}

export function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const int = Number.parseInt(full, 16);
  if (Number.isNaN(int)) return [180, 130, 70];
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  const k = clamp(t, 0, 1);
  const to = (x: number, y: number) => Math.round(x + (y - x) * k);
  return `#${[to(r1, r2), to(g1, g2), to(b1, b2)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
