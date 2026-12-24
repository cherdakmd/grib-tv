// Unit tests for the desktop simulation engine and the influence pipeline.
// Run: npm test   (uses the built-in node:test runner, no extra dependencies)
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");

const engine = require("../src/engine");
const { Store } = require("../src/store");
const { applyInfluence } = require("../src/influence");

function tmpStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gribtv-test-"));
  return new Store(path.join(dir, "data.json"));
}

test("parseChat recognises commands and aliases", () => {
  assert.deepEqual(engine.parseChat("!чай"), { kind: "effect", code: "feed_tea" });
  assert.deepEqual(engine.parseChat("  !Гладить  "), { kind: "effect", code: "pet" });
  assert.deepEqual(engine.parseChat("привет всем"), { kind: "effect", code: "talk" });
  assert.deepEqual(engine.parseChat("!help"), { kind: "help" });
  assert.deepEqual(engine.parseChat("просто болтаю"), { kind: "chat" });
  assert.deepEqual(engine.parseChat(""), { kind: "chat" });
});

test("parseChat keeps the casing of a new name", () => {
  assert.deepEqual(engine.parseChat("!имя Кефирчик"), { kind: "rename", name: "Кефирчик" });
  assert.deepEqual(engine.parseChat("!name SuperGrib"), { kind: "rename", name: "SuperGrib" });
});

test("effectForAmount maps donation sums to effects", () => {
  assert.equal(engine.effectForAmount(1), "donation_boost");
  assert.equal(engine.effectForAmount(150), "big_feed");
  assert.equal(engine.effectForAmount(300), "super_feed");
  assert.equal(engine.effectForAmount(1000), "mythic_mutate");
  assert.equal(engine.effectForAmount(500, { mutate: 400, superFeed: 100 }), "mythic_mutate");
});

test("stageForGrowth follows the growth thresholds", () => {
  assert.equal(engine.stageForGrowth(0), "baby");
  assert.equal(engine.stageForGrowth(50), "mature");
  assert.equal(engine.stageForGrowth(94), "mythic");
});

test("applyDeltas clamps vitals to 0..100", () => {
  const m = { health: 98, growth: 99, happiness: 1, fermentation: 50, sugarGrams: 10, volumeMl: 1200, stage: "baby" };
  engine.applyDeltas(m, { health: 10, growth: 10, happiness: -20, sugarGrams: -50 });
  assert.equal(m.health, 100);
  assert.equal(m.growth, 100);
  assert.equal(m.happiness, 0);
  assert.equal(m.sugarGrams, 0);
  assert.equal(m.stage, "mythic");
});

test("applyTick ferments slowly and never leaves 0..100", () => {
  const m = { health: 80, growth: 40, happiness: 60, fermentation: 40, sugarGrams: 100, volumeMl: 1000, stage: "mature" };
  engine.applyTick(m, 60); // one minute: fermentation stays inside the growth window
  assert.ok(m.fermentation >= 0 && m.fermentation <= 100);
  assert.ok(m.sugarGrams < 100, "sugar is consumed over time");
  assert.ok(m.growth > 40, "growth rises while the culture is healthy");
});

test("mutateAppearance changes colour and bumps the mutation counter", () => {
  const m = { mutation: 0, growth: 50, liquidColor: "#000000", stage: "mature" };
  engine.mutateAppearance(m);
  assert.equal(m.mutation, 1);
  assert.notEqual(m.liquidColor, "#000000");
  assert.equal(m.stage, "mythic");
});

test("Store persists mushrooms and makes only one active", () => {
  const store = tmpStore();
  const a = store.createMushroom({ name: "Альфа", isActive: true });
  const b = store.createMushroom({ name: "Бета", isActive: true });
  assert.equal(store.getMushroom(a.id).isActive, false, "previous active mushroom is deactivated");
  assert.equal(store.getActiveMushroom().id, b.id);

  // reload from disk
  const reloaded = new Store(store.filePath);
  assert.equal(reloaded.getActiveMushroom().name, "Бета");
});

test("applyInfluence applies chat commands and enforces cooldowns", () => {
  const store = tmpStore();
  const m = store.createMushroom({ name: "Тест", isActive: true });
  const first = applyInfluence(store, { source: "twitch_chat", actorName: "viewer1", message: "!трясти" });
  assert.equal(first.status, 200);
  assert.equal(first.body.event.effectCode, "shake");
  const again = applyInfluence(store, { source: "twitch_chat", actorName: "viewer1", message: "!трясти" });
  assert.equal(again.status, 429, "same viewer cannot spam a cooldown action");
  assert.equal(store.getMushroom(m.id).name, "Тест");
});

test("donations are idempotent by external id", () => {
  const store = tmpStore();
  store.createMushroom({ name: "Донатный", isActive: true });
  const input = { source: "donation_alerts", actorName: "Donor", amount: 150, currency: "RUB", externalId: "da-42" };
  const first = applyInfluence(store, input);
  assert.equal(first.status, 200);
  assert.equal(first.body.event.effectCode, "big_feed");
  const second = applyInfluence(store, input);
  assert.equal(second.body.duplicate, true, "redelivered donation is not applied twice");
  assert.equal(store.state.donations.filter((d) => d.externalId === "da-42").length, 1);
});

test("rename from a donation message is applied", () => {
  const store = tmpStore();
  store.createMushroom({ name: "Старое", isActive: true });
  const r = applyInfluence(store, {
    source: "donation_alerts", actorName: "Donor", amount: 50, currency: "RUB",
    message: "круто !имя Новое", externalId: "da-7",
  });
  assert.equal(r.body.mushroom.name, "Новое");
});
