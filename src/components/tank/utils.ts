// Мелкие помощники для процедурной графики банки: цвета, детерминированный
// генератор случайных чисел и органические контуры (нити, пятна).

export const f = (n: number): string => (Math.round(n * 10) / 10).toString();

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 — маленький детерминированный PRNG (SSR и клиент рисуют одно и то же). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseHex(hex: string): [number, number, number] {
  let h = (hex || "").trim().replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [192, 122, 44];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const hx = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const k = Math.max(0, Math.min(1, t));
  return `#${hx(ar + (br - ar) * k)}${hx(ag + (bg - ag) * k)}${hx(ab + (bb - ab) * k)}`;
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const smooth = (t: number) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** Сужающаяся к концу дрожжевая нить — закрытый контур. */
export function strandPath(x0: number, y0: number, len: number, w0: number, rand: () => number): string {
  const N = 16;
  const ph = rand() * 6.28;
  const amp = (0.05 + rand() * 0.14) * len;
  const drift = (rand() * 2 - 1) * len * 0.2;
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const x = x0 + drift * t * t + Math.sin(ph + t * 3.4) * amp * t;
    const y = y0 + len * t;
    const w = w0 * Math.pow(1 - t, 0.8) * (0.82 + 0.18 * Math.sin(t * 15 + ph)) + 0.3;
    left.push(`${f(x - w / 2)} ${f(y)}`);
    right.push(`${f(x + w / 2)} ${f(y)}`);
  }
  return `M${left.join("L")}L${right.reverse().join("L")}Z`;
}

/** Гладкий неровный овал (Catmull-Rom → кубические кривые Безье). */
export function blobPath(cx: number, cy: number, rx: number, ry: number, rand: () => number, jitter = 0.14, n = 9): string {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const j = 1 + (rand() * 2 - 1) * jitter;
    pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
  }
  const at = (i: number) => pts[(i + n) % n];
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}
