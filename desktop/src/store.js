// store.js — local JSON persistence for the desktop app.
// Data lives in a single file (userData/gribtv-data.json in Electron,
// ./gribtv-data.json when the local server is run standalone).
"use strict";

const fs = require("fs");
const path = require("path");
const { DEFAULT_EFFECTS, stageForGrowth, uid } = require("./engine");

function emptyState() {
  return {
    version: 1,
    settings: {
      twitchChannel: "grib_lab_tv",
      twitchBotEnabled: true,
      daCurrency: "RUB",
      mutateThreshold: 1000,
      superFeedThreshold: 300,
      daAccessToken: null,
      daUserId: null,
      daClientId: "",
    },
    mushrooms: [],
    effects: [],
    events: [],
    donations: [],
  };
}

function seedState() {
  const state = emptyState();
  const now = new Date().toISOString();
  state.effects = DEFAULT_EFFECTS.map((e) => ({
    id: uid(), ...e, special: e.special || null, enabled: true,
    createdAt: now, updatedAt: now,
  }));
  const babula = {
    id: uid(), name: "Бабуля", teaType: "black", liquidColor: "#c07a2c",
    volumeMl: 1500, sugarGrams: 96, ageDays: 23, health: 88, growth: 54,
    happiness: 81, fermentation: 58, stage: "mature", mutation: 0,
    isActive: true, isPublic: true,
    notes: "Главная звезда канала. Любит Моцарта и долгие разговоры про брожение.",
    lastTickAt: now, createdAt: now, updatedAt: now,
  };
  state.mushrooms = [
    babula,
    {
      id: uid(), name: "Зелёный Дракон", teaType: "green", liquidColor: "#b09d3e",
      volumeMl: 1000, sugarGrams: 70, ageDays: 6, health: 80, growth: 24,
      happiness: 66, fermentation: 31, stage: "young", mutation: 0,
      isActive: false, isPublic: true,
      notes: "Эксперимент с зелёным чаем. Пахнет яблоками и летом.",
      lastTickAt: now, createdAt: now, updatedAt: now,
    },
    {
      id: uid(), name: "Каркаде-Феникс", teaType: "hibiscus", liquidColor: "#cf3f63",
      volumeMl: 2000, sugarGrams: 140, ageDays: 142, health: 96, growth: 94,
      happiness: 95, fermentation: 87, stage: "mythic", mutation: 3,
      isActive: false, isPublic: true,
      notes: "Легендарный SCOBY: пережил три переезда, холодильник и один неудачный отпуск.",
      lastTickAt: now, createdAt: now, updatedAt: now,
    },
  ];
  // A few stream history entries for the active mushroom.
  const eff = (code) => state.effects.find((e) => e.code === code);
  const seedEvents = [
    [60 * 22, "donation_alerts", "Николай", "big_feed", "Большая подача", "На развитие грибной империи!", 150, { sugarGrams: 22, health: 6, happiness: 9, fermentation: 9, growth: 2 }],
    [60 * 9, "twitch_chat", "ferment_goddess", "sing", "Спеть грибу", "!спой", null, { happiness: 12, growth: 1, health: 1 }],
    [60 * 5, "donation_alerts", "Аноним", "donation_boost", "Донат-поддержка", "Бабуля, держи сахарок", 50, { happiness: 7, fermentation: 5, health: 2, sugarGrams: 8 }],
    [15, "twitch_chat", "night_viewer_77", "feed_tea", "Подлить чая", "!чай", null, { health: 3, happiness: 4, fermentation: -8, sugarGrams: 5 }],
    [2, "donation_alerts", "МистерПузырь", "mythic_mutate", "Мифическая мутация", "МУТИРУЙ! Хочу легенду чата", 1500, { health: 16, happiness: 22, fermentation: 22, growth: 14, sugarGrams: 60 }],
  ];
  for (const [minsAgo, source, actor, code, label, message, amount, deltas] of seedEvents) {
    const createdAt = new Date(Date.now() - minsAgo * 60 * 1000).toISOString();
    const event = {
      id: uid(), mushroomId: babula.id, userId: null, effectId: eff(code) ? eff(code).id : null,
      source, actorName: actor, effectCode: code, effectLabel: label, message: message || null,
      amount: amount || null, currency: "RUB", deltas, reaction: null, createdAt,
    };
    state.events.push(event);
    if (source === "donation_alerts" && amount) {
      state.donations.push({
        id: uid(), eventId: event.id, externalId: `da-seed-${minsAgo}`, ownerId: null,
        donorName: actor, amount, currency: "RUB", message, source: "donation_alerts",
        status: "applied", createdAt,
      });
    }
  }
  state.events.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return state;
}

