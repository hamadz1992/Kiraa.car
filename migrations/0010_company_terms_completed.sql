ALTER TABLE companies ADD COLUMN terms_completed integer NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE companies SET terms_completed = 1 WHERE trim(cancellation_policy) <> '' AND trim(insurance_note) <> '';

