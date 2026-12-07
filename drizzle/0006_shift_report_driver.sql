ALTER TABLE "shift_report" ADD COLUMN "created_by_user_id" text;--> statement-breakpoint
ALTER TABLE "shift_report" ADD CONSTRAINT "shift_report_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shift_report_created_by_user_id_idx" ON "shift_report" USING btree ("created_by_user_id");
