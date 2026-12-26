// Небольшие помощники для рендера банки: цвет и детерминированный «рандом».

export function parseHex(color: string, fallback = "#c07a2c"): [number, number, number] {
  let s = (color || "").trim().replace("#", "");
  if (s.length === 3) s = s.split("").map((x) => x + x).join("");
  if (!/^[0-9a-f]{6}$/i.test(s)) s = fallback.replace("#", "");
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Смешивает два цвета: t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const A = parseHex(a);
  const B = parseHex(b);
  const k = Math.min(1, Math.max(0, t));
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
}

/** Детерминированный псевдослучайный 0..1 — банка не «дёргается» между рендерами. */
export function rnd(i: number, salt = 1): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function f(n: number, digits = 1): string {
  return Number(n.toFixed(digits)).toString();
}
