DROP INDEX "schedule_request_day_car_date_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_request_day_car_date_shift_idx" ON "schedule_request_day" USING btree ("car_id","work_date","shift") WHERE "schedule_request_day"."reserved" = true;
