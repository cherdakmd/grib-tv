import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Users — streamers / viewers that can sign in and manage the simulation.
// ---------------------------------------------------------------------------
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    displayName: text("display_name").notNull().default(""),
    role: text("role").notNull().default("streamer"), // streamer | viewer
    // Тариф аккаунта. Платные функции включаются только при наличии подписки
    // (см. lib/plans.ts) — сама механика игры от тарифа не зависит.
    plan: text("plan").notNull().default("free"), // free | pro
    twitchChannel: text("twitch_channel"),
    twitchConnected: boolean("twitch_connected").notNull().default(false),
    daConnected: boolean("da_connected").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_username_uq").on(t.username)],
);

// ---------------------------------------------------------------------------
// Mushrooms — a kombucha SCOBY culture living in a jar. This is the core item
// that users create / edit / delete and that the whole stream influences.
// ---------------------------------------------------------------------------
export const mushrooms = pgTable("mushrooms", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  teaType: text("tea_type").notNull().default("black"), // black | green | hibiscus | oolong | herbal
  liquidColor: text("liquid_color").notNull().default("#b9742a"),
  volumeMl: integer("volume_ml").notNull().default(1200),
  sugarGrams: integer("sugar_grams").notNull().default(90),
  ageDays: integer("age_days").notNull().default(12),
  // Core vitals, all clamped to 0..100 by the game engine. Growth is a smooth
  // percentage (fractional passive tick + integer action bursts).
  health: integer("health").notNull().default(84),
  growth: doublePrecision("growth").notNull().default(38),
  happiness: integer("happiness").notNull().default(72),
  fermentation: integer("fermentation").notNull().default(46),
  // Neglect makes the culture sour: 0 — свежий и довольный, 100 — токсичная
  // закваска, которая ругается на зрителей. Растёт без ухода, снимается
  // кнопками «Промыть» / «Помириться» в пульте и лечебными донатами.
  toxicity: integer("toxicity").notNull().default(0),
  // Cleanliness & energy — the "tamagotchi" vitals. Dirt accumulates while
  // nobody washes the jar, energy drains while the pet is awake and refills
  // during sleep.
  cleanliness: integer("cleanliness").notNull().default(80),
  energy: integer("energy").notNull().default(80),
  sleeping: boolean("sleeping").notNull().default(false),
  // A newborn SCOBY starts as a spore and hatches once it is warm enough:
  // cheering, feeding and washing speed the timer up. NULL — already hatched.
  hatchAt: timestamp("hatch_at", { withTimezone: true }),
  hatchedAt: timestamp("hatched_at", { withTimezone: true }),
  // Текущие болезни («mold», «sour,dry», пусто — здоров). Нужен только чтобы
  // написать в журнал момент, когда питомец заболел или вылечился.
  ailment: text("ailment").notNull().default(""),
  // Evolution / appearance state.
  stage: text("stage").notNull().default("young"), // spore | hatchling | baby | young | mature | elder | mythic
  mutation: integer("mutation").notNull().default(0), // increments on mythic donations, shifts palette
  isActive: boolean("is_active").notNull().default(false), // the one rendered on the live simulator
  isPublic: boolean("is_public").notNull().default(true),
  // Гриб засох насмерть: рост, забота и награды его не будят, пока его не отпоят.
  diedAt: timestamp("died_at", { withTimezone: true }),
  // Look & feel — rendered by <MushroomTank /> and edited in the studio.
  tagline: text("tagline").notNull().default(""), // short motto printed on the jar label
  jarShape: text("jar_shape").notNull().default("classic"), // classic | tall | round | flask | pot
  scobyTone: text("scoby_tone").notNull().default("cream"), // cream | peach | rose | mint | lilac | honey
  eyeStyle: text("eye_style").notNull().default("dot"), // dot | sparkle | heart | sleepy | star
  accessory: text("accessory").notNull().default("none"), // none | glasses | bow | hat | flower | cap
  pattern: text("pattern").notNull().default("plain"), // plain | spots | stripes | rings | stars
  // Коллекция (1.16.0): шляпка на крышке, наряд, стекло и любимая реплика.
  hat: text("hat").notNull().default("hat-none"),
  clothes: text("clothes").notNull().default("clothes-none"),
  jarSkin: text("jar_skin").notNull().default("jar-none"),
  replica: text("replica").notNull().default("replica-classic"),
  fizz: integer("fizz").notNull().default(5), // 1..10 — bubble intensity
  art: text("art").notNull().default("real"), // real | toon | pixel | neon | watercolor — стиль отрисовки сцены
  neonAccent: text("neon_accent").notNull().default("cyan"), // cyan | magenta | lime | gold | blood
  neonScan: boolean("neon_scan").notNull().default(true), // сканлайн внутри неоновой банки
  pixelPalette: text("pixel_palette").notNull().default("modern"), // modern | gameboy | nes | c64
  // История роста: JSON [{t: ms, g: %}] — по точке раз в 15 минут, до 240 точек.
  growthLog: text("growth_log").notNull().default("[]"),
  notes: text("notes"),
  lastTickAt: timestamp("last_tick_at", { withTimezone: true }).notNull().defaultNow(),
  // Last time a viewer actually cared for the mushroom (any free care command
  // or donation). Powers the "заброшенный гриб" toxicity ramp and the UI badge.
  lastCareAt: timestamp("last_care_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Effects — the catalog of ways viewers / donaters influence the mushroom.
// Free Twitch-chat actions and paid DonationAlerts actions live here and are
// fully CRUD-manageable from the /effects admin studio.
// ---------------------------------------------------------------------------
export const effects = pgTable(
  "effects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(), // engine key, e.g. feed_tea / mythic_mutate
    label: text("label").notNull(),
    description: text("description").notNull().default(""),
    icon: text("icon").notNull().default("Sparkles"), // lucide icon key
    source: text("source").notNull().default("free"), // free (twitch/web) | donation (DonationAlerts)
    minAmount: integer("min_amount").notNull().default(0), // donation threshold in RUB
    cooldownSeconds: integer("cooldown_seconds").notNull().default(3),
    // Extra cooldown shared by ALL viewers (0 — без общего лимита).
    globalCooldownSeconds: integer("global_cooldown_seconds").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    // Stat deltas applied to a mushroom: { health, happiness, fermentation,
    // growth, sugarGrams, volumeMl }.
    deltas: jsonb("deltas").$type<Record<string, number>>().notNull().default({}),
    special: text("special"), // null | mutate | rename | reset | rainbow
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("effects_code_uq").on(t.code)],
);

// ---------------------------------------------------------------------------
// InfluenceEvents — every chat command, button poke and donation that touched
// the mushroom. Powers the live chat/feed and the history journal.
// ---------------------------------------------------------------------------
export const influenceEvents = pgTable(
  "influence_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mushroomId: uuid("mushroom_id")
      .notNull()
      .references(() => mushrooms.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    effectId: uuid("effect_id").references(() => effects.id, { onDelete: "set null" }),
    source: text("source").notNull().default("web"), // twitch_chat | donation_alerts | web | system | twitch_pubsub
    actorName: text("actor_name").notNull().default("Зритель"),
    effectCode: text("effect_code").notNull().default("chat"),
    effectLabel: text("effect_label").notNull().default("Сообщение в чат"),
    message: text("message"),
    amount: doublePrecision("amount"),
    currency: text("currency").notNull().default("RUB"),
    deltas: jsonb("deltas").$type<Record<string, number>>().notNull().default({}),
    reaction: text("reaction"), // mushroom's in-character reaction line
    greeting: text("greeting"), // personal greeting to the viewer («С возвращением, Аня!»)
    // Dedupe key for non-money sources (channel points redemptions, EventSub).
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("influence_events_external_uq").on(t.externalId)],
);

// ---------------------------------------------------------------------------
// Donations — normalized DonationAlerts alerts, idempotent on externalId.
// ---------------------------------------------------------------------------
export const donations = pgTable(
  "donations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").references(() => influenceEvents.id, { onDelete: "set null" }),
    externalId: text("external_id"), // DonationAlerts donation id (dedupe)
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    donorName: text("donor_name").notNull().default("Аноним"),
    amount: doublePrecision("amount").notNull().default(0),
    currency: text("currency").notNull().default("RUB"),
    message: text("message"),
    source: text("source").notNull().default("donation_alerts"), // donation_alerts | web_simulator | twitch_bits
    status: text("status").notNull().default("applied"), // received | applied | duplicate | ignored
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("donations_external_uq").on(t.externalId)],
);

