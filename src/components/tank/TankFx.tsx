"use client";

import { useEffect, useRef } from "react";
import { fxKindFor, type TankFxEvent } from "./fx-kinds";

// ===========================================================================
// Живой слой банки на <canvas>: пузырьки CO₂ (по стенкам, под SCOBY, всплывают
// и лопаются кольцами на поверхности), взвесь дрожжей, блики на чае и
// реакции на действия зрителей — налив чая, сахар, сердечки, пение, тряска…
// Координаты — в единицах viewBox банки (320×400), канвас масштабируется сам.
// ===========================================================================

export type FxGeo = {
  cx: number;
  surfaceY: number;
  surfaceRx: number;
  scobyR: number;
  scobyTop: number;
  scobyBottomAt: (x: number) => number;
  hasScoby: boolean;
  innerBottom: number;
  rimY: number;
  hwIn: (y: number) => number;
  outline: string;
  liquid: string;
  accent: string;
  mutated: boolean;
  mythic: boolean;
};

type Props = {
  geo: FxGeo;
  /** 0..1 — насколько бурное брожение. */
  activity: number;
  fizz: number;
  sleeping: boolean;
  filth: number;
  event: TankFxEvent | null;
};

type P = {
  k: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
  ph: number;
  rot: number;
  vr: number;
  c: string;
  side: number;
  off: number;
  st: number;
  fr: boolean;
  dead: boolean;
  txt: string;
};

const TAU = Math.PI * 2;
const PERSPECTIVE = 0.2;

