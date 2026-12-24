// donationalerts.js — DonationAlerts OAuth + donation polling (desktop edition).
// Mirrors the web flow: authorize → exchange code → poll /api/v1/alerts/donations.
"use strict";

const DA_BASE = "https://www.donationalerts.com";

function authorizeUrl(clientId, redirectUri) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "oauth-user-show oauth-donation-index oauth-donation-subscribe",
  });
  return `${DA_BASE}/oauth/authorize?${params.toString()}`;
}

async function exchangeCode({ code, clientId, clientSecret, redirectUri }) {
  const res = await fetch(`${DA_BASE}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (!res.ok) throw new Error(`DonationAlerts token exchange failed: ${res.status}`);
  const tokens = await res.json();
  if (!tokens.access_token) throw new Error("DonationAlerts не вернул access_token");
  return tokens;
}

async function fetchUser(accessToken) {
  const res = await fetch(`${DA_BASE}/api/v1/user`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`DonationAlerts /user failed: ${res.status}`);
  const payload = await res.json();
  return payload.data || null;
}

async function fetchDonations(accessToken, page) {
  const res = await fetch(`${DA_BASE}/api/v1/alerts/donations?page=${page || 1}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`DonationAlerts donations failed: ${res.status}`);
  const payload = await res.json();
  return Array.isArray(payload.data) ? payload.data : [];
}

// Ingest the newest page of donations into the local engine (idempotent).
async function syncDonations(store, applyInfluence, page) {
  const settings = store.getSettings();
  if (!settings.daAccessToken) {
    return { ok: false, error: "DonationAlerts не подключён: сохрани access_token в настройках интеграций." };
  }
  let items;
  try {
    items = await fetchDonations(settings.daAccessToken, page || 1);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Ошибка DonationAlerts API" };
  }
  let ingested = 0;
  let skipped = 0;
  for (const item of [...items].reverse()) {
    const externalId = `da-${item.id}`;
    if (store.donationByExternalId(externalId)) {
      skipped += 1;
      continue;
    }
    const result = applyInfluence(store, {
      source: "donation_alerts",
      actorName: item.username || item.name || "Анонимный донатер",
      message: item.message || null,
      amount: Number(item.amount) || 0,
      currency: item.currency || settings.daCurrency || "RUB",
      externalId,
    });
    if (result.status < 300 && !(result.body && result.body.duplicate)) ingested += 1;
    else skipped += 1;
  }
  return { ok: true, seen: items.length, ingested, skipped };
}

module.exports = { authorizeUrl, exchangeCode, fetchUser, fetchDonations, syncDonations, DA_BASE };
