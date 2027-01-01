-- Non-destructive migration: legacy duplicates/overlaps remain visible for
-- administrative reconciliation. All new conflicting writes are refused.
CREATE INDEX IF NOT EXISTS bookings_car_status_dates_idx ON bookings(car_id,status,pickup_date,return_date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bookings_company_idx ON bookings(company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cars_company_idx ON cars(company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions(token_hash);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS reviews_company_idx ON reviews(company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS recovery_company_idx ON password_recoveries(company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS chunks_upload_idx ON video_chunks(upload_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS companies_email_normalized_idx ON companies(lower(trim(email)));
--> statement-breakpoint
-- Use the same fallback for old empty return_time as the application.
CREATE TRIGGER kiraa_booking_overlap_insert BEFORE INSERT ON bookings
WHEN NEW.status IN ('pending','confirmed')
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_BOOKING_OVERLAP') WHERE EXISTS (
    SELECT 1 FROM bookings b WHERE b.car_id=NEW.car_id AND b.status='confirmed'
    AND b.pickup_date || 'T' || CASE WHEN b.pickup_time GLOB '[0-2][0-9]:[0-5][0-9]' AND b.pickup_time < '24:00' THEN b.pickup_time ELSE '00:00' END
      < NEW.return_date || 'T' || COALESCE(NULLIF(NEW.return_time,''),NEW.pickup_time)
    AND NEW.pickup_date || 'T' || NEW.pickup_time
      < b.return_date || 'T' || CASE WHEN COALESCE(NULLIF(b.return_time,''),b.pickup_time) GLOB '[0-2][0-9]:[0-5][0-9]' AND COALESCE(NULLIF(b.return_time,''),b.pickup_time) < '24:00' THEN COALESCE(NULLIF(b.return_time,''),b.pickup_time) ELSE '23:59' END
  );
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_booking_overlap_update BEFORE UPDATE OF status,car_id,pickup_date,pickup_time,return_date,return_time ON bookings
WHEN NEW.status = 'confirmed'
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_BOOKING_OVERLAP') WHERE EXISTS (
    SELECT 1 FROM bookings b WHERE b.id<>NEW.id AND b.car_id=NEW.car_id AND b.status='confirmed'
    AND b.pickup_date || 'T' || CASE WHEN b.pickup_time GLOB '[0-2][0-9]:[0-5][0-9]' AND b.pickup_time < '24:00' THEN b.pickup_time ELSE '00:00' END
      < NEW.return_date || 'T' || COALESCE(NULLIF(NEW.return_time,''),NEW.pickup_time)
    AND NEW.pickup_date || 'T' || NEW.pickup_time
      < b.return_date || 'T' || CASE WHEN COALESCE(NULLIF(b.return_time,''),b.pickup_time) GLOB '[0-2][0-9]:[0-5][0-9]' AND COALESCE(NULLIF(b.return_time,''),b.pickup_time) < '24:00' THEN COALESCE(NULLIF(b.return_time,''),b.pickup_time) ELSE '23:59' END
  );
  SELECT RAISE(ABORT, 'KIRAA_CAR_UNAVAILABLE') WHERE NOT EXISTS (
    SELECT 1 FROM cars c JOIN companies co ON co.id=c.company_id
    WHERE c.id=NEW.car_id AND c.company_id=NEW.company_id AND c.available=1 AND co.status='approved'
  );
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_booking_car_insert BEFORE INSERT ON bookings
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_CAR_UNAVAILABLE') WHERE NOT EXISTS (
    SELECT 1 FROM cars c JOIN companies co ON co.id=c.company_id
    WHERE c.id=NEW.car_id AND c.company_id=NEW.company_id AND c.available=1 AND co.status='approved'
  );
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_car_company_insert BEFORE INSERT ON cars
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_COMPANY_NOT_FOUND') WHERE NOT EXISTS (SELECT 1 FROM companies WHERE id=NEW.company_id);
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_car_active_delete BEFORE DELETE ON cars
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_ACTIVE_BOOKING') WHERE EXISTS (
    SELECT 1 FROM bookings WHERE car_id=OLD.id AND status IN ('pending','confirmed')
  );
END;
--> statement-breakpoint
-- Distinct international numbers may have the same last digits. Normalize
-- formatting without conflating different country calling codes.
CREATE TRIGGER kiraa_company_identity_insert BEFORE INSERT ON companies
WHEN NEW.status <> 'rejected'
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_DUPLICATE_COMPANY') WHERE EXISTS (
    SELECT 1 FROM companies c WHERE c.status<>'rejected' AND (
       (trim(NEW.email)<>'' AND lower(trim(c.email))=lower(trim(NEW.email)))
       OR replace(replace(replace(replace(replace(c.phone,' ',''),'-',''),'(',''),')',''),'+','')
         = replace(replace(replace(replace(replace(NEW.phone,' ',''),'-',''),'(',''),')',''),'+','')
    )
  );
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_company_identity_update BEFORE UPDATE OF email,phone,status ON companies
WHEN NEW.status<>'rejected' AND (NEW.email<>OLD.email OR NEW.phone<>OLD.phone OR OLD.status='rejected')
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_DUPLICATE_COMPANY') WHERE EXISTS (
    SELECT 1 FROM companies c WHERE c.id<>NEW.id AND c.status<>'rejected' AND (
       (trim(NEW.email)<>'' AND lower(trim(c.email))=lower(trim(NEW.email)))
       OR replace(replace(replace(replace(replace(c.phone,' ',''),'-',''),'(',''),')',''),'+','')
         = replace(replace(replace(replace(replace(NEW.phone,' ',''),'-',''),'(',''),')',''),'+','')
    )
  );
END;
--> statement-breakpoint
CREATE TRIGGER kiraa_auth_attempt_limit BEFORE INSERT ON auth_attempts
BEGIN
  SELECT RAISE(ABORT, 'KIRAA_AUTH_LIMIT') WHERE (
    SELECT count(*) FROM auth_attempts WHERE key=NEW.key AND created_at>NEW.created_at-900000
  ) >= 8;
END;

--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN tracking_hash TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS bookings_tracking_hash_idx ON bookings(tracking_hash) WHERE tracking_hash IS NOT NULL;

--> statement-breakpoint
ALTER TABLE companies ADD COLUMN pickup_address TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE companies ADD COLUMN business_registration TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE companies ADD COLUMN verified_at INTEGER;
--> statement-breakpoint
-- A profile identity/location change requires a new manual verification.
CREATE TRIGGER kiraa_company_verification_reset AFTER UPDATE OF name,owner_name,country,city,pickup_address,business_registration ON companies
WHEN NEW.name<>OLD.name OR NEW.owner_name<>OLD.owner_name OR NEW.country<>OLD.country
 OR NEW.city<>OLD.city OR NEW.pickup_address<>OLD.pickup_address OR NEW.business_registration<>OLD.business_registration
BEGIN
  UPDATE companies SET verified_at=NULL WHERE id=NEW.id;
END;
