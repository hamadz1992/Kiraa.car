ALTER TABLE platform_settings ADD COLUMN brand_name text NOT NULL DEFAULT 'كراء كار';
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN brand_latin text NOT NULL DEFAULT 'KRAA CAR';
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN support_whatsapp text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN stats_min_companies integer NOT NULL DEFAULT 10;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN stats_min_cars integer NOT NULL DEFAULT 20;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN stats_min_cities integer NOT NULL DEFAULT 5;
--> statement-breakpoint
UPDATE platform_settings SET subscription_currency = 'DZD' WHERE subscription_currency = '';
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN return_location text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN return_time text NOT NULL DEFAULT '';

