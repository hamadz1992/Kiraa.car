ALTER TABLE platform_settings ADD COLUMN subscription_currency TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE companies ADD COLUMN country TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE companies ADD COLUMN currency TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN city TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN currency TEXT NOT NULL DEFAULT '';

