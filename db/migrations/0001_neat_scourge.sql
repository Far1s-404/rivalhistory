CREATE TABLE "product_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"competitor_id" uuid NOT NULL,
	"plan_id" uuid,
	"change_type" text NOT NULL,
	"summary" text NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"snapshot_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pricing_plan" ADD COLUMN "last_seen_snapshot_id" uuid;--> statement-breakpoint
ALTER TABLE "product_change" ADD CONSTRAINT "product_change_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_change" ADD CONSTRAINT "product_change_competitor_id_competitor_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_change" ADD CONSTRAINT "product_change_plan_id_pricing_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."pricing_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_change" ADD CONSTRAINT "product_change_snapshot_id_snapshot_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."snapshot"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "productchange_ws_idx" ON "product_change" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "productchange_comp_idx" ON "product_change" USING btree ("competitor_id","created_at");--> statement-breakpoint
ALTER TABLE "pricing_plan" ADD CONSTRAINT "pricing_plan_last_seen_snapshot_id_snapshot_id_fk" FOREIGN KEY ("last_seen_snapshot_id") REFERENCES "public"."snapshot"("id") ON DELETE set null ON UPDATE no action;