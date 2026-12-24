// influence.js — the one pipeline through which chat commands, panel buttons,
// Twitch IRC and DonationAlerts all change the mushroom (mirrors the web service).
"use strict";

const {
  DEFAULT_EFFECTS, applyDeltas, applyTick, effectForAmount, mutateAppearance,
  parseChat, parseRenameAnywhere, reactionFor, uid,
} = require("./engine");

const cooldowns = new Map(); // `${actor}|${code}` -> last timestamp

function tickAndPersist(store, mushroom) {
  const dt = (Date.now() - new Date(mushroom.lastTickAt).getTime()) / 1000;
  if (dt >= 1) {
    applyTick(mushroom, dt);
    mushroom.lastTickAt = new Date().toISOString();
    store.save();
  }
  return mushroom;
}

function applyInfluence(store, input) {
  const settings = store.getSettings();

  // Idempotency for DonationAlerts redeliveries.
  if (input.externalId) {
    const existing = store.donationByExternalId(input.externalId);
    if (existing) {
      const ev = existing.eventId ? store.state.events.find((e) => e.id === existing.eventId) || null : null;
      return { status: 200, body: { duplicate: true, event: ev, donationId: existing.id } };
    }
  }

  let mushroom = input.mushroomId ? store.getMushroom(input.mushroomId) : null;
  if (!mushroom) mushroom = store.getActiveMushroom();
  if (!mushroom) return { status: 404, body: { error: "Гриб ещё не выращен — создайте первого гриба." } };

  tickAndPersist(store, mushroom);

  const source = input.source || "web";
  const actorName =
    (input.actorName || "").trim().slice(0, 40) ||
    (source === "donation_alerts" ? "Анонимный донатер" : source === "twitch_chat" ? "Зритель Twitch" : "Гость лаборатории");
  const message = (input.message || "").trim().slice(0, 500);
  const amount = input.amount && Number.isFinite(input.amount) && input.amount > 0 ? input.amount : null;
  const currency = (input.currency || settings.daCurrency || "RUB").slice(0, 8);

  let code;
  let pendingRename = null;
  if (input.effectCode) {
    code = input.effectCode;
  } else if (source === "donation_alerts" && amount !== null) {
    code = effectForAmount(amount, { mutate: settings.mutateThreshold, superFeed: settings.superFeedThreshold });
  } else {
    const parsed = parseChat(message);
    if (parsed.kind === "effect") code = parsed.code;
    else if (parsed.kind === "rename") { code = "rename"; pendingRename = parsed.name; }
    else if (parsed.kind === "help") code = "help";
    else code = "chat";
  }
  if (source === "donation_alerts") {
    const renamed = parseRenameAnywhere(message);
    if (renamed) pendingRename = renamed;
  }

  const effectRow = store.getEffectByCode(code);
  const effectDef = DEFAULT_EFFECTS.find((d) => d.code === code);
  const deltas = code === "chat" || code === "help" || code === "rename"
    ? {}
    : (effectRow ? effectRow.deltas : effectDef ? effectDef.deltas : {});
  const label =
    code === "chat" ? (source === "twitch_chat" ? "Сообщение Twitch-чата" : "Сообщение в лаборатории")
    : code === "help" ? "Список команд"
    : code === "rename" ? "Переименование гриба"
    : (effectRow ? effectRow.label : effectDef ? effectDef.label : code);
  const special = (effectRow && effectRow.special) || (effectDef && effectDef.special) || null;
  const cooldown = effectRow ? effectRow.cooldownSeconds : effectDef ? effectDef.cooldownSeconds : 0;

  const isPaid = source === "donation_alerts" && amount !== null;
  if (!isPaid && cooldown > 0 && code !== "chat" && code !== "help" && code !== "rename") {
    const key = `${actorName}|${code}`;
    const last = cooldowns.get(key);
    if (last && Date.now() - last < cooldown * 1000) {
      return {
        status: 429,
        body: { error: "cooldown", retryAfter: cooldown, message: `Гриб ещё переваривает предыдущий эффект: подожди ${cooldown} c.` },
      };
    }
    cooldowns.set(key, Date.now());
  }

  applyDeltas(mushroom, deltas);
  if (special === "mutate") mutateAppearance(mushroom);
  if (pendingRename) mushroom.name = pendingRename.slice(0, 60);

  let reaction = reactionFor(code, { name: mushroom.name });
  if (pendingRename && code !== "rename") reaction += ` Кстати, новое имя — «${mushroom.name}».`;
  mushroom.updatedAt = new Date().toISOString();
  store.save();

  const event = store.addEvent({
    id: uid(), mushroomId: mushroom.id, userId: null,
    effectId: effectRow ? effectRow.id : null,
    source, actorName, effectCode: code, effectLabel: label,
    message: message || null, amount, currency, deltas, reaction,
    createdAt: new Date().toISOString(),
  });

  let donationId = null;
  if (isPaid) {
    const donation = store.addDonation({
      id: uid(), eventId: event.id, externalId: input.externalId || null,
      ownerId: null, donorName: actorName, amount, currency,
      message: message || null, source: "donation_alerts", status: "applied",
      createdAt: new Date().toISOString(),
    });
    donationId = donation.id;
  }

  return { status: 200, body: { mushroom, event, donationId, reaction } };
}

module.exports = { applyInfluence, tickAndPersist };
