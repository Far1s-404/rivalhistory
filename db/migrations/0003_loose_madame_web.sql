ALTER TABLE "monitored_page" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "pricing_history" ADD COLUMN "availability" text;--> statement-breakpoint
ALTER TABLE "pricing_history" ADD COLUMN "thumb_bytes" integer;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "image_retention_days" integer DEFAULT 90;