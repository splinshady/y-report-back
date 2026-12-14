ALTER TABLE "user" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "last_name" text;--> statement-breakpoint
CREATE TABLE "taxi_park_join_request" (
	"id" text PRIMARY KEY NOT NULL,
	"taxi_park_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "taxi_park_join_request" ADD CONSTRAINT "taxi_park_join_request_taxi_park_id_taxi_park_id_fk" FOREIGN KEY ("taxi_park_id") REFERENCES "public"."taxi_park"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxi_park_join_request" ADD CONSTRAINT "taxi_park_join_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "taxi_park_join_request_user_id_idx" ON "taxi_park_join_request" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "taxi_park_join_request_taxi_park_id_idx" ON "taxi_park_join_request" USING btree ("taxi_park_id");
