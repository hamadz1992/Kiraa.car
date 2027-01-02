ALTER TABLE platform_settings ADD COLUMN free_car_limit INTEGER NOT NULL DEFAULT 3;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN free_image_max_dimension INTEGER NOT NULL DEFAULT 1280;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN free_image_max_bytes INTEGER NOT NULL DEFAULT 1048576;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN paid_image_max_dimension INTEGER NOT NULL DEFAULT 2560;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN paid_image_max_bytes INTEGER NOT NULL DEFAULT 5242880;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN video_max_seconds INTEGER NOT NULL DEFAULT 60;
--> statement-breakpoint
ALTER TABLE platform_settings ADD COLUMN video_max_bytes INTEGER NOT NULL DEFAULT 104857600;
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN video_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN video_poster_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN video_mime_type TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN video_duration_seconds INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE cars ADD COLUMN video_size_bytes INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN customer_id INTEGER;
--> statement-breakpoint
CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL,
  account_type TEXT NOT NULL,
  account_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE video_uploads (
  id TEXT PRIMARY KEY,
  company_id INTEGER NOT NULL,
  car_id INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  total_chunks INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE video_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  upload_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL
);

