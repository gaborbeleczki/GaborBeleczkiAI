CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text,
	"action" text NOT NULL,
	"item_ids" text[] DEFAULT '{}' NOT NULL,
	"title" text NOT NULL,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tone" text DEFAULT 'ok' NOT NULL,
	"before" jsonb,
	"undoable" boolean DEFAULT true NOT NULL,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "activity_at_idx" ON "activity" USING btree ("at");--> statement-breakpoint
-- same lock-down as every other table: the app role owns the table (bypasses RLS), API roles get nothing
ALTER TABLE "activity" ENABLE ROW LEVEL SECURITY;
