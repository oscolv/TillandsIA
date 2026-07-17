CREATE TABLE "plantings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" double precision,
	"municipality" text,
	"photo_url" text NOT NULL,
	"species" text DEFAULT 'Ahuehuete' NOT NULL,
	"ip_hash" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "plantings_lat_lng_idx" ON "plantings" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "plantings_created_at_idx" ON "plantings" USING btree ("created_at" DESC NULLS LAST);