export default function TankFx(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  const api = useRef<{ trigger: (e: TankFxEvent) => void } | null>(null);

  useEffect(() => {
    live.current = props;
  });

  const nonce = props.event?.nonce ?? 0;
  useEffect(() => {
    const ev = live.current.event;
    if (ev && ev.nonce === nonce) api.current?.trigger(ev);
  }, [nonce]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let scale = 1;
    let dpr = 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      scale = r.width / 320;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    let visible = true;
    const io = new IntersectionObserver((es) => {
      visible = es[0]?.isIntersecting ?? true;
    });
    io.observe(canvas);

    const parts: P[] = [];
    const rnd = Math.random;
    const R = (a: number, b: number) => a + rnd() * (b - a);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    let time = 0;
    const acc = { bub: 0, glint: 0, z: 0, orb: 0, star: 0, spk: 0 };
    const pours: Array<{ t: number; dur: number; x: number }> = [];
    const flashes: Array<{ t: number; dur: number; color: string; s: number }> = [];
    const sweeps: Array<{ t: number; dur: number }> = [];
    const queue: Array<{ at: number; fn: () => void }> = [];
    let pathCache: { d: string; path: Path2D } | null = null;

    const add = (k: string, o: Partial<P> = {}) => {
      parts.push({
        k, x: 0, y: 0, vx: 0, vy: 0, r: 2, age: 0, life: 2, ph: rnd() * TAU, rot: 0, vr: 0, c: "#fff",
        side: 0, off: 0, st: 0, fr: false, dead: false, txt: "", ...o,
      });
    };
    const later = (sec: number, fn: () => void) => queue.push({ at: time + sec, fn });
    const flash = (color: string, s = 1, dur = 0.9) => flashes.push({ t: 0, dur, color, s });
    const geo = () => live.current.geo;

    const ripple = (x: number, y: number, r = 3) => add("rip", { x, y, r, life: 0.9, c: "255,244,214" });

    const spawnBubble = (o: { anywhere?: boolean; boost?: number; c?: string } = {}) => {
      const g = geo();
      const yMax = g.innerBottom - 7;
      const yMin = g.surfaceY + 22;
      const span = Math.max(10, yMax - yMin);
      const y = o.anywhere ? yMax - rnd() * span : yMax - Math.pow(rnd(), 1.6) * Math.min(72, span);
      const r = 0.9 + Math.pow(rnd(), 2.3) * 3.1;
      const hw = Math.max(6, g.hwIn(y) - 6);
      add("bub", {
        x: g.cx + (rnd() * 2 - 1) * hw * 0.92,
        y,
        vy: -(15 + r * 9 + rnd() * 9) * (o.boost ?? 1),
        r,
        side: rnd() < 0.34 ? (rnd() < 0.5 ? -1 : 1) : 0,
        off: rnd() * 5,
        c: o.c ?? "",
      });
    };

    const spawnSpeck = (anywhere = true) => {
      const g = geo();
      const y = anywhere ? g.surfaceY + 30 + rnd() * Math.max(10, g.innerBottom - g.surfaceY - 40) : g.innerBottom - 8;
      const hw = Math.max(8, g.hwIn(y) - 6);
      add("spk", { x: g.cx + (rnd() * 2 - 1) * hw, y, r: 0.5 + rnd() * 1.1, off: rnd() * 10, vx: R(-1.4, 1.4) });
    };

    // ---- действия зрителей -------------------------------------------------
    const startPour = () => {
      const g = geo();
      pours.push({ t: 0, dur: 1.7, x: g.cx + 10 });
      later(0.5, () => flash("255,196,96", 0.35, 0.8));
      for (let i = 0; i < 12; i += 1) later(0.3 + i * 0.09, () => spawnBubble({ anywhere: true, boost: 1.3 }));
    };
    const startSugar = (n: number) => {
      const g = geo();
      for (let i = 0; i < n; i += 1) {
        later(i * 0.035, () => {
          const gg = geo();
          add("crys", {
            x: gg.cx + R(-0.62, 0.62) * Math.max(24, gg.scobyR),
            y: gg.rimY - R(40, 90),
            vy: R(55, 100),
            vx: R(-6, 6),
            r: R(1.5, 2.9),
            rot: rnd() * TAU,
            vr: R(-4, 4),
            life: 3.2,
            c: pick(["255,252,242", "255,244,204", "250,236,190"]),
          });
        });
      }
      void g;
    };
    const hearts = (n: number, colors = ["#ff6b92", "#ff8fae", "#ff5a7e", "#ffb0c4"]) => {
      for (let i = 0; i < n; i += 1) {
        later(i * 0.11, () => {
          const g = geo();
          const R0 = Math.max(g.scobyR, 16);
          add("heart", { x: g.cx + R(-0.7, 0.7) * R0, y: g.scobyTop + R(-2, 8), vy: -R(26, 46), vx: R(-6, 6), r: R(5, 9), life: R(1.5, 2.3), c: pick(colors) });
        });
      }
    };
    const stars = (n: number, color: string, spread = 1) => {
      const g = geo();
      for (let i = 0; i < n; i += 1) {
        later(i * 0.03, () => {
          const gg = geo();
          const a = rnd() * TAU;
          const d = R(0.2, 1) * Math.max(gg.scobyR, 40) * spread;
          add("star", { x: gg.cx + Math.cos(a) * d, y: gg.scobyTop + Math.sin(a) * d * 0.5 - R(0, 18), vy: -R(4, 16), r: R(3, 7.5), life: R(0.8, 1.6), c: color });
        });
      }
      void g;
    };
    const orbs = (n: number, color: string) => {
      for (let i = 0; i < n; i += 1) {
        later(i * 0.05, () => {
          const g = geo();
          const y = g.innerBottom - R(10, 80);
          add("orb", { x: g.cx + R(-1, 1) * Math.max(10, g.hwIn(y) - 10), y, vy: -R(16, 34), vx: R(-4, 4), r: R(2.2, 5.2), life: R(2.2, 3.8), c: color });
        });
      }
    };

    const trigger = (e: TankFxEvent) => {
      if (Date.now() - e.nonce > 4000) return;
      const kind = fxKindFor(e.code);
      const g = geo();
      const amt = Number(e.amount ?? 0);
      const cx = g.cx;
      const top = g.scobyTop;
      switch (kind) {
        case "pour":
          startPour();
          break;
        case "sugar":
          startSugar(28);
          break;
        case "feast":
          startPour();
          startSugar(36);
          later(0.6, () => stars(12, "255,214,120"));
          flash("255,214,120", 0.5, 1.2);
          break;
        case "love":
          hearts(10);
          flash("255,120,160", 0.32, 1);
          break;
        case "play":
          hearts(5, ["#ffd166", "#ff8fae"]);
          stars(14, "255,226,150");
          for (let i = 0; i < 14; i += 1) later(i * 0.05, () => spawnBubble({ anywhere: true, boost: 1.6 }));
          break;
        case "voice":
          for (let i = 0; i < 4; i += 1) later(i * 0.28, () => add("ring", { x: cx, y: top + 10, r: 0, life: 1.4, c: "255,244,214" }));
          break;
        case "song":
          for (let i = 0; i < 8; i += 1) {
            later(i * 0.16, () => {
              const gg = geo();
              add("note", { x: gg.cx + R(-0.6, 0.6) * Math.max(24, gg.scobyR), y: gg.scobyTop - 2, vy: -R(26, 40), vx: R(-8, 8), r: R(13, 20), life: R(1.8, 2.6), txt: pick(["♪", "♫", "♬"]), c: "255,226,160" });
            });
          }
          flash("255,226,150", 0.22, 1.4);
          break;
        case "shake":
          for (let i = 0; i < 70; i += 1) later(i * 0.008, () => spawnBubble({ anywhere: true, boost: R(1.2, 2.6) }));
          flash("255,236,200", 0.3, 0.7);
          break;
        case "wash":
          sweeps.push({ t: 0, dur: 1.3 });
          for (let i = 0; i < 16; i += 1) {
            later(i * 0.07, () => {
              const gg = geo();
              const y = R(gg.rimY + 20, gg.innerBottom - 20);
              add("soap", { x: gg.cx + R(-1, 1) * Math.max(14, gg.hwIn(y) - 8), y, vy: -R(14, 30), vx: R(-5, 5), r: R(3.5, 9.5), life: R(2, 3.2) });
            });
          }
          stars(10, "230,248,255", 1.8);
          break;
        case "heal":
          for (let i = 0; i < 12; i += 1) {
            later(i * 0.09, () => {
              const gg = geo();
              add("plus", { x: gg.cx + R(-0.7, 0.7) * Math.max(20, gg.scobyR), y: gg.scobyTop + R(-4, 10), vy: -R(22, 40), vx: R(-5, 5), r: R(4, 7), life: R(1.5, 2.2), c: pick(["120,230,150", "170,245,160", "100,214,170"]) });
            });
          }
          flash("120,230,150", 0.4, 1.2);
          break;
        case "sleep":
          for (let i = 0; i < 4; i += 1) later(i * 0.4, () => add("zz", { x: cx + R(10, 30), y: top - 4, vy: -R(14, 22), vx: R(5, 11), r: R(11, 16), life: 2.6, txt: "z", c: "186,208,255" }));
          flash("110,140,255", 0.28, 1.6);
          break;
        case "wake":
          stars(16, "255,236,170", 1.2);
          flash("255,226,150", 0.4, 0.9);
          break;
        case "mutate":
          orbs(30, g.accent);
          stars(26, "255,230,150", 1.4);
          flash(g.accent, 0.8, 1.6);
          break;
        case "toxin":
          for (let i = 0; i < 26; i += 1) later(i * 0.05, () => spawnBubble({ anywhere: true, boost: 1.4, c: "150,205,60" }));
          flash("140,190,50", 0.45, 1.4);
          break;
        default: {
          const n = Math.min(40, 12 + Math.round(amt / 40));
          orbs(Math.round(n * 0.6), "255,214,120");
          stars(n, "255,226,150", 1.3);
          flash("255,205,110", Math.min(0.8, 0.35 + amt / 3000), 1.3);
        }
      }
    };
    api.current = { trigger };

    // ---- симуляция ------------------------------------------------------------
    const update = (dt: number) => {
      time += dt;
      const L = live.current;
      const g = L.geo;

      for (let i = queue.length - 1; i >= 0; i -= 1) {
        if (queue[i].at <= time) {
          const job = queue.splice(i, 1)[0];
          job.fn();
        }
      }

      // фоновые пузырьки
      const sleepMul = L.sleeping ? 0.3 : 1;
      const rate = (0.8 + 9 * L.activity * (L.fizz / 10)) * sleepMul;
      acc.bub += dt * rate;
      while (acc.bub >= 1) {
        acc.bub -= 1;
        if (parts.length < 420) spawnBubble();
      }

      // взвесь
      const speckTarget = Math.round(7 + L.filth * 32 + L.activity * 6);
      acc.spk += dt;
      if (acc.spk > 0.25) {
        acc.spk = 0;
        let n = 0;
        for (const p of parts) if (p.k === "spk") n += 1;
        if (n < speckTarget) spawnSpeck(true);
      }

      // блики на чае
      acc.glint += dt;
      if (acc.glint > (L.sleeping ? 1.6 : 0.6)) {
        acc.glint = 0;
        const x = g.cx + R(-0.86, 0.86) * g.surfaceRx;
        const k = Math.sqrt(Math.max(0, 1 - Math.pow((x - g.cx) / g.surfaceRx, 2)));
        add("glint", { x, y: g.surfaceY + R(-0.7, 0.7) * g.surfaceRx * PERSPECTIVE * k, r: R(2.6, 5), life: R(0.7, 1.2), c: "255,248,222" });
      }

      if (L.sleeping) {
        acc.z += dt;
        if (acc.z > 2.4) {
          acc.z = 0;
          add("zz", { x: g.cx + R(12, 34), y: g.scobyTop - 6, vy: -R(14, 20), vx: R(5, 10), r: R(10, 15), life: 2.8, txt: "z", c: "186,208,255" });
        }
      }

      if (g.mythic || g.mutated) {
        acc.orb += dt;
        if (acc.orb > 0.8) {
          acc.orb = 0;
          orbs(1, g.mutated ? g.accent : "255,214,120");
        }
      }
      if (g.mythic) {
        acc.star += dt;
        if (acc.star > 0.7) {
          acc.star = 0;
          stars(1, "255,226,150", 1);
        }
      }

      // вылив чая
      for (let i = pours.length - 1; i >= 0; i -= 1) {
        const po = pours[i];
        po.t += dt;
        const t = po.t / po.dur;
        if (t >= 1) {
          pours.splice(i, 1);
          continue;
        }
        const env = Math.min(1, t / 0.12) * (1 - Math.max(0, (t - 0.74) / 0.26));
        if (env > 0.3) {
          const landY = g.hasScoby && Math.abs(po.x - g.cx) < g.scobyR ? g.scobyTop + 2 : g.surfaceY + 1;
          for (let n = 0; n < dt * 70; n += 1) {
            add("drop", { x: po.x + R(-3, 3), y: landY, vx: R(-34, 34), vy: -R(30, 75), r: R(0.9, 1.9), life: 0.7, c: "255,200,110" });
          }
          if (rnd() < dt * 8) ripple(po.x + R(-6, 6), landY, 2.5);
        }
      }
      for (let i = flashes.length - 1; i >= 0; i -= 1) {
        flashes[i].t += dt;
        if (flashes[i].t >= flashes[i].dur) flashes.splice(i, 1);
      }
      for (let i = sweeps.length - 1; i >= 0; i -= 1) {
        sweeps[i].t += dt;
        if (sweeps[i].t >= sweeps[i].dur) sweeps.splice(i, 1);
      }

      // частицы
      for (const p of parts) {
        p.age += dt;
        switch (p.k) {
          case "bub": {
            p.ph += dt * (2.5 + p.r);
            if (p.st === 0) {
              p.y += p.vy * dt;
              if (p.side) p.x = g.cx + p.side * Math.max(0, g.hwIn(p.y) - 3 - p.r - p.off * 0.4);
              else p.x += (Math.sin(p.ph) * (5 + p.r * 2) + p.vx) * dt;
              if (!p.fr && g.hasScoby && Math.abs(p.x - g.cx) < g.scobyR * 0.96) {
                const by = g.scobyBottomAt(p.x);
                if (p.y <= by + p.r * 0.5) {
                  p.st = 1;
                  p.y = by + p.r * 0.6;
                  p.life = R(1.6, 4.8);
                  p.age = 0;
                  p.side = 0;
                }
              }
              if (p.st === 0 && p.y <= g.surfaceY + 1.2) {
                if (!g.hasScoby || Math.abs(p.x - g.cx) > g.scobyR + 1) ripple(p.x, g.surfaceY + R(-1, 2), p.r * 0.9);
                p.dead = true;
              }
            } else {
              const dir = p.x >= g.cx ? 1 : -1;
              p.x += dir * (4 + p.r * 3) * dt;
              p.y = g.scobyBottomAt(p.x) + p.r * 0.6;
              if (Math.abs(p.x - g.cx) > g.scobyR * 0.97) {
                p.st = 0;
                p.fr = true;
                p.vy = -(18 + p.r * 8);
              } else if (p.age > p.life) {
                add("glint", { x: p.x, y: p.y, r: 2, life: 0.4, c: "255,236,190" });
                p.dead = true;
              }
            }
            break;
          }
          case "spk": {
            p.ph += dt;
            p.x += (Math.sin(p.ph * 0.6 + p.off) * 3 + p.vx) * dt;
            p.y += (Math.cos(p.ph * 0.45 + p.off * 1.7) * 2.4 + 0.8) * dt;
            const top = g.hasScoby ? g.scobyBottomAt(p.x) + 4 : g.surfaceY + 12;
            if (p.y < top) p.y = top;
            if (p.y > g.innerBottom - 5) p.y = g.innerBottom - 5;
            const hw = g.hwIn(p.y) - 4;
            if (Math.abs(p.x - g.cx) > hw) p.x = g.cx + Math.sign(p.x - g.cx) * hw;
            break;
          }
          case "drop":
            p.vy += 190 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.age > p.life) p.dead = true;
            break;
          case "crys": {
            p.rot += p.vr * dt;
            if (p.st === 0) {
              p.y += p.vy * dt;
              p.x += p.vx * dt;
              const onScoby = g.hasScoby && Math.abs(p.x - g.cx) < g.scobyR;
              const land = onScoby ? g.scobyTop + 1 : g.surfaceY + 2;
              if (p.y >= land) {
                p.st = 1;
                p.age = 0;
                p.life = onScoby ? 1.6 : 2.4;
                p.vy = onScoby ? 0 : 14;
                p.vx *= 0.2;
                if (!onScoby) ripple(p.x, g.surfaceY, 1.6);
              }
            } else {
              p.y += p.vy * dt;
              p.x += p.vx * dt;
              if (p.age > p.life) p.dead = true;
            }
            break;
          }
          case "heart":
          case "plus":
          case "note":
          case "zz":
            p.ph += dt * 3;
            p.x += (p.vx + Math.sin(p.ph) * 8) * dt;
            p.y += p.vy * dt;
            if (p.age > p.life) p.dead = true;
            break;
          case "soap":
            p.ph += dt * 2;
            p.x += (p.vx + Math.sin(p.ph) * 6) * dt;
            p.y += p.vy * dt;
            if (p.age > p.life) p.dead = true;
            break;
          case "orb":
            p.ph += dt * 2;
            p.x += (p.vx + Math.sin(p.ph) * 5) * dt;
            p.y += p.vy * dt;
            if (p.age > p.life || p.y < g.surfaceY + 4) p.dead = true;
            break;
          case "star":
            p.y += p.vy * dt;
            if (p.age > p.life) p.dead = true;
            break;
          default:
            if (p.age > p.life) p.dead = true;
        }
      }
      for (let i = parts.length - 1; i >= 0; i -= 1) if (parts[i].dead) parts.splice(i, 1);
    };

    // ---- рисование ------------------------------------------------------------
    const star4 = (x: number, y: number, s: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.quadraticCurveTo(x + s * 0.12, y - s * 0.12, x + s, y);
      ctx.quadraticCurveTo(x + s * 0.12, y + s * 0.12, x, y + s);
      ctx.quadraticCurveTo(x - s * 0.12, y + s * 0.12, x - s, y);
      ctx.quadraticCurveTo(x - s * 0.12, y - s * 0.12, x, y - s);
      ctx.closePath();
    };
    const fade = (p: P) => Math.max(0, Math.min(1, p.age * 5, (p.life - p.age) * 2.2));

    const draw = () => {
      const g = geo();
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      ctx.clearRect(0, 0, 320, 400);
      ctx.globalCompositeOperation = "source-over";

      for (const p of parts) {
        switch (p.k) {
          case "spk": {
            ctx.globalAlpha = 0.42;
            ctx.fillStyle = "#4a2810";
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, TAU);
            ctx.fill();
            break;
          }
          case "bub": {
            const toxic = p.c !== "";
            const a = p.st === 1 ? 0.85 : 1;
            ctx.globalAlpha = a;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, TAU);
            ctx.fillStyle = toxic ? `rgba(${p.c},0.22)` : "rgba(255,238,196,0.12)";
            ctx.fill();
            ctx.lineWidth = 0.7;
            ctx.strokeStyle = toxic ? `rgba(${p.c},0.85)` : "rgba(255,247,226,0.7)";
            ctx.stroke();
            if (p.r > 1.6) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.r * 0.72, 0.15, 1.15);
              ctx.strokeStyle = "rgba(255,236,190,0.4)";
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(p.x - p.r * 0.36, p.y - p.r * 0.38, Math.max(0.35, p.r * 0.26), 0, TAU);
            ctx.fillStyle = "rgba(255,255,255,0.95)";
            ctx.fill();
            break;
          }
          case "rip": {
            const t = p.age / p.life;
            ctx.globalAlpha = (1 - t) * 0.7;
            ctx.strokeStyle = `rgba(${p.c},0.9)`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, p.r + t * 9, (p.r + t * 9) * PERSPECTIVE * 1.4, 0, 0, TAU);
            ctx.stroke();
            break;
          }
          case "ring": {
            const t = p.age / p.life;
            ctx.globalAlpha = (1 - t) * 0.6;
            ctx.strokeStyle = `rgba(${p.c},0.9)`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 8 + t * 78, 0, TAU);
            ctx.stroke();
            break;
          }
          case "glint": {
            const t = p.age / p.life;
            const s = p.r * Math.sin(Math.PI * Math.min(1, t));
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = `rgba(${p.c},1)`;
            star4(p.x, p.y, Math.max(0.1, s));
            ctx.fill();
            break;
          }
          case "drop": {
            ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
            ctx.fillStyle = `rgba(${p.c},0.95)`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, TAU);
            ctx.fill();
            break;
          }
          case "crys": {
            const a = p.st === 0 ? 1 : Math.max(0, 1 - p.age / p.life);
            ctx.globalAlpha = a;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = `rgba(${p.c},1)`;
            ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
            ctx.fillStyle = "rgba(255,255,255,0.9)";
            ctx.fillRect(-p.r, -p.r, p.r * 0.9, p.r * 0.9);
            ctx.restore();
            if (p.st === 1 && Math.sin(p.age * 30 + p.ph) > 0.7) {
              ctx.fillStyle = "rgba(255,255,255,0.95)";
              star4(p.x, p.y, 3.2);
              ctx.fill();
            }
            break;
          }
          case "heart": {
            ctx.globalAlpha = fade(p);
            ctx.save();
            ctx.translate(p.x, p.y);
            const s = p.r / 10;
            ctx.scale(s, s);
            ctx.fillStyle = p.c;
            ctx.beginPath();
            ctx.moveTo(0, 5);
            ctx.bezierCurveTo(-12, -3, -6.5, -12, 0, -5);
            ctx.bezierCurveTo(6.5, -12, 12, -3, 0, 5);
            ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.55)";
            ctx.beginPath();
            ctx.ellipse(-4.2, -5, 2.2, 1.3, -0.6, 0, TAU);
            ctx.fill();
            ctx.restore();
            break;
          }
          case "plus": {
            ctx.globalAlpha = fade(p);
            ctx.fillStyle = `rgba(${p.c},1)`;
            const w = p.r * 0.36;
            ctx.fillRect(p.x - p.r, p.y - w, p.r * 2, w * 2);
            ctx.fillRect(p.x - w, p.y - p.r, w * 2, p.r * 2);
            break;
          }
          case "note":
          case "zz": {
            ctx.globalAlpha = fade(p);
            ctx.font = `${p.k === "zz" ? "italic 800 " : ""}${p.r * (p.k === "zz" ? 0.7 + p.age / p.life : 1)}px serif`;
            ctx.fillStyle = `rgba(${p.c},1)`;
            ctx.shadowColor = `rgba(${p.c},0.7)`;
            ctx.shadowBlur = 6;
            ctx.fillText(p.txt, p.x, p.y);
            ctx.shadowBlur = 0;
            break;
          }
          case "soap": {
            ctx.globalAlpha = fade(p) * 0.95;
            const gr = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.1, p.x, p.y, p.r);
            gr.addColorStop(0, "rgba(255,255,255,0.05)");
            gr.addColorStop(0.7, "rgba(190,230,255,0.12)");
            gr.addColorStop(0.92, "rgba(255,190,240,0.4)");
            gr.addColorStop(1, "rgba(170,255,220,0.65)");
            ctx.fillStyle = gr;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, TAU);
            ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.85)";
            ctx.beginPath();
            ctx.ellipse(p.x - p.r * 0.36, p.y - p.r * 0.4, p.r * 0.22, p.r * 0.13, -0.7, 0, TAU);
            ctx.fill();
            break;
          }
          case "orb": {
            ctx.globalCompositeOperation = "lighter";
            const a = fade(p);
            ctx.globalAlpha = a * 0.22;
            ctx.fillStyle = `rgba(${p.c.startsWith("#") ? hexToRgb(p.c) : p.c},1)`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 3, 0, TAU);
            ctx.fill();
            ctx.globalAlpha = a * 0.85;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 0.9, 0, TAU);
            ctx.fill();
            ctx.globalCompositeOperation = "source-over";
            break;
          }
          case "star": {
            const t = p.age / p.life;
            const s = p.r * Math.sin(Math.PI * Math.min(1, t));
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = `rgba(${p.c},1)`;
            star4(p.x, p.y, Math.max(0.1, s));
            ctx.fill();
            ctx.globalAlpha = 0.25;
            ctx.beginPath();
            ctx.arc(p.x, p.y, s * 1.2, 0, TAU);
            ctx.fill();
            ctx.globalCompositeOperation = "source-over";
            break;
          }
          default:
        }
      }
      ctx.globalAlpha = 1;

      // струя чая
      for (const po of pours) {
        const t = po.t / po.dur;
        const env = Math.min(1, t / 0.12) * (1 - Math.max(0, (t - 0.74) / 0.26));
        const landY = g.hasScoby && Math.abs(po.x - g.cx) < g.scobyR ? g.scobyTop + 2 : g.surfaceY + 1;
        const y0 = Math.max(-10, g.rimY - 90);
        const w = 7.5 * env;
        const gr = ctx.createLinearGradient(0, y0, 0, landY);
        gr.addColorStop(0, "rgba(214,140,50,0)");
        gr.addColorStop(0.2, "rgba(214,140,50,0.85)");
        gr.addColorStop(1, "rgba(190,110,30,0.95)");
        ctx.fillStyle = gr;
        ctx.beginPath();
        const wob = Math.sin(time * 11) * 0.7;
        ctx.moveTo(po.x - w * 0.5 + wob, y0);
        ctx.lineTo(po.x + w * 0.5 + wob, y0);
        ctx.quadraticCurveTo(po.x + w * 0.7, (y0 + landY) / 2, po.x + w * 0.42, landY);
        ctx.lineTo(po.x - w * 0.42, landY);
        ctx.quadraticCurveTo(po.x - w * 0.7, (y0 + landY) / 2, po.x - w * 0.5 + wob, y0);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,236,190,${0.55 * env})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(po.x - w * 0.22, y0 + 30);
        ctx.lineTo(po.x - w * 0.2, landY);
        ctx.stroke();
      }

      // блик мытья по стеклу
      if (sweeps.length) {
        if (!pathCache || pathCache.d !== g.outline) pathCache = { d: g.outline, path: new Path2D(g.outline) };
        for (const sw of sweeps) {
          const t = sw.t / sw.dur;
          const x = -80 + t * 480;
          ctx.save();
          ctx.clip(pathCache.path);
          const gr = ctx.createLinearGradient(x - 40, 0, x + 40, 120);
          gr.addColorStop(0, "rgba(255,255,255,0)");
          gr.addColorStop(0.5, `rgba(255,255,255,${0.55 * Math.sin(Math.PI * t)})`);
          gr.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = gr;
          ctx.fillRect(0, 0, 320, 400);
          ctx.restore();
        }
      }

      // вспышки
      for (const fl of flashes) {
        const t = fl.t / fl.dur;
        const a = fl.s * Math.pow(1 - t, 1.6) * Math.min(1, t * 8);
        ctx.globalCompositeOperation = "lighter";
        const cy = (g.rimY + g.innerBottom) / 2;
        const gr = ctx.createRadialGradient(g.cx, cy, 10, g.cx, cy, 190);
        const rgb = fl.color.startsWith("#") ? hexToRgb(fl.color) : fl.color;
        gr.addColorStop(0, `rgba(${rgb},${0.55 * a})`);
        gr.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, 320, 400);
        ctx.globalCompositeOperation = "source-over";
      }
    };

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      draw();
    };
    // стартовая взвесь, чтобы банка не была «пустой» в первый кадр
    for (let i = 0; i < 12; i += 1) spawnSpeck(true);
    for (let i = 0; i < 6; i += 1) spawnBubble({ anywhere: true });
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      api.current = null;
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}

function hexToRgb(hex: string): string {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  if (!Number.isFinite(n)) return "255,214,120";
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
