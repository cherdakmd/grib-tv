import { sql } from "drizzle-orm";
import { db } from "./index";

// ===========================================================================
// bootstrap.ts — self-healing schema.
// Fresh databases (first run of the desktop app, or a brand new cloud DB) get
// all tables/indexes created automatically. Existing databases are upgraded
// with idempotent ADD COLUMN IF NOT EXISTS statements.
// ===========================================================================

const DDL = `CREATE TABLE IF NOT EXISTS "app_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"twitch_channel" text DEFAULT 'grib_lab_tv' NOT NULL,
	"da_webhook_secret" text DEFAULT '' NOT NULL,
	"da_currency" text DEFAULT 'RUB' NOT NULL,
	"mutate_threshold" integer DEFAULT 1000 NOT NULL,
	"super_feed_threshold" integer DEFAULT 300 NOT NULL,
	"setup_step" integer DEFAULT 0 NOT NULL,
	"setup_completed_at" timestamp with time zone,
	"setup_overlay_done" boolean DEFAULT false NOT NULL,
	"donation_webhook_token" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "provider_apps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"client_id" text DEFAULT '' NOT NULL,
	"client_secret" text DEFAULT '' NOT NULL,
	"redirect_uri" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_checked_at" timestamp with time zone,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "donations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"external_id" text,
	"owner_id" uuid,
	"donor_name" text DEFAULT 'Аноним' NOT NULL,
	"amount" double precision DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'RUB' NOT NULL,
	"message" text,
	"source" text DEFAULT 'donation_alerts' NOT NULL,
	"status" text DEFAULT 'applied' NOT NULL,
	"raw" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "effects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon" text DEFAULT 'Sparkles' NOT NULL,
	"source" text DEFAULT 'free' NOT NULL,
	"min_amount" integer DEFAULT 0 NOT NULL,
	"cooldown_seconds" integer DEFAULT 3 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"deltas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"special" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "influence_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mushroom_id" uuid NOT NULL,
	"user_id" uuid,
	"effect_id" uuid,
	"source" text DEFAULT 'web' NOT NULL,
	"actor_name" text DEFAULT 'Зритель' NOT NULL,
	"effect_code" text DEFAULT 'chat' NOT NULL,
	"effect_label" text DEFAULT 'Сообщение в чат' NOT NULL,
	"message" text,
	"amount" double precision,
	"currency" text DEFAULT 'RUB' NOT NULL,
	"deltas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reaction" text,
	"greeting" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integration_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"access_token" text NOT NULL,
	"refresh_token" text,
	"scope" text,
	"expires_at" timestamp with time zone,
	"owner_id" uuid,
	"last_sync_at" timestamp with time zone,
	"last_sync_cursor" text,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mushrooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid,
	"name" text NOT NULL,
	"tea_type" text DEFAULT 'black' NOT NULL,
	"liquid_color" text DEFAULT '#b9742a' NOT NULL,
	"volume_ml" integer DEFAULT 1200 NOT NULL,
	"sugar_grams" integer DEFAULT 90 NOT NULL,
	"age_days" integer DEFAULT 12 NOT NULL,
	"health" integer DEFAULT 84 NOT NULL,
	"growth" double precision DEFAULT 38 NOT NULL,
	"happiness" integer DEFAULT 72 NOT NULL,
	"fermentation" integer DEFAULT 46 NOT NULL,
	"cleanliness" integer DEFAULT 80 NOT NULL,
	"energy" integer DEFAULT 80 NOT NULL,
	"sleeping" boolean DEFAULT false NOT NULL,
	"hatch_at" timestamp with time zone,
	"hatched_at" timestamp with time zone,
	"ailment" text DEFAULT '' NOT NULL,
	"stage" text DEFAULT 'young' NOT NULL,
	"mutation" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"jar_shape" text DEFAULT 'classic' NOT NULL,
	"scoby_tone" text DEFAULT 'cream' NOT NULL,
	"eye_style" text DEFAULT 'dot' NOT NULL,
	"accessory" text DEFAULT 'none' NOT NULL,
	"pattern" text DEFAULT 'plain' NOT NULL,
	"fizz" integer DEFAULT 5 NOT NULL,
	"notes" text,
	"last_tick_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'streamer' NOT NULL,
	"twitch_channel" text,
	"twitch_connected" boolean DEFAULT false NOT NULL,
	"da_connected" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "donations" ADD CONSTRAINT "donations_event_id_influence_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."influence_events"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "donations" ADD CONSTRAINT "donations_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "influence_events" ADD CONSTRAINT "influence_events_mushroom_id_mushrooms_id_fk" FOREIGN KEY ("mushroom_id") REFERENCES "public"."mushrooms"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "influence_events" ADD CONSTRAINT "influence_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "influence_events" ADD CONSTRAINT "influence_events_effect_id_effects_id_fk" FOREIGN KEY ("effect_id") REFERENCES "public"."effects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "integration_tokens" ADD CONSTRAINT "integration_tokens_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "mushrooms" ADD CONSTRAINT "mushrooms_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "donations_external_uq" ON "donations" USING btree ("external_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "effects_code_uq" ON "effects" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "integration_tokens_provider_uq" ON "integration_tokens" USING btree ("provider");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_uq" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_uq" ON "users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "provider_apps_provider_uq" ON "provider_apps" USING btree ("provider");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"effect_code" text NOT NULL,
	"twitch_reward_id" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"cost" integer DEFAULT 100 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"managed" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_rewards_effect_uq" ON "channel_rewards" USING btree ("effect_code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stream_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"metric" text DEFAULT 'commands' NOT NULL,
	"target" integer DEFAULT 100 NOT NULL,
	"reward_text" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);`;