// ---------------------------------------------------------------------------
// Pet memory — долгая память питомца о конкретных зрителях.
//   kindness — сколько раз зритель заботился (чай, мытьё, лечение…)
//   harm     — сколько раз делал больно (toxin, тряска)
// Питомец вспоминает это в репликах и по-разному реагирует.
// ---------------------------------------------------------------------------
export const petMemory = pgTable(
  "pet_memory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mushroomId: uuid("mushroom_id")
      .notNull()
      .references(() => mushrooms.id, { onDelete: "cascade" }),
    actorKey: text("actor_key").notNull(),
    actorName: text("actor_name").notNull(),
    kindness: integer("kindness").notNull().default(0),
    harm: integer("harm").notNull().default(0),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("pet_memory_actor_uq").on(t.mushroomId, t.actorKey)],
);

// ---------------------------------------------------------------------------
// Overlay presets — сохранённые конфигурации OBS-виджета (студия оверлея).
// ---------------------------------------------------------------------------
/**
 * Сцены оверлея: то, что видит OBS. Ссылка стабильная — `/overlay` берёт
 * активную сцену из базы, поэтому правки в редакторе не меняют адрес источника.
 */
export const overlayScenes = pgTable("overlay_scenes", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().default("Основная сцена"),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  active: boolean("active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const overlayPresets = pgTable("overlay_presets", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().default("Мой оверлей"),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// AppSettings — singleton row with stream integration configuration.
// ---------------------------------------------------------------------------
export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey().default(1),
  twitchChannel: text("twitch_channel").notNull().default("grib_lab_tv"),
  daWebhookSecret: text("da_webhook_secret").notNull().default(""),
  daCurrency: text("da_currency").notNull().default("RUB"),
  mutateThreshold: integer("mutate_threshold").notNull().default(1000),
  superFeedThreshold: integer("super_feed_threshold").notNull().default(300),
  // Setup wizard state + the token used by the universal donation webhook.
  setupStep: integer("setup_step").notNull().default(0),
  setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
  setupOverlayDone: boolean("setup_overlay_done").notNull().default(false),
  donationWebhookToken: text("donation_webhook_token").notNull().default(""),
  // Chat anti-spam: how many commands one viewer may send per minute (0 — выкл).
  chatRateLimit: integer("chat_rate_limit").notNull().default(6),
  // Donation goal / top donors period.
  donationGoalAmount: integer("donation_goal_amount").notNull().default(0),
  donationGoalTitle: text("donation_goal_title").notNull().default(""),
  donationGoalStartedAt: timestamp("donation_goal_started_at", { withTimezone: true }).notNull().defaultNow(),
  // Channel Points rewards provisioning.
  // Звук: набор (тембр), громкость и включённые группы событий одним JSON.
  sound: jsonb("sound").$type<Record<string, unknown>>().notNull().default({}),
  channelRewardsEnabled: boolean("channel_rewards_enabled").notNull().default(false),
  /** Синтез речи: голос, темп, высота и громкость (см. lib/speech.ts). */
  speech: jsonb("speech").$type<Record<string, unknown>>().notNull().default({}),
  channelRewardsLastSyncAt: timestamp("channel_rewards_last_sync_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// ProviderApps — OAuth application credentials (Client ID / Secret) entered
// right in the UI. No more editing .env: a streamer creates an app in the
// Twitch / DonationAlerts console, pastes two strings here and hits Connect.
// Environment variables still work as a fallback for server deployments.
// ---------------------------------------------------------------------------
export const providerApps = pgTable(
  "provider_apps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(), // twitch | donationalerts
    clientId: text("client_id").notNull().default(""),
    clientSecret: text("client_secret").notNull().default(""),
    redirectUri: text("redirect_uri").notNull().default(""),
    enabled: boolean("enabled").notNull().default(true),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("provider_apps_provider_uq").on(t.provider)],
);


// ---------------------------------------------------------------------------
// IntegrationTokens — OAuth access tokens for third-party providers
// (DonationAlerts). One row per provider; refreshed on reconnect.
// ---------------------------------------------------------------------------
export const integrationTokens = pgTable(
  "integration_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    scope: text("scope"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastSyncCursor: text("last_sync_cursor"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("integration_tokens_provider_uq").on(t.provider)],
);

// ---------------------------------------------------------------------------
// ChannelRewards — custom Channel Points rewards created via Helix. One row per
// engine effect; `twitchRewardId` links it back to Twitch so redemptions can be
// polled, applied to the mushroom and marked as FULFILLED.
// ---------------------------------------------------------------------------
export const channelRewards = pgTable(
  "channel_rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    effectCode: text("effect_code").notNull(),
    twitchRewardId: text("twitch_reward_id").notNull().default(""),
    title: text("title").notNull(),
    cost: integer("cost").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    managed: boolean("managed").notNull().default(true), // создана приложением
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("channel_rewards_effect_uq").on(t.effectCode)],
);

// ---------------------------------------------------------------------------
// StreamGoals — эфирные цели: «500 ₽ донатов», «100 команд», «5 мутаций».
// Прогресс не хранится счётчиком, а считается по журналу событий/донатов,
// поэтому его нельзя «потерять» при перезапуске и он всегда честный.
// ---------------------------------------------------------------------------
export const streamGoals = pgTable("stream_goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  metric: text("metric").notNull().default("commands"), // donations_sum | donations_count | commands | effects | mutations | actors
  target: integer("target").notNull().default(100),
  rewardText: text("reward_text").notNull().default(""),
  status: text("status").notNull().default("active"), // active | done | archived
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserRow = typeof users.$inferSelect;
export type MushroomRow = typeof mushrooms.$inferSelect;
export type EffectRow = typeof effects.$inferSelect;
export type InfluenceEventRow = typeof influenceEvents.$inferSelect;
export type DonationRow = typeof donations.$inferSelect;
export type AppSettingsRow = typeof appSettings.$inferSelect;
export type ProviderAppRow = typeof providerApps.$inferSelect;
export type ChannelRewardRow = typeof channelRewards.$inferSelect;
export type StreamGoalRow = typeof streamGoals.$inferSelect;
