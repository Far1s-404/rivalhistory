ALTER TABLE "pricing_history" ADD COLUMN "image_url" text;--> statement-breakpoint
ALTER TABLE "pricing_history" ADD COLUMN "thumb_key" text;--> statement-breakpoint
ALTER TABLE "pricing_plan" ADD COLUMN "image_url" text;--> statement-breakpoint
ALTER TABLE "pricing_plan" ADD COLUMN "thumb_key" text;--> statement-breakpoint
ALTER TABLE "product_change" ADD COLUMN "thumb_key" text;