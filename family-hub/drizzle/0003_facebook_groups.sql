CREATE TABLE "group_posts" (
	"event_id" text PRIMARY KEY NOT NULL,
	"group_name" text NOT NULL,
	"kid_ids" text[] DEFAULT '{}' NOT NULL,
	"author" text,
	"is_teacher" boolean DEFAULT false NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"url" text,
	"kind" text DEFAULT 'noise' NOT NULL,
	"summary" text,
	"quote" text,
	"item_ids" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "group_posts_occurred_idx" ON "group_posts" USING btree ("occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "items_fb_key_idx" ON "items" USING btree (("meta"->>'fbKey'));--> statement-breakpoint
-- same lock-down as every other table: the app role owns the table (bypasses RLS), API roles get nothing
ALTER TABLE "group_posts" ENABLE ROW LEVEL SECURITY;
