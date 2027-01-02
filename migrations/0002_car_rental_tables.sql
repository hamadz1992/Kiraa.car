DROP TABLE entry_details;
--> statement-breakpoint
DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE platform_settings (
  id INTEGER PRIMARY KEY,
  subscription_fee INTEGER NOT NULL DEFAULT 1000,
  subscription_days INTEGER NOT NULL DEFAULT 30,
  payment_instructions TEXT NOT NULL DEFAULT '',
  first_booking_discount_percent INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_reference TEXT NOT NULL DEFAULT '',
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  included_km_per_day INTEGER NOT NULL DEFAULT 0,
  cancellation_policy TEXT NOT NULL DEFAULT '',
  insurance_note TEXT NOT NULL DEFAULT '',
  subscription_expires_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE cars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'economy',
  daily_price INTEGER NOT NULL,
  year INTEGER,
  transmission TEXT NOT NULL DEFAULT 'automatic',
  seats INTEGER NOT NULL DEFAULT 5,
  bags INTEGER NOT NULL DEFAULT 2,
  fuel TEXT NOT NULL DEFAULT 'petrol',
  ac INTEGER NOT NULL DEFAULT 1,
  insurance_included INTEGER NOT NULL DEFAULT 1,
  free_delivery INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  image_blob_key TEXT,
  image_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id INTEGER NOT NULL,
  company_id INTEGER NOT NULL,
  car_name TEXT NOT NULL,
  company_name TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  pickup_type TEXT NOT NULL DEFAULT 'city',
  pickup_location TEXT NOT NULL DEFAULT '',
  pickup_date TEXT NOT NULL,
  pickup_time TEXT NOT NULL DEFAULT '10:00',
  return_date TEXT NOT NULL,
  days INTEGER NOT NULL,
  daily_price INTEGER NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  discount_percent INTEGER NOT NULL DEFAULT 0,
  discount_amount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

