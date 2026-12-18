ALTER TABLE "user" ADD COLUMN "phone" text;
--> statement-breakpoint
CREATE TABLE "taxi_park_former_member" (
	"id" text PRIMARY KEY NOT NULL,
	"taxi_park_id" text NOT NULL,
	"user_id" text NOT NULL,
	"excluded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "taxi_park_former_member" ADD CONSTRAINT "taxi_park_former_member_taxi_park_id_taxi_park_id_fk" FOREIGN KEY ("taxi_park_id") REFERENCES "public"."taxi_park"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxi_park_former_member" ADD CONSTRAINT "taxi_park_former_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "taxi_park_former_member_park_user_idx" ON "taxi_park_former_member" USING btree ("taxi_park_id","user_id");
