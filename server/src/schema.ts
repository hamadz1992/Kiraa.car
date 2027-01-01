import { blob, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const platformSettings = sqliteTable("platform_settings", {
  id: integer("id").primaryKey(),
  subscriptionFee: integer("subscription_fee").notNull().default(1000),
  // ISO 4217 code chosen by the admin; DZD until the admin changes it, so the
  // subscription price always shows a currency.
  subscriptionCurrency: text("subscription_currency").notNull().default("DZD"),
  // Platform brand identity, editable from admin settings.
  brandName: text("brand_name").notNull().default("كراء كار"),
  brandLatin: text("brand_latin").notNull().default("KRAA CAR"),
  // WhatsApp support number (international); empty hides the support button.
  supportWhatsapp: text("support_whatsapp").notNull().default(""),
  // Homepage counters stay hidden until they reach these convincing sizes.
  statsMinCompanies: integer("stats_min_companies").notNull().default(10),
  statsMinCars: integer("stats_min_cars").notNull().default(20),
  statsMinCities: integer("stats_min_cities").notNull().default(5),
  // JSON map of approximate exchange rates (units per 1 USD), admin-editable.
  exchangeRates: text("exchange_rates").notNull().default("{}"),
  subscriptionDays: integer("subscription_days").notNull().default(30),
  paymentInstructions: text("payment_instructions").notNull().default(""),
  firstBookingDiscountPercent: integer("first_booking_discount_percent").notNull().default(0),
  // Central plan limits (admin-editable from platform settings).
  freeCarLimit: integer("free_car_limit").notNull().default(3),
  freeImageMaxDimension: integer("free_image_max_dimension").notNull().default(1280),
  freeImageMaxBytes: integer("free_image_max_bytes").notNull().default(1048576),
  paidImageMaxDimension: integer("paid_image_max_dimension").notNull().default(2560),
  paidImageMaxBytes: integer("paid_image_max_bytes").notNull().default(5242880),
  videoMaxSeconds: integer("video_max_seconds").notNull().default(60),
  videoMaxBytes: integer("video_max_bytes").notNull().default(104857600),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const companies = sqliteTable("companies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  ownerName: text("owner_name").notNull().default(""),
  // Public business pickup location (never a customer address).
  pickupAddress: text("pickup_address").notNull().default(""),
  // Private business reference visible only to the agency and admin.
  businessRegistration: text("business_registration").notNull().default(""),
  verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
  // ISO 3166-1 alpha-2 country code; empty for records created before
  // global support, editable from the company profile (never invented).
  country: text("country").notNull().default(""),
  city: text("city").notNull().default(""),
  // ISO 4217 currency the company prices in; empty until the company sets it.
  currency: text("currency").notNull().default(""),
  phone: text("phone").notNull(),
  whatsapp: text("whatsapp").notNull().default(""),
  email: text("email").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected", "suspended"] })
    .notNull()
    .default("pending"),
  paymentReference: text("payment_reference").notNull().default(""),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  depositAmount: integer("deposit_amount").notNull().default(0),
  includedKmPerDay: integer("included_km_per_day").notNull().default(0),
  cancellationPolicy: text("cancellation_policy").notNull().default(""),
  insuranceNote: text("insurance_note").notNull().default(""),
  // True once the company explicitly saved its structured rental terms
  // (deposit — 0 means none, included km — 0 means unlimited, cancellation
  // policy, insurance note). Distinguishes "none/unlimited" from "not set".
  termsCompleted: integer("terms_completed", { mode: "boolean" }).notNull().default(false),
  subscriptionExpiresAt: integer("subscription_expires_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const cars = sqliteTable("cars", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  companyId: integer("company_id").notNull(),
  // City where this car is picked up; empty = the company's city.
  city: text("city").notNull().default(""),
  name: text("name").notNull(),
  category: text("category", {
    enum: ["economy", "compact", "suv", "luxury", "van", "pickup"],
  })
    .notNull()
    .default("economy"),
  dailyPrice: integer("daily_price").notNull(),
  year: integer("year"),
  transmission: text("transmission", { enum: ["automatic", "manual"] })
    .notNull()
    .default("automatic"),
  seats: integer("seats").notNull().default(5),
  bags: integer("bags").notNull().default(2),
  fuel: text("fuel", { enum: ["petrol", "diesel", "hybrid", "electric"] })
    .notNull()
    .default("petrol"),
  ac: integer("ac", { mode: "boolean" }).notNull().default(true),
  insuranceIncluded: integer("insurance_included", { mode: "boolean" }).notNull().default(true),
  freeDelivery: integer("free_delivery", { mode: "boolean" }).notNull().default(false),
  available: integer("available", { mode: "boolean" }).notNull().default(true),
  description: text("description").notNull().default(""),
  imageBlobKey: text("image_blob_key"),
  imageUrl: text("image_url").notNull().default(""),
  videoBlobKey: text("video_blob_key"),
  videoPosterBlobKey: text("video_poster_blob_key"),
  videoMimeType: text("video_mime_type").notNull().default(""),
  videoDurationSeconds: integer("video_duration_seconds").notNull().default(0),
  videoSizeBytes: integer("video_size_bytes").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const bookings = sqliteTable("bookings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  carId: integer("car_id").notNull(),
  companyId: integer("company_id").notNull(),
  customerId: integer("customer_id"),
  // Optional secret hash for guest status tracking; legacy bookings have no code.
  trackingHash: text("tracking_hash"),
  carName: text("car_name").notNull(),
  companyName: text("company_name").notNull().default(""),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  // Optional guest email given with the booking request (no account needed).
  customerEmail: text("customer_email").notNull().default(""),
  pickupType: text("pickup_type", {
    enum: ["airport", "city", "hotel", "delivery"],
  })
    .notNull()
    .default("city"),
  pickupLocation: text("pickup_location").notNull().default(""),
  pickupDate: text("pickup_date").notNull(),
  pickupTime: text("pickup_time").notNull().default("10:00"),
  returnDate: text("return_date").notNull(),
  // Optional different return place/time; empty = same as pickup.
  returnLocation: text("return_location").notNull().default(""),
  returnTime: text("return_time").notNull().default(""),
  days: integer("days").notNull(),
  dailyPrice: integer("daily_price").notNull(),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  discountPercent: integer("discount_percent").notNull().default(0),
  discountAmount: integer("discount_amount").notNull().default(0),
  total: integer("total").notNull(),
  // Currency snapshot from the company at booking time (ISO 4217, may be empty).
  currency: text("currency").notNull().default(""),
  depositAmount: integer("deposit_amount").notNull().default(0),
  status: text("status", { enum: ["pending", "confirmed", "cancelled", "completed"] })
    .notNull()
    .default("pending"),
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One rating per completed booking (booking_id unique): the customer rates
// the company 1-5 stars with an optional comment, verified by the booking
// reference + the phone used for that booking. Admin can hide abusive ones.
export const reviews = sqliteTable("reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookingId: integer("booking_id").notNull().unique(),
  companyId: integer("company_id").notNull(),
  carId: integer("car_id").notNull(),
  customerName: text("customer_name").notNull().default(""),
  stars: integer("stars").notNull(),
  comment: text("comment").notNull().default(""),
  hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull(),
  accountType: text("account_type", { enum: ["company", "customer"] }).notNull(),
  accountId: integer("account_id").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Company account recovery by registered phone. No SMS provider is
// configured, so delivery is admin-assisted over WhatsApp: the request waits
// here, the admin issues a one-time code (stored only as a salted hash,
// 15-minute expiry, limited attempts) and sends it to the company's phone.
// The code is never shown to the requester on screen.
export const passwordRecoveries = sqliteTable("password_recoveries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  companyId: integer("company_id").notNull(),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull().default(""),
  codeSalt: text("code_salt").notNull().default(""),
  attempts: integer("attempts").notNull().default(0),
  issuedAt: integer("issued_at", { mode: "timestamp_ms" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Chunked video uploads: chunks land here first, then finishVideoUpload
// assembles them into one blob. Rows are deleted on finish/cancel.
export const videoUploads = sqliteTable("video_uploads", {
  id: text("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  carId: integer("car_id").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  totalChunks: integer("total_chunks").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const videoChunks = sqliteTable("video_chunks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uploadId: text("upload_id").notNull(),
  chunkIndex: integer("chunk_index").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
});

export const authAttempts = sqliteTable("auth_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const reports = sqliteTable("reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  companyId: integer("company_id").notNull(),
  carId: integer("car_id"),
  bookingId: integer("booking_id"),
  reporterName: text("reporter_name").notNull(),
  reporterPhone: text("reporter_phone").notNull(),
  reason: text("reason", { enum: ["theft", "mismatch", "no_response", "price", "other"] }).notNull(),
  details: text("details").notNull(),
  status: text("status", { enum: ["open", "kept", "resolved", "rejected"] }).notNull().default("open"),
  blocking: integer("blocking", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