class Store {
  constructor(filePath) {
    this.filePath = filePath || path.join(process.cwd(), "gribtv-data.json");
    this.state = emptyState();
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.mushrooms)) {
        this.state = { ...emptyState(), ...parsed };
        return;
      }
    } catch {
      /* first run — seed below */
    }
    this.state = seedState();
    this.save();
  }

  save() {
    const tmp = `${this.filePath}.tmp`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  getSettings() {
    return this.state.settings;
  }

  updateSettings(patch) {
    Object.assign(this.state.settings, patch);
    this.save();
    return this.state.settings;
  }

  listMushrooms() {
    return [...this.state.mushrooms].sort((a, b) => Number(b.isActive) - Number(a.isActive) || new Date(b.createdAt) - new Date(a.createdAt));
  }

  getMushroom(id) {
    return this.state.mushrooms.find((m) => m.id === id) || null;
  }

  getActiveMushroom() {
    return this.state.mushrooms.find((m) => m.isActive) || this.state.mushrooms[0] || null;
  }

  createMushroom(data) {
    if (data.isActive) {
      for (const m of this.state.mushrooms) m.isActive = false;
    }
    const now = new Date().toISOString();
    const growth = Math.min(100, Math.max(0, Number(data.growth) || 35));
    const mushroom = {
      id: uid(), ownerId: null,
      name: String(data.name || "Безымянный гриб").slice(0, 60),
      teaType: data.teaType || "black",
      liquidColor: /^#[0-9a-fA-F]{6}$/.test(data.liquidColor || "") ? data.liquidColor : "#c07a2c",
      volumeMl: Math.min(5000, Math.max(100, Number(data.volumeMl) || 1200)),
      sugarGrams: Math.min(500, Math.max(0, Number(data.sugarGrams) || 90)),
      ageDays: Math.min(3650, Math.max(0, Number(data.ageDays) || 10)),
      health: Math.min(100, Math.max(0, Number(data.health) || 82)),
      growth, happiness: Math.min(100, Math.max(0, Number(data.happiness) || 70)),
      fermentation: Math.min(100, Math.max(0, Number(data.fermentation) || 45)),
      stage: stageForGrowth(growth), mutation: 0,
      isActive: Boolean(data.isActive), isPublic: data.isPublic !== false,
      notes: data.notes ? String(data.notes).slice(0, 500) : null,
      lastTickAt: now, createdAt: now, updatedAt: now,
    };
    this.state.mushrooms.push(mushroom);
    this.save();
    return mushroom;
  }

  updateMushroom(id, patch) {
    const m = this.getMushroom(id);
    if (!m) return null;
    if (patch.isActive) {
      for (const other of this.state.mushrooms) {
        if (other.id !== id) other.isActive = false;
      }
    }
    if (patch.growth !== undefined) {
      m.growth = Math.min(100, Math.max(0, Number(patch.growth) || 0));
      m.stage = stageForGrowth(m.growth);
    }
    for (const [k, v] of Object.entries(patch)) {
      if (k === "id" || k === "createdAt") continue;
      m[k] = v;
    }
    m.updatedAt = new Date().toISOString();
    this.save();
    return m;
  }

  deleteMushroom(id) {
    const before = this.state.mushrooms.length;
    this.state.mushrooms = this.state.mushrooms.filter((m) => m.id !== id);
    this.state.events = this.state.events.filter((e) => e.mushroomId !== id);
    if (this.state.mushrooms.length !== before) this.save();
    return this.state.mushrooms.length !== before;
  }

  listEffects() {
    return [...this.state.effects].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  }

  getEffect(id) {
    return this.state.effects.find((e) => e.id === id) || null;
  }

  getEffectByCode(code) {
    return this.state.effects.find((e) => e.code === code) || null;
  }

  createEffect(data) {
    if (this.getEffectByCode(data.code)) return null;
    const now = new Date().toISOString();
    const effect = {
      id: uid(), code: String(data.code).toLowerCase().slice(0, 40),
      label: String(data.label || data.code).slice(0, 60),
      description: String(data.description || "").slice(0, 220),
      icon: data.icon || "Sparkles",
      source: data.source === "donation" ? "donation" : "free",
      minAmount: Math.max(0, Number(data.minAmount) || 0),
      cooldownSeconds: Math.max(0, Math.min(3600, Number(data.cooldownSeconds) || 0)),
      sortOrder: Number(data.sortOrder) || 100,
      deltas: data.deltas && typeof data.deltas === "object" ? data.deltas : {},
      special: data.special || null,
      enabled: data.enabled !== false,
      createdAt: now, updatedAt: now,
    };
    this.state.effects.push(effect);
    this.save();
    return effect;
  }

  updateEffect(id, patch) {
    const e = this.getEffect(id);
    if (!e) return null;
    for (const [k, v] of Object.entries(patch)) {
      if (k === "id" || k === "code" || k === "createdAt") continue;
      e[k] = v;
    }
    e.updatedAt = new Date().toISOString();
    this.save();
    return e;
  }

  deleteEffect(id) {
    const before = this.state.effects.length;
    this.state.effects = this.state.effects.filter((e) => e.id !== id);
    if (this.state.effects.length !== before) this.save();
    return this.state.effects.length !== before;
  }

  addEvent(event) {
    this.state.events.unshift(event);
    this.state.events = this.state.events.slice(0, 500);
    this.save();
    return event;
  }

  listEvents(mushroomId, limit) {
    const rows = mushroomId
      ? this.state.events.filter((e) => e.mushroomId === mushroomId)
      : this.state.events;
    return rows.slice(0, limit || 30);
  }

  deleteEvent(id) {
    const before = this.state.events.length;
    this.state.events = this.state.events.filter((e) => e.id !== id);
    if (this.state.events.length !== before) this.save();
    return this.state.events.length !== before;
  }

  donationByExternalId(externalId) {
    return this.state.donations.find((d) => d.externalId === externalId) || null;
  }

  addDonation(donation) {
    this.state.donations.unshift(donation);
    this.state.donations = this.state.donations.slice(0, 500);
    this.save();
    return donation;
  }
}

module.exports = { Store, seedState, emptyState };