const EXTRA_DDL = `CREATE TABLE IF NOT EXISTS "pet_memory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mushroom_id" uuid NOT NULL REFERENCES "mushrooms"("id") ON DELETE cascade,
	"actor_key" text NOT NULL,
	"actor_name" text NOT NULL,
	"kindness" integer DEFAULT 0 NOT NULL,
	"harm" integer DEFAULT 0 NOT NULL,
	"last_event_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pet_memory_actor_uq" ON "pet_memory" USING btree ("mushroom_id","actor_key");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "overlay_scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT 'Основная сцена' NOT NULL,
	"config" jsonb NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "overlay_scenes_single_active" ON "overlay_scenes" ("active") WHERE "active";--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "overlay_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT 'Мой оверлей' NOT NULL,
	"config" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);`;

const COLUMN_MIGRATIONS: string[] = [
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "setup_step" integer DEFAULT 0 NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "setup_completed_at" timestamp with time zone;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "setup_overlay_done" boolean DEFAULT false NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "donation_webhook_token" text DEFAULT '' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT true NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "tagline" text DEFAULT '' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "jar_shape" text DEFAULT 'classic' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "scoby_tone" text DEFAULT 'cream' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "eye_style" text DEFAULT 'dot' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "accessory" text DEFAULT 'none' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "pattern" text DEFAULT 'plain' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "fizz" integer DEFAULT 5 NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "art" text DEFAULT 'real' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "neon_accent" text DEFAULT 'cyan' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "neon_scan" boolean DEFAULT true NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "pixel_palette" text DEFAULT 'modern' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "growth_log" text DEFAULT '[]' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "toxicity" integer DEFAULT 0 NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "last_care_at" timestamp with time zone DEFAULT now() NOT NULL;`,
  `ALTER TABLE "effects" ADD COLUMN IF NOT EXISTS "global_cooldown_seconds" integer DEFAULT 0 NOT NULL;`,
  `ALTER TABLE "influence_events" ADD COLUMN IF NOT EXISTS "external_id" text;`,
  `ALTER TABLE "influence_events" ADD COLUMN IF NOT EXISTS "greeting" text;`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "influence_events_external_uq" ON "influence_events" USING btree ("external_id");`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "chat_rate_limit" integer DEFAULT 6 NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "sound" jsonb DEFAULT '{}'::jsonb NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "donation_goal_amount" integer DEFAULT 0 NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "donation_goal_title" text DEFAULT '' NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "donation_goal_started_at" timestamp with time zone DEFAULT now() NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "channel_rewards_enabled" boolean DEFAULT false NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "channel_rewards_last_sync_at" timestamp with time zone;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "cleanliness" integer DEFAULT 80 NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "energy" integer DEFAULT 80 NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "sleeping" boolean DEFAULT false NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "hatch_at" timestamp with time zone;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "hatched_at" timestamp with time zone;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "ailment" text DEFAULT '' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "hat" text DEFAULT 'hat-none' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "clothes" text DEFAULT 'clothes-none' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "jar_skin" text DEFAULT 'jar-none' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "replica" text DEFAULT 'replica-classic' NOT NULL;`,
  `ALTER TABLE "mushrooms" ADD COLUMN IF NOT EXISTS "died_at" timestamp with time zone;`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "plan" text DEFAULT 'free' NOT NULL;`,
  `ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "speech" jsonb DEFAULT '{}'::jsonb NOT NULL;`,
  // Старые грибы уже вылупились — иначе они бы разом превратились в споры.
  `UPDATE "mushrooms" SET "hatched_at" = "created_at" WHERE "hatched_at" IS NULL AND "hatch_at" IS NULL AND "stage" <> 'spore';`,
];

let bootstrapped: Promise<void> | null = null;

/**
 * Проблемы схемы, которые не убили запуск. Раньше любая неполадка в одном
 * операторе (например, старый PostgreSQL без нужного расширения) валила весь
 * bootstrap — и приложение отвечало 500 на все запросы к базе. Теперь проблемный
 * оператор попадает сюда и в журнал, остальные продолжают применяться.
 */
const issues: Array<{ statement: string; error: string }> = [];

export function schemaIssues(): Array<{ statement: string; error: string }> {
  return issues.slice();
}

function noteIssue(statement: string, error: unknown): void {
  const text = error instanceof Error ? error.message : String(error);
  // «уже существует» — не проблема, такие операторы идемпотентны.
  if (/already exists|duplicate/i.test(text)) return;
  issues.push({ statement: statement.replace(/\s+/g, " ").slice(0, 240), error: text.slice(0, 400) });
  console.error(`[schema] ${statement.slice(0, 120)} → ${text}`);
}

async function applyStatements(source: string, required: boolean): Promise<void> {
  for (const chunk of source.split("--> statement-breakpoint")) {
    const statement = chunk.trim();
    if (!statement) continue;
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      if (required) throw error;
      noteIssue(statement, error);
    }
  }
}

async function runBootstrap(): Promise<void> {
  // Таблицы из основного DDL — обязательны: без них приложению нечего показать.
  await applyStatements(DDL, true);
  // Новые таблицы/индексы — необязательны: если конкретный оператор не прошёл,
  // работаем дальше (лучше без одной функции, чем совсем без приложения).
  await applyStatements(EXTRA_DDL, false);
  for (const statement of COLUMN_MIGRATIONS) {
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      noteIssue(statement, error);
    }
  }
}

/** Ensures the schema exists and is up to date (memoized per process). */
export function ensureSchema(): Promise<void> {
  if (!bootstrapped) {
    bootstrapped = runBootstrap().catch((err) => {
      bootstrapped = null;
      throw err;
    });
  }
  return bootstrapped;
}
