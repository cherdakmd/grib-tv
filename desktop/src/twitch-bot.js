// twitch-bot.js — Twitch IRC client (tmi.js). Joins a channel in anonymous
// read mode and forwards every chat message through the influence engine.
"use strict";

class TwitchBot {
  constructor({ store, applyInfluence }) {
    this.store = store;
    this.applyInfluence = applyInfluence;
    this.client = null;
    this.channel = null;
    this.connected = false;
  }

  isAvailable() {
    try {
      require.resolve("tmi.js");
      return true;
    } catch {
      return false;
    }
  }

  async connect(channel) {
    if (this.connected) return { ok: false, error: "Бот уже подключён" };
    if (!this.isAvailable()) return { ok: false, error: "tmi.js не установлен: выполните npm install в папке desktop" };
    const tmi = require("tmi.js");
    const name = (channel || this.store.getSettings().twitchChannel || "").trim().replace(/^#/, "").toLowerCase();
    if (!name) return { ok: false, error: "Укажи название канала" };

    const client = new tmi.Client({ channels: [name], options: { debug: false } });
    client.on("message", (chan, userstate, message) => {
      const actor = userstate["display-name"] || userstate.username || "Зритель Twitch";
      const result = this.applyInfluence(this.store, {
        source: "twitch_chat",
        actorName: actor,
        message,
      });
      if (result.status === 429) {
        // rate-limited chat command: stay silent, the log already shows it
      }
    });
    client.on("connected", () => {
      this.connected = true;
      this.channel = name;
      this.store.updateSettings({ twitchChannel: name, twitchBotEnabled: true });
    });
    client.on("disconnected", () => {
      this.connected = false;
      this.client = null;
    });
    await client.connect();
    this.client = client;
    return { ok: true, channel: name };
  }

  disconnect() {
    if (this.client) {
      try { this.client.disconnect(); } catch { /* ignore */ }
    }
    this.client = null;
    this.connected = false;
    return { ok: true };
  }

  status() {
    return {
      connected: this.connected,
      channel: this.channel,
      available: this.isAvailable(),
      botEnabled: this.store.getSettings().twitchBotEnabled,
    };
  }
}

module.exports = { TwitchBot };
