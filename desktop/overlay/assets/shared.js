// shared.js — polling + rendering for desktop OBS overlays.
// Fetches http://127.0.0.1:8765/api/state and renders the tank, stats, feed
// and donation banners. Drop a page HTML file next to it and it just works.
"use strict";

const TEA = {
  black: "Чёрный чай", green: "Зелёный чай", hibiscus: "Каркаде",
  oolong: "Улун", herbal: "Травяной сбор",
};
const STAGES = [
  { id: "baby", label: "Малыш", emoji: "🫧" },
  { id: "young", label: "Юный гриб", emoji: "🌱" },
  { id: "mature", label: "Зрелый SCOBY", emoji: "🍄" },
  { id: "elder", label: "Старожил банки", emoji: "🎩" },
  { id: "mythic", label: "Мифический гриб", emoji: "👑" },
];
const DELTA_SHORT = { health: "ЗДР", growth: "РОСТ", happiness: "НАСТР", fermentation: "БРОЖ", sugarGrams: "САХАР", volumeMl: "ОБЪЁМ" };

function stageMeta(id) {
  return STAGES.find((s) => s.id === id) || STAGES[1];
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function fmtAmount(v, currency) {
  const sym = currency === "RUB" ? "₽" : currency === "USD" ? "$" : currency === "EUR" ? "€" : currency || "";
  return `${Math.round(Number(v) || 0).toLocaleString("ru-RU")} ${sym}`.trim();
}

/** Simplified animated SCOBY tank (self-contained SVG). */
function tankSVG(m) {
  const scale = 0.6 + (Math.min(100, Math.max(0, m.growth)) / 100) * 0.66;
  const happy = m.happiness >= 66;
  const sad = m.happiness < 38;
  const mythic = m.stage === "mythic" || m.growth >= 90;
  const name = m.name.length > 13 ? m.name.slice(0, 12) + "…" : m.name;
  const eyes = sad
    ? `<path d="M-26 -3 q6 -6 12 0" stroke="#4D2A12" stroke-width="3.4" fill="none" stroke-linecap="round"/>
       <path d="M14 -3 q6 -6 12 0" stroke="#4D2A12" stroke-width="3.4" fill="none" stroke-linecap="round"/>`
    : `<circle cx="-20" cy="-4" r="${happy ? 5.2 : 4.4}" fill="#3A1E0D"/><circle cx="20" cy="-4" r="${happy ? 5.2 : 4.4}" fill="#3A1E0D"/>
       <circle cx="-18.2" cy="-6" r="1.7" fill="#fff"/><circle cx="21.8" cy="-6" r="1.7" fill="#fff"/>`;
  const mouth = happy
    ? `<path d="M-13 9 Q0 25 13 9 Z" fill="#7A3B2E"/><ellipse cx="0" cy="16.5" rx="5" ry="3.4" fill="#EF8F8F"/>`
    : sad
      ? `<path d="M-12 18 Q0 8 12 18" stroke="#4D2A12" stroke-width="3.4" fill="none" stroke-linecap="round"/>`
      : `<path d="M-11 13 Q0 20 11 13" stroke="#4D2A12" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  const crown = mythic
    ? `<g transform="translate(0 -38)"><path d="M-23 2 L-23 -15 L-9 -5 L0 -22 L9 -5 L23 -15 L23 2 Z" fill="#E8B33C" stroke="#A9740F" stroke-width="2" stroke-linejoin="round"/>
       <circle cx="-11.5" cy="-5" r="2.8" fill="#FF5A2C"/><circle cx="0" cy="-11" r="3.2" fill="#9146FF"/><circle cx="11.5" cy="-5" r="2.8" fill="#3FC978"/></g>`
    : "";
  return `
  <svg viewBox="0 0 320 400" style="width:100%;height:auto;display:block;filter:drop-shadow(0 24px 34px rgba(0,0,0,0.45))">
    <defs>
      <linearGradient id="sg" x1="0" y1="-30" x2="0" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F7E9C8"/><stop offset="55%" stop-color="#ECD7AC"/><stop offset="100%" stop-color="#D3B583"/>
      </linearGradient>
      <clipPath id="jc"><rect x="58" y="78" width="204" height="286" rx="38"/></clipPath>
    </defs>
    <ellipse cx="160" cy="374" rx="98" ry="15" fill="#241206" opacity="0.3"/>
    <rect x="58" y="78" width="204" height="286" rx="38" fill="rgba(255,255,255,0.14)"/>
    <g clip-path="url(#jc)">
      <rect x="58" y="172" width="204" height="196" fill="${esc(m.liquidColor)}"/>
      <ellipse cx="160" cy="172" rx="102" ry="9.5" fill="${esc(m.liquidColor)}"/>
      <ellipse cx="160" cy="170.5" rx="96" ry="6.5" fill="#fff" opacity="0.16"/>
      <g transform="translate(160 168) scale(${scale})">
        <ellipse cx="0" cy="18" rx="80" ry="11" fill="#3A1E0D" opacity="0.18"/>
        <path d="M-82 2 C-82 -20 -58 -30 0 -30 C58 -30 82 -20 82 2 C82 24 58 32 0 32 C-58 32 -82 24 -82 2 Z"
              fill="url(#sg)" stroke="#B8945F" stroke-width="2.4"/>
        <ellipse cx="-34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5"/>
        <ellipse cx="34" cy="9" rx="7.5" ry="4.6" fill="#EF8F8F" opacity="0.5"/>
        ${eyes}${mouth}${crown}
      </g>
      <g>
        <rect x="102" y="252" width="116" height="58" rx="12" fill="#F9EEDA" stroke="#CBB184" stroke-width="1.6"/>
        <text x="160" y="277" text-anchor="middle" font-family="sans-serif" font-size="12.5" font-weight="800" fill="#572E13">${esc(name)}</text>
        <text x="160" y="295" text-anchor="middle" font-family="sans-serif" font-size="8.5" font-weight="800" letter-spacing="1.4" fill="#975316">${esc((TEA[m.teaType] || "Чай").toUpperCase())}</text>
        <text x="160" y="305.5" text-anchor="middle" font-family="sans-serif" font-size="7.5" font-weight="700" fill="#B08A55">${esc(stageMeta(m.stage).emoji)} ${esc(stageMeta(m.stage).label.toUpperCase())}</text>
      </g>
    </g>
    <rect x="58" y="78" width="204" height="286" rx="38" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="3"/>
    <path d="M50 86 C68 58 252 58 270 86 L263 102 C236 83 84 83 57 102 Z" fill="#EFE2C6" stroke="#D8C197" stroke-width="2"/>
    <rect x="57" y="88" width="206" height="12" rx="6" fill="#C9A86A"/>
  </svg>`;
}

function meterRow(label, value, barClass) {
  return `
    <div>
      <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;color:rgba(255,255,255,0.7);margin-bottom:4px">
        <span>${label}</span><span>${Math.round(value)}</span>
      </div>
      <div style="height:8px;border-radius:999px;background:rgba(0,0,0,0.4);overflow:hidden">
        <div class="meter" style="height:100%;width:${Math.min(100, Math.max(0, value))}%;border-radius:999px;background:${barClass}"></div>
      </div>
    </div>`;
}

function statsGrid(m) {
  return `
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px">
      ${meterRow("Здоровье", m.health, "linear-gradient(90deg,#4e7d33,#9bd15f)")}
      ${meterRow("Рост SCOBY", m.growth, "linear-gradient(90deg,#783f15,#d69f52)")}
      ${meterRow("Настроение", m.happiness, "linear-gradient(90deg,#e8890c,#ffd166)")}
      ${meterRow("Брожение", m.fermentation, "linear-gradient(90deg,#6d28d9,#bda0ff)")}
    </div>`;
}

function feedItem(e) {
  const isDonation = e.source === "donation_alerts" && Number(e.amount) > 0;
  const isTwitch = e.source === "twitch_chat" || e.source === "twitch_pubsub";
  const cls = isDonation ? "donation" : isTwitch ? "twitch" : "";
  const chips = Object.entries(e.deltas || {})
    .filter(([, v]) => Number(v) !== 0)
    .map(([k, v]) => `<span class="delta ${Number(v) >= 0 ? "pos" : "neg"}">${DELTA_SHORT[k] || k} ${Number(v) > 0 ? "+" : ""}${v}</span>`)
    .join("");
  return `
  <li class="feed-item pop-in ${cls}">
    <div class="feed-head">
      <span>${esc(e.actorName)}</span>
      <span style="color:rgba(255,255,255,0.55);font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em">${esc(e.effectLabel)}</span>
      ${isDonation ? `<span class="amount">${esc(fmtAmount(e.amount, e.currency))}</span>` : ""}
    </div>
    ${e.message ? `<p class="feed-msg">${esc(e.message)}</p>` : ""}
    ${e.reaction ? `<p class="feed-reaction">🍄 ${esc(e.reaction)}</p>` : ""}
    ${chips ? `<div>${chips}</div>` : ""}
  </li>`;
}

function donationBanner(e) {
  return `
  <div class="banner-drop" style="width:min(560px,92vw);border-radius:18px;background:linear-gradient(90deg,#e23f12,#ff5a2c,#ff8a5c);padding:2px;box-shadow:0 30px 70px -18px rgba(255,90,44,0.9)">
    <div style="display:flex;align-items:center;gap:12px;border-radius:16px;background:rgba(42,18,6,0.95);padding:14px 16px">
      <div style="width:48px;height:48px;border-radius:12px;background:rgba(255,90,44,0.25);display:grid;place-items:center;font-size:24px">💸</div>
      <div style="flex:1;min-width:0">
        <p style="font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:0.2em;color:#ffb59c">DonationAlerts · ${esc(e.effectLabel)}</p>
        <p style="font-size:16px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          ${esc(e.actorName)} ${Number(e.amount) > 0 ? `<span style="color:#ffd166">${esc(fmtAmount(e.amount, e.currency))}</span>` : ""}
        </p>
        ${e.message ? `<p style="font-size:13px;color:rgba(255,255,255,0.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">«${esc(e.message)}»</p>` : ""}
      </div>
      <span style="font-size:20px">✨</span>
    </div>
  </div>`;
}

const GribOverlay = {
  seen: null,
  bannerTimer: null,
  baseUrl: (() => {
    const q = new URLSearchParams(window.location.search);
    return q.get("base") || `http://127.0.0.1:${window.location.port || 8765}`;
  })(),
  async fetchState() {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("mushroom");
    const url = id ? `${this.baseUrl}/api/mushrooms/${id}` : `${this.baseUrl}/api/state`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  noteDonation(data) {
    const events = data.events || [];
    if (!this.seen) {
      this.seen = new Set(events.map((e) => e.id));
      return null;
    }
    const fresh = events.find((e) => e.source === "donation_alerts" && !this.seen.has(e.id));
    events.forEach((e) => this.seen.add(e.id));
    return fresh || null;
  },
  showBanner(el, event) {
    if (!el || !event) return;
    el.innerHTML = donationBanner(event);
    el.style.display = "flex";
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { el.innerHTML = ""; el.style.display = "none"; }, 6000);
  },
};

window.GribOverlay = GribOverlay;
window.GribTank = { tankSVG, statsGrid, feedItem, meterRow, stageMeta, esc, fmtAmount, donationBanner };
