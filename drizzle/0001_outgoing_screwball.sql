CREATE TABLE "provider_apps" (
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
ALTER TABLE "app_settings" ADD COLUMN "setup_step" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "setup_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "setup_overlay_done" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "donation_webhook_token" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "tagline" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "jar_shape" text DEFAULT 'classic' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "scoby_tone" text DEFAULT 'cream' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "eye_style" text DEFAULT 'dot' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "accessory" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "pattern" text DEFAULT 'plain' NOT NULL;--> statement-breakpoint
ALTER TABLE "mushrooms" ADD COLUMN "fizz" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "provider_apps_provider_uq" ON "provider_apps" USING btree ("provider");