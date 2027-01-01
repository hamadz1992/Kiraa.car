import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq, ne, and, isNull, lt, sql } from "drizzle-orm";
import * as schema from "./schema";
import { bookingBounds, clockTime, dateOnly, intersects, rentalRange, type RentalPeriod } from "./booking-time";

// ---------- shared schemas ----------
const categoryEnum = z.enum(["economy", "compact", "suv", "luxury", "van", "pickup"]);
const transmissionEnum = z.enum(["automatic", "manual"]);
const fuelEnum = z.enum(["petrol", "diesel", "hybrid", "electric"]);
const pickupEnum = z.enum(["airport", "city", "hotel", "delivery"]);
const bookingStatusEnum = z.enum(["pending", "confirmed", "cancelled", "completed"]);
const companyStatusEnum = z.enum(["pending", "approved", "rejected", "suspended"]);
const planEnum = z.enum(["free", "paid"]);
// Only company owners log in; visitors browse and book as guests.
const accountTypeEnum = z.enum(["company"]);
// Global fields: ISO country / currency codes, empty when not set yet.
const countryCode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^([A-Z]{2})?$/, "اختر البلد"));
const currencyCode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^([A-Z]{3})?$/, "اختر العملة"));
// International phone: optional leading +, digits, spaces and dashes.
const phoneField = z
  .string()
  .trim()
  .min(6, "اكتب رقم هاتف صحيحاً")
  .max(30)
  .regex(/^\+?[0-9][0-9\s()-]*$/, "اكتب رقم هاتف صحيحاً مع رمز البلد");

// Central plan defaults. The live values live in platform_settings and are
// editable by the admin; these only seed a fresh install.
const PLAN_DEFAULTS = {
  subscriptionFee: 1000,
  subscriptionDays: 30,
  freeCarLimit: 3,
  freeImageMaxDimension: 1280,
  freeImageMaxBytes: 1024 * 1024,
  paidImageMaxDimension: 2560,
  paidImageMaxBytes: 5 * 1024 * 1024,
  videoMaxSeconds: 60,
  videoMaxBytes: 100 * 1024 * 1024,
};
const VIDEO_CHUNK_BYTES = 2 * 1024 * 1024;
const SESSION_DAYS = 90;

// Approximate starting rates (units per 1 USD). The admin edits them in
// platform settings; they are never presented as live market rates.
const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
  USD: 1, EUR: 0.92, GBP: 0.79, DZD: 134, MAD: 10, TND: 3.1, SAR: 3.75,
  AED: 3.67, EGP: 48, TRY: 34, KWD: 0.31, QAR: 3.64, CAD: 1.36, CHF: 0.88,
  CNY: 7.2, JPY: 155, INR: 84, PKR: 278, NGN: 1550, ZAR: 18, BRL: 5.1,
};

function parseExchangeRates(raw: string): Record<string, number> {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rates: Record<string, number> = { ...DEFAULT_EXCHANGE_RATES };
    for (const [code, value] of Object.entries(parsed)) {
      if (/^[A-Z]{3}$/.test(code) && typeof value === "number" && value > 0) {
        rates[code] = value;
      }
    }
    rates.USD = 1;
    return rates;
  } catch {
    return { ...DEFAULT_EXCHANGE_RATES };
  }
}

const settingsSchema = z.object({
  exchangeRates: z.record(z.string(), z.number()),
  brandName: z.string(),
  brandLatin: z.string(),
  supportWhatsapp: z.string(),
  statsMinCompanies: z.number(),
  statsMinCars: z.number(),
  statsMinCities: z.number(),
  subscriptionFee: z.number(),
  subscriptionCurrency: z.string(),
  subscriptionDays: z.number(),
  paymentInstructions: z.string(),
  firstBookingDiscountPercent: z.number(),
  freeCarLimit: z.number(),
  freeImageMaxDimension: z.number(),
  freeImageMaxBytes: z.number(),
  paidImageMaxDimension: z.number(),
  paidImageMaxBytes: z.number(),
  videoMaxSeconds: z.number(),
  videoMaxBytes: z.number(),
});

const publicCompanySchema = z.object({
  id: z.number(),
  name: z.string(),
  country: z.string(),
  city: z.string(),
  currency: z.string(),
  phone: z.string(),
  whatsapp: z.string(),
  deliveryFee: z.number(),
  depositAmount: z.number(),
  includedKmPerDay: z.number(),
  cancellationPolicy: z.string(),
  insuranceNote: z.string(),
  // Structured terms explicitly saved (deposit 0 = none, km 0 = unlimited).
  termsCompleted: z.boolean(),
  completedBookings: z.number(),
  // Average of visible customer ratings (0 when none yet) and their count.
  ratingAverage: z.number(),
  ratingCount: z.number(),
  carCount: z.number(),
  plan: planEnum,
  verified: z.boolean(),
  pickupAddress: z.string(),
});

const adminCompanySchema = publicCompanySchema.extend({
  ownerName: z.string(),
  businessRegistration: z.string(),
  verifiedAt: z.string().nullable(),
  email: z.string(),
  status: companyStatusEnum,
  paymentReference: z.string(),
  subscriptionExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  publishedCarCount: z.number(),
});

const carSchema = z.object({
  id: z.number(),
  companyId: z.number(),
  companyName: z.string(),
  companyCountry: z.string(),
  companyCity: z.string(),
  companyCurrency: z.string(),
  city: z.string(),
  companyPlan: planEnum,
  name: z.string(),
  category: categoryEnum,
  dailyPrice: z.number(),
  year: z.number().nullable(),
  transmission: transmissionEnum,
  seats: z.number(),
  bags: z.number(),
  fuel: fuelEnum,
  ac: z.boolean(),
  insuranceIncluded: z.boolean(),
  freeDelivery: z.boolean(),
  available: z.boolean(),
  description: z.string(),
  image: z.string().nullable(),
  video: z.string().nullable(),
  videoPoster: z.string().nullable(),
  hasVideo: z.boolean(),
  videoHidden: z.boolean(),
  videoDurationSeconds: z.number(),
  // Completed bookings for this specific car (trust signal under the card).
  completedBookings: z.number(),
  // Average of this car's visible customer ratings (0 when none) + count.
  // The same rating also counts toward the company's average.
  ratingAverage: z.number(),
  ratingCount: z.number(),
});

const reviewSchema = z.object({
  id: z.number(),
  companyId: z.number(),
  carId: z.number(),
  carName: z.string(),
  // Masked for the public list (first name + initial), never the full name.
  customerName: z.string(),
  stars: z.number(),
  comment: z.string(),
  createdAt: z.string(),
});

const adminRecoverySchema = z.object({
  id: z.number(),
  companyId: z.number(),
  companyName: z.string(),
  phone: z.string(),
  whatsapp: z.string(),
  issued: z.boolean(),
  attempts: z.number(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});

const adminReviewSchema = reviewSchema.extend({
  bookingId: z.number(),
  companyName: z.string(),
  hidden: z.boolean(),
});

const bookingSchema = z.object({
  id: z.number(),
  carId: z.number(),
  companyId: z.number(),
  customerId: z.number().nullable(),
  carName: z.string(),
  companyName: z.string(),
  customerName: z.string(),
  phone: z.string(),
  customerEmail: z.string(),
  pickupType: pickupEnum,
  pickupLocation: z.string(),
  pickupDate: z.string(),
  pickupTime: z.string(),
  returnDate: z.string(),
  returnLocation: z.string(),
  returnTime: z.string(),
  days: z.number(),
  dailyPrice: z.number(),
  subtotal: z.number(),
  deliveryFee: z.number(),
  discountPercent: z.number(),
  discountAmount: z.number(),
  total: z.number(),
  currency: z.string(),
  depositAmount: z.number(),
  status: bookingStatusEnum,
  notes: z.string(),
  createdAt: z.string(),
});

const sessionSchema = z.object({
  token: z.string(),
  accountType: accountTypeEnum,
  name: z.string(),
  phone: z.string(),
});

const credentialsSchema = z.object({
  companyPhone: z.string().trim().max(120).default(""),
  companyPassword: z.string().max(100).default(""),
  sessionToken: z.string().max(200).default(""),
});

const imageInputSchema = z
  .object({ dataBase64: z.string().max(16000000), mimeType: z.string().max(60) })
  .nullable()
  .default(null);

const carInputSchema = z.object({
  city: z.string().trim().max(60).default(""),
  name: z.string().trim().min(2, "اكتب اسم السيارة").max(80),
  category: categoryEnum.default("economy"),
  dailyPrice: z.number().int().min(1, "اكتب سعر اليوم").max(10000000),
  year: z.number().int().min(1990).max(2100).nullable().default(null),
  transmission: transmissionEnum.default("automatic"),
  seats: z.number().int().min(2).max(20).default(5),
  bags: z.number().int().min(0).max(10).default(2),
  fuel: fuelEnum.default("petrol"),
  ac: z.boolean().default(true),
  insuranceIncluded: z.boolean().default(true),
  freeDelivery: z.boolean().default(false),
  available: z.boolean().default(true),
  description: z.string().trim().max(600).default(""),
  imageUrl: z.string().trim().max(1000).default(""),
  image: imageInputSchema,
  removeImage: z.boolean().default(false),
});

/**
 * Structured rental terms every company must state when it saves its
 * profile or adds/edits a car, so cards show real values instead of
 * «اسأل الشركة». Deposit 0 means no deposit; included km 0 means unlimited.
 */
const companyTermsSchema = z.object({
  depositAmount: z.number().int().min(0, "اكتب مبلغ الوديعة (0 إذا لا توجد وديعة)").max(10000000),
  includedKmPerDay: z.number().int().min(0, "اكتب الكيلومترات المشمولة يومياً (0 إذا غير محدودة)").max(100000),
  cancellationPolicy: z.string().trim().min(3, "اكتب سياسة الإلغاء").max(600),
  insuranceNote: z.string().trim().min(3, "اكتب ملاحظة التأمين").max(600),
});

// ---------- helpers ----------
type CompanyRow = typeof schema.companies.$inferSelect;
type CarRow = typeof schema.cars.$inferSelect;
type BookingRow = typeof schema.bookings.$inferSelect;
type ReviewRow = typeof schema.reviews.$inferSelect;
type SettingsRow = typeof schema.platformSettings.$inferSelect;
type Plan = "free" | "paid";

function isAdmin(ctx: Ctx): boolean {
  // Platform admin is strictly the Space owner. Collaborators (even with
  // edit access), group participants and unidentified runs get no admin.
  return ctx.viewer?.isOwner === true;
}

function requireAdmin(ctx: Ctx) {
  if (!isAdmin(ctx)) throw new Error("هذه العملية متاحة لمدير المنصة فقط");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const PBKDF2_ITERATIONS = 100_000;
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

async function pbkdf2(password: string, salt: string, iterations: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function newPasswordHash(password: string, salt: string): Promise<string> {
  return `pbkdf2$${PBKDF2_ITERATIONS}$${await pbkdf2(password, salt, PBKDF2_ITERATIONS)}`;
}

/** Verifies current and legacy (single SHA-256) hashes; legacy ones are upgraded on success. */
async function verifyPassword(ctx: Ctx, company: CompanyRow, password: string): Promise<boolean> {
  const [scheme, iterations, digest] = company.passwordHash.split("$");
  if (scheme === "pbkdf2") {
    return (await pbkdf2(password, company.passwordSalt, Number(iterations))) === digest;
  }
  if ((await hashPassword(password, company.passwordSalt)) !== company.passwordHash) return false;
  await ctx
    .db<typeof schema>()
    .update(schema.companies)
    .set({ passwordHash: await newPasswordHash(password, company.passwordSalt) })
    .where(eq(schema.companies.id, company.id));
  return true;
}

/** Records an attempt first (so parallel guesses count) and blocks after too many. Returns a reset function. */
async function throttle(ctx: Ctx, scope: string, identifier: string) {
  const raw = identifier.trim().toLowerCase();
  const id = raw.includes("@") ? raw : raw.replace(/\D/g, "").replace(/^0+/, "").slice(-9);
  const key = await hashPassword(id, scope);
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.authAttempts).where(eq(schema.authAttempts.key, key));
  const since = Date.now() - ATTEMPT_WINDOW_MS;
  if (rows.filter((r) => r.createdAt.getTime() > since).length >= MAX_ATTEMPTS) {
    throw new Error("محاولات كثيرة خاطئة. انتظر 15 دقيقة ثم حاول من جديد.");
  }
  try {
    // An SQLite trigger enforces this count at the write boundary as well.
    await db.insert(schema.authAttempts).values({ key });
  } catch (error) {
    if (dbErrorCode(error, "KIRAA_AUTH_LIMIT")) throw new Error("محاولات كثيرة خاطئة. انتظر 15 دقيقة ثم حاول من جديد.");
    throw error;
  }
  await db.delete(schema.authAttempts).where(and(eq(schema.authAttempts.key, key), lt(schema.authAttempts.createdAt, new Date(since))));
  return async () => {
    await db.delete(schema.authAttempts).where(eq(schema.authAttempts.key, key));
  };
}

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s()-]/g, "");
  return cleaned.startsWith("00") ? `+${cleaned.slice(2)}` : cleaned;
}

/**
 * Match phone numbers across formats: a stored local number (05...) matches
 * the same number entered internationally (+<calling code>5...) and vice versa, by
 * comparing the significant trailing digits.
 */
function phonesMatch(a: string, b: string): boolean {
  const da = normalizePhone(a).replace(/\D/g, "").replace(/^0+/, "");
  const db = normalizePhone(b).replace(/\D/g, "").replace(/^0+/, "");
  if (!da || !db) return false;
  if (da === db) return true;
  if (normalizePhone(a).startsWith("+") && normalizePhone(b).startsWith("+")) return false;
  const shorter = da.length < db.length ? da : db;
  const longer = da.length < db.length ? db : da;
  return shorter.length >= 9 && longer.endsWith(shorter);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Company emails are unique (case-insensitive, normalized). Registration
 * and profile email changes reject an address another company already
 * uses, without revealing anything about that account.
 */
async function assertEmailAvailable(ctx: Ctx, email: string, excludeCompanyId?: number) {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error("اكتب بريداً إلكترونياً صحيحاً أو اتركه فارغاً");
  const db = ctx.db<typeof schema>();
  const all = await db.select().from(schema.companies);
  const taken = all.some(
    (c) =>
      c.id !== excludeCompanyId &&
      c.status !== "rejected" &&
      c.email !== "" &&
      normalizeEmail(c.email) === normalized,
  );
  if (taken) {
    throw new Error(
      "هذا البريد الإلكتروني مسجل من قبل في التطبيق. استخدم بريداً إلكترونياً آخر، أو سجّل الدخول بحسابك إن كان هذا بريدك.",
    );
  }
}

async function getSettings(ctx: Ctx): Promise<SettingsRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.platformSettings).limit(1);
  const row = rows[0];
  if (row) return row;
  const [inserted] = await db
    .insert(schema.platformSettings)
    .values({
      id: 1,
      subscriptionCurrency: "DZD",
      ...PLAN_DEFAULTS,
      paymentInstructions:
        "لإتمام دفع الاشتراك تواصل مع إدارة المنصة لمعرفة وسيلة الدفع المتاحة في بلدك، ثم اكتب رقم وصل الدفع أو مرجع التحويل في خانة مرجع الدفع عند التسجيل. يمكن لمدير المنصة تعديل هذه التعليمات من إعدادات المنصة.",
      firstBookingDiscountPercent: 0,
    })
    .returning();
  if (!inserted) throw new Error("تعذر تهيئة إعدادات المنصة");
  return inserted;
}

function toSettings(s: SettingsRow) {
  return {
    exchangeRates: parseExchangeRates(s.exchangeRates),
    brandName: s.brandName || "كراء كار",
    brandLatin: s.brandLatin || "KRAA CAR",
    supportWhatsapp: s.supportWhatsapp,
    statsMinCompanies: s.statsMinCompanies,
    statsMinCars: s.statsMinCars,
    statsMinCities: s.statsMinCities,
    subscriptionFee: s.subscriptionFee,
    // The price always carries a currency: DZD until the admin picks another.
    subscriptionCurrency: s.subscriptionCurrency || "DZD",
    subscriptionDays: s.subscriptionDays,
    paymentInstructions: s.paymentInstructions,
    firstBookingDiscountPercent: s.firstBookingDiscountPercent,
    freeCarLimit: s.freeCarLimit,
    freeImageMaxDimension: s.freeImageMaxDimension,
    freeImageMaxBytes: s.freeImageMaxBytes,
    paidImageMaxDimension: s.paidImageMaxDimension,
    paidImageMaxBytes: s.paidImageMaxBytes,
    videoMaxSeconds: s.videoMaxSeconds,
    videoMaxBytes: s.videoMaxBytes,
  };
}

/** Paid = approved with a subscription that has not expired yet. */
function planOf(company: CompanyRow): Plan {
  return company.status === "approved" &&
    company.subscriptionExpiresAt !== null &&
    company.subscriptionExpiresAt.getTime() > Date.now()
    ? "paid"
    : "free";
}

/** Approved companies stay public on the free plan after expiry; nothing is deleted. */
function companyPublic(company: CompanyRow): boolean {
  return company.status === "approved";
}

function imageLimits(settings: SettingsRow, plan: Plan) {
  return plan === "paid"
    ? { maxDimension: settings.paidImageMaxDimension, maxBytes: settings.paidImageMaxBytes }
    : { maxDimension: settings.freeImageMaxDimension, maxBytes: settings.freeImageMaxBytes };
}

function decodeBase64(dataBase64: string): Uint8Array {
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Read pixel dimensions from JPEG/PNG/WebP headers without decoding the image. */
function imageDimensions(bytes: Uint8Array, mimeType: string): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (mimeType === "image/png" && bytes.length > 24) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (mimeType === "image/jpeg") {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        const marker = bytes[offset + 1] ?? 0;
        const length = view.getUint16(offset + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
        }
        offset += 2 + length;
      }
      return null;
    }
    if (mimeType === "image/webp" && bytes.length > 30) {
      const chunk = String.fromCharCode(...bytes.slice(12, 16));
      if (chunk === "VP8X") {
        const w = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
        const h = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
        return { width: w, height: h };
      }
      if (chunk === "VP8L") {
        const bits = view.getUint32(21, true);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
      }
      if (chunk === "VP8 ") {
        return {
          width: view.getUint16(26, true) & 0x3fff,
          height: view.getUint16(28, true) & 0x3fff,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function validateImageBytes(
  bytes: Uint8Array,
  mimeType: string,
  settings: SettingsRow,
  plan: Plan,
) {
  const limits = imageLimits(settings, plan);
  if (bytes.length > limits.maxBytes) {
    throw new Error(
      `حجم الصورة أكبر من الحد المسموح لباقتك (${Math.round(limits.maxBytes / 1024)} كيلوبايت). صغّر الصورة أو اشترك في الباقة المدفوعة.`,
    );
  }
  const dims = imageDimensions(bytes, mimeType);
  if (!dims) throw new Error("تعذر قراءة الصورة، جرّب صورة JPG أو PNG أو WebP سليمة");
  if (Math.max(dims.width, dims.height) > limits.maxDimension) {
    throw new Error(
      `أبعاد الصورة ${dims.width}×${dims.height} أكبر من حد باقتك (${limits.maxDimension} بكسل). تُصغَّر الصور تلقائياً عند الرفع من التطبيق، أو اشترك في الباقة المدفوعة لصور حتى ${settings.paidImageMaxDimension} بكسل.`,
    );
  }
}

async function storeImage(
  ctx: Ctx,
  image: { dataBase64: string; mimeType: string } | null,
  settings: SettingsRow,
  plan: Plan,
  prefix: string,
): Promise<string | null> {
  if (!image) return null;
  const extByMime: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const ext = extByMime[image.mimeType];
  if (!ext) throw new Error("الصورة يجب أن تكون JPG أو PNG أو WebP");
  const bytes = decodeBase64(image.dataBase64);
  validateImageBytes(bytes, image.mimeType, settings, plan);
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  await ctx.blobs.put(key, bytes, { contentType: image.mimeType });
  return key;
}

// Remote images are retrieved by the browser (CORS) and uploaded as bytes.
// The server never fetches a caller-supplied URL, eliminating its SSRF path.
function requireUploadedImage(imageUrl: string) {
  if (imageUrl) throw new Error("استورد الصورة من المتصفح أو ارفعها من جهازك");
}

/** Parse duration (seconds) from an MP4/MOV mvhd box; null when not found. */
function videoDurationFromBytes(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const typeAt = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4));
  const scan = (start: number, end: number, depth: number): number | null => {
    let offset = start;
    while (offset + 8 <= end) {
      let size = view.getUint32(offset);
      const type = typeAt(offset + 4);
      let header = 8;
      if (size === 1 && offset + 16 <= end) {
        size = Number(view.getBigUint64(offset + 8));
        header = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < header || offset + size > end + 8) return null;
      if (type === "mvhd" && offset + header + 20 <= end) {
        const version = bytes[offset + header] ?? 0;
        if (version === 1 && offset + header + 32 <= end) {
          const timescale = view.getUint32(offset + header + 20);
          const duration = Number(view.getBigUint64(offset + header + 24));
          return timescale > 0 ? duration / timescale : null;
        }
        const timescale = view.getUint32(offset + header + 12);
        const duration = view.getUint32(offset + header + 16);
        return timescale > 0 ? duration / timescale : null;
      }
      if ((type === "moov" || type === "trak" || type === "mdia") && depth < 4) {
        const found = scan(offset + header, Math.min(offset + size, end), depth + 1);
        if (found !== null) return found;
      }
      offset += size;
    }
    return null;
  };
  try {
    return scan(0, bytes.length, 0);
  } catch {
    return null;
  }
}

async function blobUrl(ctx: Ctx, key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await ctx.blobs.getUrl(key);
  } catch {
    return null;
  }
}

async function toCar(
  ctx: Ctx,
  car: CarRow,
  company: CompanyRow | undefined,
  showVideo: boolean,
  completedBookings = 0,
  rating: { ratingAverage: number; ratingCount: number } = { ratingAverage: 0, ratingCount: 0 },
) {
  const plan: Plan = company ? planOf(company) : "free";
  const visible = showVideo && plan === "paid" && car.videoBlobKey !== null;
  return {
    id: car.id,
    companyId: car.companyId,
    companyName: company?.name ?? "",
    companyCountry: company?.country ?? "",
    companyCity: company?.city ?? "",
    companyCurrency: company?.currency ?? "",
    city: car.city || company?.city || "",
    companyPlan: plan,
    name: car.name,
    category: car.category,
    dailyPrice: car.dailyPrice,
    year: car.year,
    transmission: car.transmission,
    seats: car.seats,
    bags: car.bags,
    fuel: car.fuel,
    ac: car.ac,
    insuranceIncluded: car.insuranceIncluded,
    freeDelivery: car.freeDelivery,
    available: car.available,
    description: car.description,
    image: (await blobUrl(ctx, car.imageBlobKey)) ?? (car.imageUrl || null),
    video: visible ? await blobUrl(ctx, car.videoBlobKey) : null,
    videoPoster: visible ? await blobUrl(ctx, car.videoPosterBlobKey) : null,
    hasVideo: car.videoBlobKey !== null,
    videoHidden: car.videoBlobKey !== null && !visible,
    videoDurationSeconds: car.videoDurationSeconds,
    completedBookings,
    ratingAverage: rating.ratingAverage,
    ratingCount: rating.ratingCount,
  };
}

/** Completed-booking count per car id, from the bookings list. */
type BookingStat = Pick<BookingRow, "carId" | "companyId" | "status">;
function completedByCar(allBookings: BookingStat[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const b of allBookings) {
    if (b.status === "completed") counts.set(b.carId, (counts.get(b.carId) ?? 0) + 1);
  }
  return counts;
}

/** Public display name for a review: first name + last initial, e.g. «أحمد ب.» */
function maskName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last.charAt(0)}.` : first;
}

/**
 * Average + count of visible ratings matching a predicate. Admin-hidden
 * reviews never count, for the car or for the company.
 */
function ratingStatsWhere(reviews: ReviewRow[], match: (r: ReviewRow) => boolean) {
  const visible = reviews.filter((r) => !r.hidden && match(r));
  if (visible.length === 0) return { ratingAverage: 0, ratingCount: 0 };
  const avg = visible.reduce((sum, r) => sum + r.stars, 0) / visible.length;
  return { ratingAverage: Math.round(avg * 10) / 10, ratingCount: visible.length };
}

function ratingStats(reviews: ReviewRow[], companyId: number) {
  return ratingStatsWhere(reviews, (r) => r.companyId === companyId);
}

/** Per-car rating stats keyed by car id, from each review's carId. */
function ratingStatsByCar(reviews: ReviewRow[]): Map<number, { ratingAverage: number; ratingCount: number }> {
  const byCar = new Map<number, ReviewRow[]>();
  for (const r of reviews) {
    if (r.hidden) continue;
    const list = byCar.get(r.carId) ?? [];
    list.push(r);
    byCar.set(r.carId, list);
  }
  const stats = new Map<number, { ratingAverage: number; ratingCount: number }>();
  for (const [carId, list] of byCar) {
    stats.set(carId, ratingStatsWhere(list, () => true));
  }
  return stats;
}

function toReview(r: ReviewRow, carName: string) {
  return {
    id: r.id,
    companyId: r.companyId,
    carId: r.carId,
    carName,
    customerName: maskName(r.customerName),
    stars: r.stars,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
  };
}

function toBooking(b: BookingRow) {
  return {
    id: b.id,
    carId: b.carId,
    companyId: b.companyId,
    customerId: b.customerId,
    carName: b.carName,
    companyName: b.companyName,
    customerName: b.customerName,
    customerEmail: b.customerEmail,
    phone: b.phone,
    pickupType: b.pickupType,
    pickupLocation: b.pickupLocation,
    pickupDate: b.pickupDate,
    pickupTime: b.pickupTime,
    returnDate: b.returnDate,
    returnLocation: b.returnLocation,
    returnTime: b.returnTime,
    days: b.days,
    dailyPrice: b.dailyPrice,
    subtotal: b.subtotal,
    deliveryFee: b.deliveryFee,
    discountPercent: b.discountPercent,
    discountAmount: b.discountAmount,
    total: b.total,
    currency: b.currency,
    depositAmount: b.depositAmount,
    status: b.status,
    notes: b.notes,
    createdAt: b.createdAt.toISOString(),
  };
}

function publicCompany(
  c: CompanyRow,
  allCars: CarRow[],
  allBookings: BookingStat[],
  allReviews: ReviewRow[] = [],
) {
  return {
    id: c.id,
    name: c.name,
    country: c.country,
    city: c.city,
    currency: c.currency,
    phone: c.phone,
    whatsapp: c.whatsapp,
    deliveryFee: c.deliveryFee,
    depositAmount: c.depositAmount,
    includedKmPerDay: c.includedKmPerDay,
    cancellationPolicy: c.cancellationPolicy,
    insuranceNote: c.insuranceNote,
    termsCompleted: c.termsCompleted,
    completedBookings: allBookings.filter(
      (b) => b.companyId === c.id && b.status === "completed",
    ).length,
    ...ratingStats(allReviews, c.id),
    carCount: allCars.filter((car) => car.companyId === c.id).length,
    plan: planOf(c),
    // Publication approval is distinct from checked business registration.
    verified: c.status === "approved" && c.verifiedAt !== null,
    pickupAddress: c.pickupAddress,
  };
}

function adminCompany(
  c: CompanyRow,
  allCars: CarRow[],
  allBookings: BookingStat[],
  allReviews: ReviewRow[] = [],
) {
  return {
    ...publicCompany(c, allCars, allBookings, allReviews),
    ownerName: c.ownerName,
    businessRegistration: c.businessRegistration,
    verifiedAt: c.verifiedAt?.toISOString() ?? null,
    email: c.email,
    status: c.status,
    paymentReference: c.paymentReference,
    subscriptionExpiresAt: c.subscriptionExpiresAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    publishedCarCount: allCars.filter((car) => car.companyId === c.id && car.available).length,
  };
}

// ---------- sessions & authentication ----------
async function createSession(
  ctx: Ctx,
  accountType: "company",
  accountId: number,
  name: string,
  phone: string,
) {
  const token = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const db = ctx.db<typeof schema>();
  await db.insert(schema.sessions).values({
    tokenHash: await hashPassword(token, "session"),
    accountType,
    accountId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
  });
  return { token, accountType, name, phone };
}

async function resolveSession(ctx: Ctx, token: string) {
  if (!token) return null;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, await hashPassword(token, "session")));
  const session = rows[0];
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  return session;
}

async function findCompanyByIdentifier(ctx: Ctx, identifier: string): Promise<CompanyRow[]> {
  const db = ctx.db<typeof schema>();
  const all = await db.select().from(schema.companies);
  const id = identifier.trim().toLowerCase();
  return all.filter(
    (c) =>
      phonesMatch(c.phone, identifier) ||
      (c.email !== "" && c.email.toLowerCase() === id),
  );
}

async function authenticateCompany(
  ctx: Ctx,
  creds: { companyPhone: string; companyPassword: string; sessionToken?: string },
): Promise<CompanyRow> {
  const db = ctx.db<typeof schema>();
  if (creds.sessionToken) {
    const session = await resolveSession(ctx, creds.sessionToken);
    if (session && session.accountType === "company") {
      const rows = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, session.accountId));
      if (rows[0]) return rows[0];
    }
    throw new Error("انتهت جلسة الدخول، سجّل الدخول من جديد");
  }
  const succeeded = await throttle(ctx, "login", creds.companyPhone);
  const candidates = await findCompanyByIdentifier(ctx, creds.companyPhone);
  for (const company of candidates) {
    if (await verifyPassword(ctx, company, creds.companyPassword)) {
      await succeeded();
      return company;
    }
  }
  throw new Error("رقم الهاتف أو البريد أو كلمة السر غير صحيحة");
}


/** Resolve which company an action may act for: admin (explicit id) or the logged-in company. */
async function resolveCompany(
  ctx: Ctx,
  creds: { companyPhone: string; companyPassword: string; sessionToken?: string },
  explicitCompanyId?: number,
): Promise<CompanyRow> {
  const db = ctx.db<typeof schema>();
  if (isAdmin(ctx) && explicitCompanyId) {
    const rows = await db
      .select()
      .from(schema.companies)
      .where(eq(schema.companies.id, explicitCompanyId));
    const company = rows[0];
    if (!company) throw new Error("الشركة غير موجودة");
    return company;
  }
  return authenticateCompany(ctx, creds);
}

async function publishedCarCount(ctx: Ctx, companyId: number, excludeCarId?: number) {
  const db = ctx.db<typeof schema>();
  const cars = await db
    .select()
    .from(schema.cars)
    .where(eq(schema.cars.companyId, companyId));
  return cars.filter((c) => c.available && c.id !== excludeCarId).length;
}

/** Free plan: at most freeCarLimit published cars. Existing cars are never removed. */
async function enforceCarLimit(
  ctx: Ctx,
  company: CompanyRow,
  settings: SettingsRow,
  excludeCarId?: number,
) {
  if (planOf(company) === "paid") return;
  const count = await publishedCarCount(ctx, company.id, excludeCarId);
  if (count >= settings.freeCarLimit) {
    throw new Error(
      `وصلت إلى حد الباقة المجانية: ${count} من ${settings.freeCarLimit} سيارات منشورة. اشترك في الباقة المدفوعة (${settings.subscriptionFee} ${settings.subscriptionCurrency || "DZD"} / ${settings.subscriptionDays} يوماً) لنشر سيارات بلا حد وإضافة فيديو لكل سيارة.`,
    );
  }
}

// The write boundary is also protected by migration 0014, even on concurrent requests.
async function hasConfirmedOverlap(ctx: Ctx, carId: number, period: RentalPeriod, excludeId = 0) {
  const rows = await ctx.db<typeof schema>().select().from(schema.bookings)
    .where(and(eq(schema.bookings.carId, carId), eq(schema.bookings.status, "confirmed")));
  const range = bookingBounds(period);
  return rows.some((b) => b.id !== excludeId && intersects(bookingBounds(b), range));
}
function dbErrorCode(error: unknown, code: string): boolean {
  let current: unknown = error;
  for (let i = 0; i < 6 && current; i++) {
    if (String(current).includes(code)) return true;
    current = typeof current === "object" && current !== null && "cause" in current ? current.cause : null;
  }
  return false;
}
function rethrowBookingError(error: unknown): never {
  if (dbErrorCode(error, "KIRAA_BOOKING_OVERLAP")) throw new Error("يوجد حجز مؤكد آخر لهذه السيارة في نفس الفترة");
  if (dbErrorCode(error, "KIRAA_CAR_UNAVAILABLE")) throw new Error("هذه السيارة غير متاحة حالياً");
  if (dbErrorCode(error, "KIRAA_ACTIVE_BOOKING")) throw new Error("ألغِ الطلبات المعلقة وأتمم الحجوزات المؤكدة قبل حذف السيارة");
  throw error;
}
const periodSchema = z.object({
  pickupDate: z.string().length(10),
  pickupTime: z.string().length(5),
  returnDate: z.string().length(10),
  returnTime: z.string().length(5),
});
function checkedRange(period: RentalPeriod) {
  const range = rentalRange(period);
  if (!range) throw new Error("اختر تواريخ وساعات استلام وإرجاع صحيحة (من يوم إلى 90 يوماً)");
  return range;
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const okResponse = z.object({ ok: z.literal(true) });

type CompanyTerms = z.infer<typeof companyTermsSchema>;

/**
 * Adding/editing a car requires the company's structured terms: either the
 * request carries them (saved onto the company) or the company already
 * completed them earlier. Existing incomplete records are never rewritten
 * silently — the company states its terms explicitly.
 */
async function requireCompanyTerms(
  ctx: Ctx,
  company: CompanyRow,
  terms: CompanyTerms | undefined,
) {
  if (terms) {
    const db = ctx.db<typeof schema>();
    await db
      .update(schema.companies)
      .set({ ...terms, termsCompleted: true })
      .where(eq(schema.companies.id, company.id));
    return;
  }
  if (!company.termsCompleted) {
    throw new Error(
      "أكمل شروط شركتك أولاً: مبلغ الوديعة، الكيلومترات المشمولة يومياً، سياسة الإلغاء وملاحظة التأمين — حتى تظهر قيم حقيقية في بطاقة السيارة بدل «اسأل الشركة».",
    );
  }
}

/**
 * A rating is tied to a real completed booking: the customer proves it with
 * the booking reference (#id) + the phone used for that booking. Companies
 * cannot rate themselves (their own phone/WhatsApp is refused).
 */
async function verifyCompletedBooking(ctx: Ctx, bookingId: number, phone: string) {
  const db = ctx.db<typeof schema>();
  const succeeded = await throttle(ctx, "rating", String(bookingId));
  const rows = await db
    .select()
    .from(schema.bookings)
    .where(eq(schema.bookings.id, bookingId));
  const booking = rows[0];
  if (!booking || !phonesMatch(booking.phone, phone)) {
    throw new Error("لم نجد حجزاً بهذا الرقم ورقم الهاتف. تأكد من رقم الحجز والهاتف الذي حجزت به.");
  }
  await succeeded();
  if (booking.status !== "completed") {
    throw new Error("يمكنك تقييم السيارة والشركة بعد إتمام الكراء. حجزك لم يُعلَّم كمكتمل بعد — تواصل مع الشركة إن أنهيت الكراء.");
  }
  const companyRows = await db
    .select()
    .from(schema.companies)
    .where(eq(schema.companies.id, booking.companyId));
  const company = companyRows[0];
  if (
    company &&
    (phonesMatch(company.phone, phone) ||
      (company.whatsapp !== "" && phonesMatch(company.whatsapp, phone)))
  ) {
    throw new Error("لا يمكن للشركة تقييم نفسها. التقييم خاص بالزبائن بعد إتمام الكراء.");
  }
  return booking;
}

// ---------- actions ----------
export const Actions = {
  getAvailability: defineAction({
    description: "Returns only available public car IDs for a valid local pickup/return period. No booking or customer details are disclosed.",
    request: periodSchema,
    response: z.object({ availableCarIds: z.array(z.number()) }),
    async handler(ctx, period) {
      const range = checkedRange(period);
      const db = ctx.db<typeof schema>();
      const active = await db.select({ id: schema.cars.id }).from(schema.cars)
        .innerJoin(schema.companies, eq(schema.cars.companyId, schema.companies.id))
        .where(and(eq(schema.cars.available, true), eq(schema.companies.status, "approved")));
      const busy = await db.select({
        carId: schema.bookings.carId,
        pickupDate: schema.bookings.pickupDate, pickupTime: schema.bookings.pickupTime,
        returnDate: schema.bookings.returnDate, returnTime: schema.bookings.returnTime,
      }).from(schema.bookings).where(and(
        eq(schema.bookings.status, "confirmed"),
        sql`${schema.bookings.pickupDate} <= ${period.returnDate}`,
        sql`${schema.bookings.returnDate} >= ${period.pickupDate}`,
      ));
      const blocked = new Set(busy.filter((b) => intersects(bookingBounds(b), range)).map((b) => b.carId));
      return { availableCarIds: active.map((c) => c.id).filter((id) => !blocked.has(id)) };
    },
  }),

  submitReport: defineAction({
    description: "Guest report against a company. A report never suspends a company by itself; only an admin confirmation (adminResolveReport 'kept') suspends.",
    request: z.object({
      companyId: z.number().int().positive(),
      carId: z.number().int().positive().optional(),
      bookingId: z.number().int().positive().optional(),
      name: z.string().trim().min(2, "اكتب اسمك الكامل").max(100),
      phone: phoneField,
      reason: z.enum(["theft", "mismatch", "no_response", "price", "other"]),
      policeRef: z.string().trim().max(100).default(""),
      details: z.string().trim().min(10, "اشرح المشكلة (10 أحرف على الأقل)").max(1000),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const phone = normalizePhone(args.phone);
      if (phone.replace(/\D/g, "").length < 9) throw new Error("اكتب رقم هاتف أو واتساب صحيحاً مع رمز البلد");
      const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, args.companyId));
      if (!company) throw new Error("الشركة غير موجودة");
      const mine = (await db.select().from(schema.reports)).filter((r) => phonesMatch(r.reporterPhone, phone));
      const recent = mine.filter((r) => Date.now() - r.createdAt.getTime() < 24 * 60 * 60 * 1000);
      if (recent.filter((r) => r.companyId === company.id).length >= 2 || recent.length >= 5) {
        throw new Error("وصلتنا بلاغاتك. انتظر مراجعة الإدارة قبل إرسال بلاغ جديد.");
      }
      let bookingId: number | null = null;
      if (args.bookingId) {
        const [b] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, args.bookingId));
        if (b && b.companyId === company.id && phonesMatch(b.phone, phone)) bookingId = b.id;
      }
      const policeRef = (args.policeRef ?? "").trim();
      // A report never suspends a company on its own, however serious:
      // suspension happens only when the admin confirms the report
      // (adminResolveReport with decision "kept").
      await db.insert(schema.reports).values({
        companyId: company.id,
        carId: args.carId ?? null,
        bookingId,
        reporterName: args.name,
        reporterPhone: phone,
        reason: args.reason,
        details: (policeRef ? `محضر الشرطة: ${policeRef}\n` : "") + (args.bookingId && !bookingId ? `${args.details}\n(رقم حجز غير مطابق: ${args.bookingId})` : args.details),
        blocking: false,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminResolveReport: defineAction({
    description: "Admin decision on a report: resolve, keep the suspension, or reject.",
    request: z.object({ reportId: z.number().int().positive(), decision: z.enum(["resolved", "kept", "rejected"]) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const [report] = await db.select().from(schema.reports).where(eq(schema.reports.id, args.reportId));
      if (!report) throw new Error("البلاغ غير موجود");
      await db
        .update(schema.reports)
        .set({ status: args.decision, blocking: args.decision === "kept" })
        .where(eq(schema.reports.id, report.id));
      const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, report.companyId));
      if (args.decision === "kept") {
        // Admin confirmation is the only path from a report to suspension.
        if (company?.status === "approved") {
          await db.update(schema.companies).set({ status: "suspended" }).where(eq(schema.companies.id, company.id));
        }
      } else if (report.blocking && company?.status === "suspended") {
        // This report had suspended the company; lift it when no other
        // admin-confirmed (kept) report still blocks the company.
        const rest = await db.select().from(schema.reports).where(eq(schema.reports.companyId, company.id));
        if (!rest.some((r) => r.id !== report.id && r.blocking && r.status === "kept")) {
          await db.update(schema.companies).set({ status: "approved" }).where(eq(schema.companies.id, company.id));
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  getState: defineAction({
    description:
      "Loads the platform: plan settings and limits, approved companies, their cars for comparison (videos only for paid companies), and (for the platform admin) all companies, cars and bookings.",
    request: z.object({}),
    response: z.object({
      isAdmin: z.boolean(),
      settings: settingsSchema,
      companies: z.array(publicCompanySchema),
      cars: z.array(carSchema),
      reviews: z.array(reviewSchema),
      adminCompanies: z.array(adminCompanySchema),
      adminCars: z.array(carSchema),
      adminBookings: z.array(bookingSchema),
      adminReviews: z.array(adminReviewSchema),
      adminReports: z.array(z.object({
        id: z.number(), companyName: z.string(), reporterName: z.string(), reporterPhone: z.string(),
        reason: z.string(), details: z.string(), bookingId: z.number().nullable(), status: z.string(), createdAt: z.string(),
      })),
      adminRecoveries: z.array(adminRecoverySchema),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const settings = await getSettings(ctx);
      const allCompanies = await db
        .select()
        .from(schema.companies)
        .orderBy(asc(schema.companies.id));
      const allCars = await db.select().from(schema.cars).orderBy(asc(schema.cars.dailyPrice));
      const admin = isAdmin(ctx);
      const adminBookings = admin ? await db.select().from(schema.bookings).orderBy(desc(schema.bookings.id)) : [];
      const allBookings: BookingStat[] = admin ? adminBookings : await db.select({
        carId: schema.bookings.carId, companyId: schema.bookings.companyId, status: schema.bookings.status,
      }).from(schema.bookings).where(eq(schema.bookings.status, "completed"));
      const allReviews = await db
        .select()
        .from(schema.reviews)
        .orderBy(desc(schema.reviews.id));
      const companyById = new Map(allCompanies.map((c) => [c.id, c]));
      const carById = new Map(allCars.map((car) => [car.id, car]));
      const activeCompanies = allCompanies.filter(companyPublic);
      const carCompleted = completedByCar(allBookings);
      const carRatings = ratingStatsByCar(allReviews);

      const publicCars = await Promise.all(
        allCars
          .filter((car) => {
            const company = companyById.get(car.companyId);
            return company !== undefined && companyPublic(company);
          })
          .map((car) =>
            toCar(ctx, car, companyById.get(car.companyId), true, carCompleted.get(car.id) ?? 0, carRatings.get(car.id)),
          ),
      );

      const allRecoveries = admin
        ? await db
            .select()
            .from(schema.passwordRecoveries)
            .orderBy(desc(schema.passwordRecoveries.id))
        : [];
      return {
        isAdmin: admin,
        settings: toSettings(settings),
        companies: activeCompanies.map((c) =>
          publicCompany(c, allCars, allBookings, allReviews),
        ),
        cars: publicCars,
        // Visible customer reviews, newest first (recent ones shown per company).
        reviews: allReviews
          .filter((r) => !r.hidden)
          .slice(0, 300)
          .map((r) => toReview(r, carById.get(r.carId)?.name ?? "")),
        adminCompanies: admin
          ? allCompanies.map((c) => adminCompany(c, allCars, allBookings, allReviews))
          : [],
        adminCars: admin
          ? await Promise.all(
              allCars.map((car) =>
                toCar(ctx, car, companyById.get(car.companyId), true, carCompleted.get(car.id) ?? 0, carRatings.get(car.id)),
              ),
            )
          : [],
        adminBookings: adminBookings.map(toBooking),
        adminReports: admin
          ? (await db.select().from(schema.reports).orderBy(desc(schema.reports.id))).map((r) => ({
              id: r.id,
              companyName: allCompanies.find((c) => c.id === r.companyId)?.name ?? "",
              reporterName: r.reporterName,
              reporterPhone: r.reporterPhone,
              reason: r.reason,
              details: r.details,
              bookingId: r.bookingId,
              status: r.status,
              createdAt: r.createdAt.toISOString(),
            }))
          : [],
        adminReviews: admin
          ? allReviews.map((r) => ({
              ...toReview(r, carById.get(r.carId)?.name ?? ""),
              customerName: r.customerName,
              bookingId: r.bookingId,
              companyName: companyById.get(r.companyId)?.name ?? "",
              hidden: r.hidden,
            }))
          : [],
        // Pending account-recovery requests for the admin to issue a code
        // and send it over WhatsApp (no SMS provider is configured).
        adminRecoveries: admin
          ? allRecoveries
              .filter(
                (r) =>
                  r.usedAt === null &&
                  Date.now() - r.createdAt.getTime() < 24 * 60 * 60 * 1000 &&
                  (r.expiresAt === null || r.expiresAt.getTime() > Date.now()),
              )
              .map((r) => ({
                id: r.id,
                companyId: r.companyId,
                companyName: companyById.get(r.companyId)?.name ?? "",
                phone: r.phone,
                whatsapp: companyById.get(r.companyId)?.whatsapp ?? "",
                issued: r.codeHash !== "",
                attempts: r.attempts,
                expiresAt: r.expiresAt?.toISOString() ?? null,
                createdAt: r.createdAt.toISOString(),
              }))
          : [],
      };
    },
  }),

  registerCompany: defineAction({
    description:
      "Registers a rental company account (free plan, pending admin approval; paid plan activates after subscription payment is approved) and returns a session.",
    request: z.object({
      name: z.string().trim().min(2, "اكتب اسم الشركة").max(100),
      ownerName: z.string().trim().min(2, "اكتب اسم صاحب الشركة").max(100),
      country: countryCode.default(""),
      city: z.string().trim().min(2, "اكتب المدينة").max(60),
      currency: currencyCode.default(""),
      phone: phoneField,
      whatsapp: z.string().trim().max(30).default(""),
      email: z.string().trim().max(120).default(""),
      password: z.string().min(6, "كلمة السر 6 أحرف على الأقل").max(100),
      confirmPassword: z.string().max(100).default(""),
      paymentReference: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      id: z.number(),
      status: companyStatusEnum,
      session: sessionSchema,
    }),
    async handler(ctx, args) {
      if (args.confirmPassword && args.confirmPassword !== args.password) {
        throw new Error("كلمة السر وتأكيدها غير متطابقين");
      }
      const db = ctx.db<typeof schema>();
      const phone = normalizePhone(args.phone);
      const existing = (await db.select().from(schema.companies)).filter(
        (c) => c.status !== "rejected" && phonesMatch(c.phone, phone),
      );
      if (existing.length > 0) {
        throw new Error("هذا الرقم مسجل من قبل كشركة. سجّل الدخول من شاشة «تسجيل الدخول».");
      }
      await assertEmailAvailable(ctx, args.email);
      const salt = crypto.randomUUID();
      const [inserted] = await db
        .insert(schema.companies)
        .values({
          name: args.name,
          ownerName: args.ownerName,
          country: args.country,
          city: args.city,
          currency: args.currency,
          phone,
          whatsapp: normalizePhone(args.whatsapp || args.phone),
          email: normalizeEmail(args.email),
          passwordHash: await newPasswordHash(args.password, salt),
          passwordSalt: salt,
          status: "pending",
          paymentReference: args.paymentReference,
        })
        .returning().catch((error: unknown) => {
          if (dbErrorCode(error, "KIRAA_DUPLICATE_COMPANY")) throw new Error("هذا الرقم أو البريد الإلكتروني مسجل من قبل");
          throw error;
        });
      if (!inserted) throw new Error("تعذر تسجيل الشركة");
      ctx.invalidateQueries();
      return {
        id: inserted.id,
        status: inserted.status,
        session: await createSession(ctx, "company", inserted.id, inserted.name, inserted.phone),
      };
    },
  }),


  login: defineAction({
    description:
      "Logs in a rental company owner with phone or email plus password and returns a persistent session token. Visitors never log in: they browse and book as guests.",
    request: z.object({
      identifier: z.string().trim().min(3, "اكتب رقم الهاتف أو البريد الإلكتروني").max(120),
      password: z.string().min(1, "اكتب كلمة السر").max(100),
    }),
    response: z.object({ session: sessionSchema }),
    async handler(ctx, args) {
      const succeeded = await throttle(ctx, "login", args.identifier);
      const companies = await findCompanyByIdentifier(ctx, args.identifier);
      for (const company of companies) {
        if (await verifyPassword(ctx, company, args.password)) {
          await succeeded();
          return {
            session: await createSession(ctx, "company", company.id, company.name, company.phone),
          };
        }
      }
      throw new Error("رقم الهاتف أو البريد أو كلمة السر غير صحيحة. الدخول لأصحاب الشركات فقط — الزوار يتصفحون ويحجزون دون حساب.");
    },
  }),

  me: defineAction({
    description: "Returns the account behind a session token, or null when the session expired.",
    request: z.object({ sessionToken: z.string().max(200).default("") }),
    response: z.object({
      account: z
        .object({
          accountType: accountTypeEnum,
          name: z.string(),
          phone: z.string(),
          email: z.string(),
          companyStatus: companyStatusEnum.nullable(),
          plan: planEnum.nullable(),
        })
        .nullable(),
    }),
    async handler(ctx, args) {
      const session = await resolveSession(ctx, args.sessionToken);
      if (!session) return { account: null };
      const db = ctx.db<typeof schema>();
      if (session.accountType === "company") {
        const rows = await db
          .select()
          .from(schema.companies)
          .where(eq(schema.companies.id, session.accountId));
        const company = rows[0];
        if (!company) return { account: null };
        return {
          account: {
            accountType: "company" as const,
            name: company.name,
            phone: company.phone,
            email: company.email,
            companyStatus: company.status,
            plan: planOf(company),
          },
        };
      }
      // Legacy customer sessions are no longer used: visitors are guests.
      return { account: null };
    },
  }),

  requestPasswordRecovery: defineAction({
    description:
      "Starts company account recovery by registered phone. Always answers generically without revealing whether the phone is registered. No SMS provider is configured: the request waits for the platform admin, who issues a one-time code and sends it to the company over WhatsApp. Rate-limited per company.",
    request: z.object({ phone: phoneField }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.companies);
      const company = all.find(
        (c) => c.status !== "rejected" && phonesMatch(c.phone, args.phone),
      );
      if (!company) return { ok: true };
      const now = Date.now();
      const recent = (
        await db
          .select()
          .from(schema.passwordRecoveries)
          .where(eq(schema.passwordRecoveries.companyId, company.id))
          .orderBy(desc(schema.passwordRecoveries.id))
      ).filter((r) => now - r.createdAt.getTime() < 60 * 60 * 1000);
      // At most 3 requests per hour and one per minute; extra requests get
      // the same generic answer and create nothing.
      if (recent.length >= 3) return { ok: true };
      const latest = recent[0];
      if (latest && latest.usedAt === null && now - latest.createdAt.getTime() < 60 * 1000) {
        return { ok: true };
      }
      await db.insert(schema.passwordRecoveries).values({
        companyId: company.id,
        phone: company.phone,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  resetPasswordWithCode: defineAction({
    description:
      "Resets a company password with the one-time recovery code sent to its registered phone over WhatsApp by the platform admin (15-minute validity, limited attempts), then logs the company in. Errors never reveal whether the phone is registered.",
    request: z.object({
      phone: phoneField,
      code: z.string().trim().min(4, "اكتب رمز الاستعادة").max(10),
      newPassword: z.string().min(6, "كلمة السر 6 أحرف على الأقل").max(100),
      confirmPassword: z.string().max(100).default(""),
    }),
    response: z.object({ session: sessionSchema }),
    async handler(ctx, args) {
      const generic = "رمز الاستعادة غير صحيح أو منتهي الصلاحية. اطلب رمزاً جديداً وحاول من جديد.";
      if (args.confirmPassword && args.confirmPassword !== args.newPassword) {
        throw new Error("كلمة السر وتأكيدها غير متطابقين");
      }
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.companies);
      const company = all.find(
        (c) => c.status !== "rejected" && phonesMatch(c.phone, args.phone),
      );
      if (!company) throw new Error(generic);
      const rows = await db
        .select()
        .from(schema.passwordRecoveries)
        .where(eq(schema.passwordRecoveries.companyId, company.id))
        .orderBy(desc(schema.passwordRecoveries.id));
      const recovery = rows.find(
        (r) =>
          r.usedAt === null &&
          r.codeHash !== "" &&
          r.expiresAt !== null &&
          r.expiresAt.getTime() > Date.now(),
      );
      if (!recovery) throw new Error(generic);
      // Claim this attempt with one atomic conditional update, so parallel
      // guesses cannot slip past the 5-attempt cap.
      const claimed = await db
        .update(schema.passwordRecoveries)
        .set({ attempts: sql`${schema.passwordRecoveries.attempts} + 1` })
        .where(
          and(
            eq(schema.passwordRecoveries.id, recovery.id),
            lt(schema.passwordRecoveries.attempts, 5),
            isNull(schema.passwordRecoveries.usedAt),
          ),
        )
        .returning();
      if (claimed.length === 0) {
        await db
          .update(schema.passwordRecoveries)
          .set({ usedAt: new Date() })
          .where(eq(schema.passwordRecoveries.id, recovery.id));
        throw new Error(generic);
      }
      const hash = await hashPassword(args.code.trim(), recovery.codeSalt);
      if (hash !== recovery.codeHash) {
        throw new Error(generic);
      }
      const salt = crypto.randomUUID();
      await db
        .update(schema.companies)
        .set({
          passwordSalt: salt,
          passwordHash: await newPasswordHash(args.newPassword, salt),
        })
        .where(eq(schema.companies.id, company.id));
      await db
        .update(schema.passwordRecoveries)
        .set({ usedAt: new Date() })
        .where(eq(schema.passwordRecoveries.id, recovery.id));
      // Old sessions no longer work after a password reset.
      await db
        .delete(schema.sessions)
        .where(
          and(
            eq(schema.sessions.accountType, "company"),
            eq(schema.sessions.accountId, company.id),
          ),
        );
      ctx.invalidateQueries();
      return {
        session: await createSession(ctx, "company", company.id, company.name, company.phone),
      };
    },
  }),

  adminIssueRecoveryCode: defineAction({
    description:
      "Admin only: issues a one-time 6-digit account-recovery code for a pending request (stored only as a salted hash, valid 15 minutes) and returns it once to the admin to send to the company over WhatsApp. No SMS provider is configured.",
    request: z.object({ recoveryId: z.number().int().positive() }),
    response: z.object({
      code: z.string(),
      phone: z.string(),
      whatsapp: z.string(),
      companyName: z.string(),
      expiresAt: z.string(),
    }),
    async handler(ctx, args) {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.passwordRecoveries)
        .where(eq(schema.passwordRecoveries.id, args.recoveryId));
      const recovery = rows[0];
      if (!recovery || recovery.usedAt !== null) {
        throw new Error("طلب الاستعادة غير موجود أو انتهى");
      }
      const companyRows = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, recovery.companyId));
      const company = companyRows[0];
      if (!company) throw new Error("الشركة غير موجودة");
      const digits = new Uint32Array(1);
      crypto.getRandomValues(digits);
      const code = String((digits[0] ?? 0) % 1000000).padStart(6, "0");
      const salt = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await db
        .update(schema.passwordRecoveries)
        .set({
          codeHash: await hashPassword(code, salt),
          codeSalt: salt,
          attempts: 0,
          issuedAt: new Date(),
          expiresAt,
        })
        .where(eq(schema.passwordRecoveries.id, recovery.id));
      ctx.invalidateQueries();
      return {
        code,
        phone: company.phone,
        whatsapp: company.whatsapp,
        companyName: company.name,
        expiresAt: expiresAt.toISOString(),
      };
    },
  }),

  adminDismissRecovery: defineAction({
    description: "Admin only: dismisses a pending account-recovery request.",
    request: z.object({ recoveryId: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.passwordRecoveries)
        .where(eq(schema.passwordRecoveries.id, args.recoveryId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  logout: defineAction({
    description: "Ends a session token server-side.",
    request: z.object({ sessionToken: z.string().max(200).default("") }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      if (args.sessionToken) {
        const db = ctx.db<typeof schema>();
        await db
          .delete(schema.sessions)
          .where(
            eq(schema.sessions.tokenHash, await hashPassword(args.sessionToken, "session")),
          );
      }
      return { ok: true };
    },
  }),

  companyDashboard: defineAction({
    description:
      "Returns the logged-in company's profile, plan (free/paid), subscription status, cars and bookings. Accepts a session token or phone/email + password.",
    request: z.object({
      phone: z.string().trim().max(120).default(""),
      password: z.string().max(100).default(""),
      sessionToken: z.string().max(200).default(""),
    }),
    response: z.object({
      company: adminCompanySchema,
      cars: z.array(carSchema),
      bookings: z.array(bookingSchema),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const company = await authenticateCompany(ctx, {
        companyPhone: args.phone,
        companyPassword: args.password,
        sessionToken: args.sessionToken,
      });
      const companyCars = await db
        .select()
        .from(schema.cars)
        .where(eq(schema.cars.companyId, company.id))
        .orderBy(asc(schema.cars.dailyPrice));
      const companyBookings = await db
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.companyId, company.id))
        .orderBy(desc(schema.bookings.id));
      const companyReviews = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.companyId, company.id));
      const carCompleted = completedByCar(companyBookings);
      const carRatings = ratingStatsByCar(companyReviews);
      return {
        company: adminCompany(company, companyCars, companyBookings, companyReviews),
        cars: await Promise.all(
          companyCars.map((car) =>
            toCar(ctx, car, company, planOf(company) === "paid", carCompleted.get(car.id) ?? 0, carRatings.get(car.id)),
          ),
        ),
        bookings: companyBookings.map(toBooking),
      };
    },
  }),


  saveCompanyProfile: defineAction({
    description:
      "Updates a company's public profile: name, country, city, currency, WhatsApp, email, delivery fee, and the required structured rental terms (deposit — 0 means none, included km — 0 means unlimited, cancellation policy, insurance note), plus subscription payment reference.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      name: z.string().trim().min(2).max(100),
      ownerName: z.string().trim().max(100).default(""),
      pickupAddress: z.string().trim().max(240).optional(),
      businessRegistration: z.string().trim().max(100).optional(),
      country: countryCode.optional(),
      city: z.string().trim().min(2).max(60),
      currency: currencyCode.optional(),
      whatsapp: z.string().trim().max(30).default(""),
      email: z.string().trim().max(120).default(""),
      deliveryFee: z.number().int().min(0).max(1000000).default(0),
      depositAmount: companyTermsSchema.shape.depositAmount,
      includedKmPerDay: companyTermsSchema.shape.includedKmPerDay,
      cancellationPolicy: companyTermsSchema.shape.cancellationPolicy,
      insuranceNote: companyTermsSchema.shape.insuranceNote,
      paymentReference: z.string().trim().max(200).default(""),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      await assertEmailAvailable(ctx, args.email, company.id);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.companies)
        .set({
          name: args.name,
          ownerName: args.ownerName,
          pickupAddress: args.pickupAddress ?? company.pickupAddress,
          businessRegistration: args.businessRegistration ?? company.businessRegistration,
          country: args.country ?? company.country,
          city: args.city,
          currency: args.currency ?? company.currency,
          whatsapp: normalizePhone(args.whatsapp),
          email: normalizeEmail(args.email),
          deliveryFee: args.deliveryFee,
          depositAmount: args.depositAmount,
          includedKmPerDay: args.includedKmPerDay,
          cancellationPolicy: args.cancellationPolicy,
          insuranceNote: args.insuranceNote,
          termsCompleted: true,
          paymentReference: args.paymentReference || company.paymentReference,
        })
        .where(eq(schema.companies.id, company.id)).catch((error: unknown) => {
          if (dbErrorCode(error, "KIRAA_DUPLICATE_COMPANY")) throw new Error("هذا الرقم أو البريد الإلكتروني مسجل من قبل");
          throw error;
        });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  savePaymentReference: defineAction({
    description:
      "Saves only the logged-in company's subscription payment reference (manual payment receipt/transfer number) so the admin can verify it and activate the paid plan; does not touch the company profile or its rental terms.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      paymentReference: z.string().trim().min(1, "اكتب مرجع الدفع (رقم الوصل / التحويل)").max(200),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.companies)
        .set({ paymentReference: args.paymentReference })
        .where(eq(schema.companies.id, company.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addCar: defineAction({
    description:
      "Adds a car to the logged-in company's fleet, enforcing the free-plan published-car limit, plan image limits, and the required structured company terms (deposit, included km, cancellation, insurance) on the server.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      car: carInputSchema,
      terms: companyTermsSchema.optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const company = await resolveCompany(ctx, args, args.companyId);
      if (company.status === "rejected" || company.status === "suspended") {
        throw new Error("حساب الشركة موقوف أو مرفوض، تواصل مع إدارة المنصة");
      }
      await requireCompanyTerms(ctx, company, args.terms);
      const settings = await getSettings(ctx);
      if (args.car.available) await enforceCarLimit(ctx, company, settings);
      requireUploadedImage(args.car.imageUrl);
      const imageBlobKey = await storeImage(ctx, args.car.image, settings, planOf(company), "cars");
      const db = ctx.db<typeof schema>();
      const { image: _image, removeImage: _remove, ...fields } = args.car;
      const [inserted] = await db
        .insert(schema.cars)
        .values({ ...fields, imageUrl: "", companyId: company.id, imageBlobKey })
        .returning();
      if (!inserted) throw new Error("تعذرت إضافة السيارة");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateCar: defineAction({
    description:
      "Edits one of the logged-in company's cars, enforcing the free-plan published-car limit, plan image limits, and the required structured company terms (deposit, included km, cancellation, insurance) on the server.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      carId: z.number().int().positive(),
      car: carInputSchema,
      terms: companyTermsSchema.optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.cars).where(eq(schema.cars.id, args.carId));
      const existing = rows[0];
      if (!existing || (existing.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("السيارة غير موجودة في أسطول شركتك");
      }
      const ownerRows = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, existing.companyId));
      const owner = ownerRows[0] ?? company;
      if (!isAdmin(ctx) && (owner.status === "rejected" || owner.status === "suspended")) {
        throw new Error("حساب الشركة موقوف أو مرفوض، تواصل مع إدارة المنصة");
      }
      await requireCompanyTerms(ctx, owner, args.terms);
      const settings = await getSettings(ctx);
      if (args.car.available && !existing.available) {
        await enforceCarLimit(ctx, owner, settings, existing.id);
      }
      let imageBlobKey = existing.imageBlobKey;
      let imageUrl = existing.imageUrl;
      if (args.car.imageUrl !== existing.imageUrl) requireUploadedImage(args.car.imageUrl);
      const newKey = await storeImage(ctx, args.car.image, settings, planOf(owner), "cars");
      if (newKey) {
        if (existing.imageBlobKey) await ctx.blobs.delete(existing.imageBlobKey).catch(() => {});
        imageBlobKey = newKey;
        imageUrl = "";
      } else if (args.car.removeImage) {
        if (existing.imageBlobKey) await ctx.blobs.delete(existing.imageBlobKey).catch(() => {});
        imageBlobKey = null;
        imageUrl = "";
      }
      const { image: _image, removeImage: _remove, ...fields } = args.car;
      await db
        .update(schema.cars)
        .set({ ...fields, imageUrl, imageBlobKey })
        .where(eq(schema.cars.id, args.carId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCar: defineAction({
    description: "Deletes one of the logged-in company's cars (with its image and video) from the platform.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      carId: z.number().int().positive(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.cars).where(eq(schema.cars.id, args.carId));
      const existing = rows[0];
      if (!existing || (existing.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("السيارة غير موجودة في أسطول شركتك");
      }
      // Delete the database row first: the trigger refuses deletion with active
      // reservations, preserving photos and video when the operation is blocked.
      try {
        await db.delete(schema.cars).where(eq(schema.cars.id, args.carId));
      } catch (error) { rethrowBookingError(error); }
      for (const key of [existing.imageBlobKey, existing.videoBlobKey, existing.videoPosterBlobKey]) {
        if (key) await ctx.blobs.delete(key).catch(() => {});
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---------- car video (paid plan, chunked upload with progress) ----------
  startVideoUpload: defineAction({
    description:
      "Starts a chunked video upload for a car. Paid plan only; validates MP4/MOV, size and duration limits from platform settings.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      carId: z.number().int().positive(),
      mimeType: z.string().trim().max(60),
      sizeBytes: z.number().int().min(1),
      durationSeconds: z.number().min(0).max(3600).default(0),
      totalChunks: z.number().int().min(1).max(500),
    }),
    response: z.object({ uploadId: z.string(), chunkBytes: z.number() }),
    async handler(ctx, args) {
      const company = await resolveCompany(ctx, args, args.companyId);
      const settings = await getSettings(ctx);
      if (planOf(company) !== "paid") {
        throw new Error(
          `إضافة فيديو للسيارة متاحة في الباقة المدفوعة فقط (${settings.subscriptionFee} ${settings.subscriptionCurrency || "DZD"} / ${settings.subscriptionDays} يوماً). اشترك الآن لتفعيل الفيديو وسيارات بلا حد.`,
        );
      }
      if (args.mimeType !== "video/mp4" && args.mimeType !== "video/quicktime") {
        throw new Error("الفيديو يجب أن يكون بصيغة MP4 أو MOV");
      }
      if (args.sizeBytes > settings.videoMaxBytes) {
        throw new Error(
          `حجم الفيديو أكبر من الحد المسموح (${Math.round(settings.videoMaxBytes / 1024 / 1024)} ميغابايت)`,
        );
      }
      if (args.durationSeconds > settings.videoMaxSeconds) {
        throw new Error(`مدة الفيديو أطول من الحد المسموح (${settings.videoMaxSeconds} ثانية)`);
      }
      const expectedChunks = Math.ceil(args.sizeBytes / VIDEO_CHUNK_BYTES);
      if (args.totalChunks !== expectedChunks) {
        throw new Error("بيانات رفع الفيديو غير متطابقة، أعد المحاولة");
      }
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.cars).where(eq(schema.cars.id, args.carId));
      const car = rows[0];
      if (!car || (car.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("السيارة غير موجودة في أسطول شركتك");
      }
      const uploadId = crypto.randomUUID();
      await db.insert(schema.videoUploads).values({
        id: uploadId,
        companyId: car.companyId,
        carId: car.id,
        mimeType: args.mimeType,
        sizeBytes: args.sizeBytes,
        durationSeconds: Math.round(args.durationSeconds),
        totalChunks: args.totalChunks,
      });
      return { uploadId, chunkBytes: VIDEO_CHUNK_BYTES };
    },
  }),

  uploadVideoChunk: defineAction({
    description: "Uploads one 2MB chunk of a car video started with startVideoUpload.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      uploadId: z.string().trim().min(10).max(80),
      chunkIndex: z.number().int().min(0).max(500),
      dataBase64: z.string().max(3000000),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      const uploads = await db
        .select()
        .from(schema.videoUploads)
        .where(eq(schema.videoUploads.id, args.uploadId));
      const upload = uploads[0];
      if (!upload || (upload.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("جلسة رفع الفيديو غير موجودة أو انتهت، أعد الرفع");
      }
      if (args.chunkIndex >= upload.totalChunks) throw new Error("رقم جزء الفيديو غير صحيح");
      const bytes = decodeBase64(args.dataBase64);
      if (bytes.length === 0 || bytes.length > VIDEO_CHUNK_BYTES) {
        throw new Error("حجم جزء الفيديو غير صحيح");
      }
      await db
        .delete(schema.videoChunks)
        .where(
          and(
            eq(schema.videoChunks.uploadId, args.uploadId),
            eq(schema.videoChunks.chunkIndex, args.chunkIndex),
          ),
        );
      await db.insert(schema.videoChunks).values({
        uploadId: args.uploadId,
        chunkIndex: args.chunkIndex,
        data: bytes as unknown as (typeof schema.videoChunks.$inferInsert)["data"],
      });
      return { ok: true };
    },
  }),

  finishVideoUpload: defineAction({
    description:
      "Assembles uploaded video chunks, re-validates size and real duration server-side, stores the video and its poster on the car (replacing any previous video).",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      uploadId: z.string().trim().min(10).max(80),
      poster: imageInputSchema,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const settings = await getSettings(ctx);
      if (planOf(company) !== "paid" && !isAdmin(ctx)) {
        throw new Error("إضافة فيديو للسيارة متاحة في الباقة المدفوعة فقط. اشترك الآن لتفعيلها.");
      }
      const db = ctx.db<typeof schema>();
      const uploads = await db
        .select()
        .from(schema.videoUploads)
        .where(eq(schema.videoUploads.id, args.uploadId));
      const upload = uploads[0];
      if (!upload || (upload.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("جلسة رفع الفيديو غير موجودة أو انتهت، أعد الرفع");
      }
      const chunks = await db
        .select()
        .from(schema.videoChunks)
        .where(eq(schema.videoChunks.uploadId, args.uploadId))
        .orderBy(asc(schema.videoChunks.chunkIndex));
      if (chunks.length !== upload.totalChunks) {
        throw new Error("لم يكتمل رفع الفيديو بعد، أعد المحاولة");
      }
      const total = chunks.reduce((sum, c) => sum + c.data.length, 0);
      if (total !== upload.sizeBytes || total > settings.videoMaxBytes) {
        throw new Error(
          `حجم الفيديو غير مطابق أو أكبر من الحد المسموح (${Math.round(settings.videoMaxBytes / 1024 / 1024)} ميغابايت)`,
        );
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(new Uint8Array(chunk.data), offset);
        offset += chunk.data.length;
      }
      const realDuration = videoDurationFromBytes(bytes);
      const duration = realDuration ?? upload.durationSeconds;
      if (duration > settings.videoMaxSeconds + 0.5) {
        throw new Error(`مدة الفيديو أطول من الحد المسموح (${settings.videoMaxSeconds} ثانية)`);
      }
      const carRows = await db.select().from(schema.cars).where(eq(schema.cars.id, upload.carId));
      const car = carRows[0];
      if (!car) throw new Error("السيارة غير موجودة");
      const ext = upload.mimeType === "video/quicktime" ? "mov" : "mp4";
      const videoKey = `cars-video/${crypto.randomUUID()}.${ext}`;
      await ctx.blobs.put(videoKey, bytes, { contentType: upload.mimeType });
      let posterKey: string | null = null;
      try {
        posterKey = await storeImage(ctx, args.poster, settings, "paid", "cars-video-poster");
      } catch {
        posterKey = null; // poster is optional; car image is used instead
      }
      for (const key of [car.videoBlobKey, car.videoPosterBlobKey]) {
        if (key) await ctx.blobs.delete(key).catch(() => {});
      }
      await db
        .update(schema.cars)
        .set({
          videoBlobKey: videoKey,
          videoPosterBlobKey: posterKey,
          videoMimeType: upload.mimeType,
          videoDurationSeconds: Math.round(duration),
          videoSizeBytes: total,
        })
        .where(eq(schema.cars.id, car.id));
      await db.delete(schema.videoChunks).where(eq(schema.videoChunks.uploadId, args.uploadId));
      await db.delete(schema.videoUploads).where(eq(schema.videoUploads.id, args.uploadId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  cancelVideoUpload: defineAction({
    description: "Cancels an in-progress chunked video upload and deletes its chunks.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      uploadId: z.string().trim().min(10).max(80),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      const uploads = await db
        .select()
        .from(schema.videoUploads)
        .where(eq(schema.videoUploads.id, args.uploadId));
      const upload = uploads[0];
      if (upload && (upload.companyId === company.id || isAdmin(ctx))) {
        await db.delete(schema.videoChunks).where(eq(schema.videoChunks.uploadId, args.uploadId));
        await db.delete(schema.videoUploads).where(eq(schema.videoUploads.id, args.uploadId));
      }
      return { ok: true };
    },
  }),

  deleteCarVideo: defineAction({
    description: "Removes the video (and poster) from one of the logged-in company's cars.",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      carId: z.number().int().positive(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const company = await resolveCompany(ctx, args, args.companyId);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.cars).where(eq(schema.cars.id, args.carId));
      const car = rows[0];
      if (!car || (car.companyId !== company.id && !isAdmin(ctx))) {
        throw new Error("السيارة غير موجودة في أسطول شركتك");
      }
      for (const key of [car.videoBlobKey, car.videoPosterBlobKey]) {
        if (key) await ctx.blobs.delete(key).catch(() => {});
      }
      await db
        .update(schema.cars)
        .set({
          videoBlobKey: null,
          videoPosterBlobKey: null,
          videoMimeType: "",
          videoDurationSeconds: 0,
          videoSizeBytes: 0,
        })
        .where(eq(schema.cars.id, car.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getBookingStatus: defineAction({
    description: "Guest-only booking status using the unguessable tracking code provided at reservation. No phone, email, or personal information is returned.",
    request: z.object({ trackingCode: z.string().trim().length(73) }),
    response: z.object({ booking: z.object({ id: z.number(), carName: z.string(), companyName: z.string(), status: bookingStatusEnum }).nullable() }),
    async handler(ctx, args) {
      if (!/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/i.test(args.trackingCode)) return { booking: null };
      const hash = await hashPassword(args.trackingCode.toLowerCase(), "booking-tracking-v1");
      const [booking] = await ctx.db<typeof schema>().select({
        id: schema.bookings.id, carName: schema.bookings.carName, companyName: schema.bookings.companyName, status: schema.bookings.status,
      }).from(schema.bookings).where(eq(schema.bookings.trackingHash, hash));
      return { booking: booking ?? null };
    },
  }),

  createBooking: defineAction({
    description:
      "Creates a guest booking request for a car (name + phone/WhatsApp, optional email — no account needed); total, delivery fee and first-booking discount are computed on the server.",
    request: z.object({
      carId: z.number().int().positive(),
      customerName: z.string().trim().min(2, "اكتب اسمك الكامل").max(100),
      phone: phoneField,
      customerEmail: z
        .string()
        .trim()
        .max(120)
        .regex(/^([^\s@]+@[^\s@]+\.[^\s@]+)?$/, "اكتب بريداً إلكترونياً صحيحاً أو اتركه فارغاً")
        .default(""),
      pickupType: pickupEnum.default("city"),
      pickupLocation: z.string().trim().max(200).default(""),
      pickupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "اختر تاريخ الاستلام"),
      pickupTime: z.string().regex(/^\d{2}:\d{2}$/).default("10:00"),
      returnDate: z
        .string()
        .regex(/^(\d{4}-\d{2}-\d{2})?$/, "اختر تاريخ الإرجاع")
        .default(""),
      returnTime: z
        .string()
        .regex(/^(\d{2}:\d{2})?$/)
        .default(""),
      returnLocation: z.string().trim().max(200).default(""),
      days: z.number().int().min(1).max(90).default(1),
      notes: z.string().trim().max(600).default(""),
    }),
    response: z.object({ booking: bookingSchema, trackingCode: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const guestName = args.customerName.trim();
      const guestPhone = normalizePhone(args.phone);
      if (guestPhone.replace(/\D/g, "").length < 7) {
        throw new Error("اكتب رقم هاتف أو واتساب صحيحاً مع رمز البلد");
      }
      const carRows = await db.select().from(schema.cars).where(eq(schema.cars.id, args.carId));
      const car = carRows[0];
      if (!car) throw new Error("السيارة غير موجودة");
      if (!car.available) throw new Error("هذه السيارة غير متاحة حالياً");
      const companyRows = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, car.companyId));
      const company = companyRows[0];
      if (!company || !companyPublic(company)) {
        throw new Error("هذه الشركة غير متاحة للحجز حالياً");
      }
      if (!dateOnly(args.pickupDate) || !clockTime(args.pickupTime)) throw new Error("اختر تاريخ وساعة استلام صحيحين");
      const returnDate = args.returnDate || addDays(args.pickupDate, args.days);
      const returnTime = args.returnTime || args.pickupTime;
      const period = { pickupDate: args.pickupDate, pickupTime: args.pickupTime, returnDate, returnTime };
      const { days } = checkedRange(period);
      // Pickup cannot be in the past (one day of timezone slack).
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      if (args.pickupDate < yesterday) {
        throw new Error("تاريخ الاستلام في الماضي، اختر تاريخاً قادماً");
      }
      if (await hasConfirmedOverlap(ctx, car.id, period)) {
        throw new Error("السيارة محجوزة في هذه الفترة. اختر تواريخ أخرى أو سيارة أخرى.");
      }
      const settings = await getSettings(ctx);
      const prior = await db
        .select()
        .from(schema.bookings)
        .where(ne(schema.bookings.status, "cancelled"));
      const mine = prior.filter((b) => phonesMatch(b.phone, guestPhone));
      // Anti-abuse: cap booking requests per phone number per day, and
      // refuse an identical pending request for the same car and date.
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
      if (mine.filter((b) => b.createdAt.getTime() > dayAgo).length >= 5) {
        throw new Error("أرسلت طلبات حجز كثيرة اليوم بهذا الرقم. تواصل مع الشركة مباشرة أو حاول غداً.");
      }
      if (
        mine.some(
          (b) => b.carId === car.id && b.pickupDate === args.pickupDate && b.status === "pending",
        )
      ) {
        throw new Error("عندك طلب حجز معلّق لهذه السيارة في نفس التاريخ. الشركة ستتواصل معك لتأكيده.");
      }
      const hasPrior = mine.length > 0;
      const discountPercent = hasPrior ? 0 : settings.firstBookingDiscountPercent;
      const subtotal = car.dailyPrice * days;
      const discountAmount = Math.round((subtotal * discountPercent) / 100);
      const deliveryFee =
        args.pickupType === "city" || car.freeDelivery ? 0 : company.deliveryFee;
      const total = subtotal - discountAmount + deliveryFee;
      const trackingCode = crypto.randomUUID() + "." + crypto.randomUUID();
      const trackingHash = await hashPassword(trackingCode, "booking-tracking-v1");
      const [inserted] = await db
        .insert(schema.bookings)
        .values({
          carId: car.id,
          companyId: company.id,
          customerId: null,
          trackingHash,
          carName: car.name,
          companyName: company.name,
          customerName: guestName,
          phone: guestPhone,
          customerEmail: args.customerEmail.trim(),
          pickupType: args.pickupType,
          pickupLocation: args.pickupLocation,
          pickupDate: args.pickupDate,
          pickupTime: args.pickupTime,
          returnDate,
          returnLocation: args.returnLocation,
          returnTime,
          days,
          dailyPrice: car.dailyPrice,
          subtotal,
          deliveryFee,
          discountPercent,
          discountAmount,
          total,
          currency: company.currency,
          depositAmount: company.depositAmount,
          status: "pending",
          notes: args.notes,
        })
        .returning().catch(rethrowBookingError);
      if (!inserted) throw new Error("تعذر إرسال طلب الحجز");
      ctx.invalidateQueries();
      return { booking: toBooking(inserted), trackingCode };
    },
  }),

  updateBookingStatus: defineAction({
    description: "Confirms, cancels or completes a booking (owning company or platform admin).",
    request: credentialsSchema.extend({
      companyId: z.number().int().positive().optional(),
      bookingId: z.number().int().positive(),
      status: bookingStatusEnum,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.id, args.bookingId));
      const booking = rows[0];
      if (!booking) throw new Error("الحجز غير موجود");
      if (!isAdmin(ctx)) {
        const company = await authenticateCompany(ctx, args);
        if (booking.companyId !== company.id) throw new Error("هذا الحجز ليس لشركتك");
      }
      const allowed = {
        pending: ["confirmed", "cancelled"],
        confirmed: ["completed", "cancelled"],
        cancelled: [],
        completed: [],
      }[booking.status] as string[];
      if (!allowed.includes(args.status)) throw new Error("لا يمكن تغيير حالة هذا الحجز بهذا الشكل");
      if (
        args.status === "confirmed" &&
        (await hasConfirmedOverlap(ctx, booking.carId, booking, booking.id))
      ) {
        throw new Error("يوجد حجز مؤكد آخر لهذه السيارة في نفس الفترة");
      }
      const changed = await db.update(schema.bookings)
        .set({ status: args.status })
        .where(and(eq(schema.bookings.id, args.bookingId), eq(schema.bookings.status, booking.status)))
        .returning().catch(rethrowBookingError);
      if (changed.length !== 1) throw new Error("تغيرت حالة الحجز، حدّث الصفحة وحاول من جديد");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteBooking: defineAction({
    description: "Admin only: deletes a pending/cancelled booking with no review; preserves completed rental history.",
    request: credentialsSchema.extend({
      bookingId: z.number().int().positive(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.id, args.bookingId));
      const booking = rows[0];
      if (!booking) throw new Error("الحجز غير موجود");
      const reviews = await db.select({id: schema.reviews.id}).from(schema.reviews).where(eq(schema.reviews.bookingId, args.bookingId));
      if (reviews.length || !["pending", "cancelled"].includes(booking.status)) {
        throw new Error("لا يمكن حذف حجز مؤكد أو مكتمل أو مرتبط بتقييم");
      }
      const deleted = await db.delete(schema.bookings)
        .where(and(eq(schema.bookings.id,args.bookingId), eq(schema.bookings.status,booking.status)))
        .returning();
      if (deleted.length !== 1) throw new Error("تغيرت حالة الحجز، حدّث الصفحة وحاول من جديد");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  lookupRating: defineAction({
    description:
      "Checks a completed booking (reference + phone used) so the customer can rate the car and company; returns the booking summary and any existing rating to edit.",
    request: z.object({
      bookingId: z.number().int().positive(),
      phone: phoneField,
    }),
    response: z.object({
      companyName: z.string(),
      carName: z.string(),
      existing: z
        .object({ stars: z.number(), comment: z.string() })
        .nullable(),
    }),
    async handler(ctx, args) {
      const booking = await verifyCompletedBooking(ctx, args.bookingId, args.phone);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.bookingId, booking.id));
      const existing = rows[0];
      return {
        companyName: booking.companyName,
        carName: booking.carName,
        existing: existing
          ? { stars: existing.stars, comment: existing.comment }
          : null,
      };
    },
  }),

  rateCompany: defineAction({
    description:
      "Rates the rented car (and, from the same rating, its company) 1-5 stars with an optional comment, tied to a completed booking verified by booking reference + phone. One rating per booking; rating again edits it. Returns the car's and the company's new averages and counts.",
    request: z.object({
      bookingId: z.number().int().positive(),
      phone: phoneField,
      stars: z.number().int().min(1, "اختر عدد النجوم").max(5),
      comment: z.string().trim().max(500).default(""),
    }),
    response: z.object({
      ok: z.literal(true),
      ratingAverage: z.number(),
      ratingCount: z.number(),
      carRatingAverage: z.number(),
      carRatingCount: z.number(),
    }),
    async handler(
      ctx,
      args,
    ): Promise<{
      ok: true;
      ratingAverage: number;
      ratingCount: number;
      carRatingAverage: number;
      carRatingCount: number;
    }> {
      const booking = await verifyCompletedBooking(ctx, args.bookingId, args.phone);
      const db = ctx.db<typeof schema>();
      const existingRows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.bookingId, booking.id));
      if (existingRows[0]) {
        // Same booking rating again edits the one rating (never double-counts,
        // and an admin-hidden review stays hidden).
        await db
          .update(schema.reviews)
          .set({ stars: args.stars, comment: args.comment, updatedAt: new Date() })
          .where(eq(schema.reviews.bookingId, booking.id));
      } else {
        await db.insert(schema.reviews).values({
          bookingId: booking.id,
          companyId: booking.companyId,
          carId: booking.carId,
          customerName: booking.customerName,
          stars: args.stars,
          comment: args.comment,
        });
      }
      const companyReviews = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.companyId, booking.companyId));
      const carStats = ratingStatsWhere(companyReviews, (r) => r.carId === booking.carId);
      ctx.invalidateQueries();
      return {
        ok: true,
        ...ratingStats(companyReviews, booking.companyId),
        carRatingAverage: carStats.ratingAverage,
        carRatingCount: carStats.ratingCount,
      };
    },
  }),

  adminModerateReview: defineAction({
    description: "Admin only: hides, shows again, or deletes a customer review.",
    request: z.object({
      reviewId: z.number().int().positive(),
      action: z.enum(["hide", "show", "delete"]),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      if (args.action === "delete") {
        await db.delete(schema.reviews).where(eq(schema.reviews.id, args.reviewId));
      } else {
        await db
          .update(schema.reviews)
          .set({ hidden: args.action === "hide", updatedAt: new Date() })
          .where(eq(schema.reviews.id, args.reviewId));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveSettings: defineAction({
    description:
      "Admin only: sets the platform brand name, WhatsApp support number, homepage stat thresholds, subscription price/currency/duration, payment instructions, first-booking discount, and all free/paid plan limits (car limit, image dimensions/size, video duration/size).",
    request: z.object({
      brandName: z.string().trim().min(1, "اكتب اسم المنصة").max(60).default("كراء كار"),
      brandLatin: z.string().trim().max(60).default("KRAA CAR"),
      supportWhatsapp: z
        .string()
        .trim()
        .max(30)
        .regex(/^(\+?[0-9][0-9\s()-]*)?$/, "اكتب رقم واتساب صحيحاً مع رمز البلد")
        .default(""),
      statsMinCompanies: z.number().int().min(0).max(100000).default(10),
      statsMinCars: z.number().int().min(0).max(100000).default(20),
      statsMinCities: z.number().int().min(0).max(100000).default(5),
      exchangeRates: z
        .record(
          z.string().regex(/^[A-Z]{3}$/),
          z.number().positive().max(100000000),
        )
        .optional(),
      subscriptionFee: z.number().int().min(0).max(1000000),
      subscriptionCurrency: currencyCode.optional(),
      subscriptionDays: z.number().int().min(1).max(3650),
      paymentInstructions: z.string().trim().max(2000).default(""),
      firstBookingDiscountPercent: z.number().int().min(0).max(90).default(0),
      freeCarLimit: z.number().int().min(0).max(1000).default(PLAN_DEFAULTS.freeCarLimit),
      freeImageMaxDimension: z
        .number()
        .int()
        .min(100)
        .max(10000)
        .default(PLAN_DEFAULTS.freeImageMaxDimension),
      freeImageMaxBytes: z
        .number()
        .int()
        .min(10240)
        .max(100 * 1024 * 1024)
        .default(PLAN_DEFAULTS.freeImageMaxBytes),
      paidImageMaxDimension: z
        .number()
        .int()
        .min(100)
        .max(20000)
        .default(PLAN_DEFAULTS.paidImageMaxDimension),
      paidImageMaxBytes: z
        .number()
        .int()
        .min(10240)
        .max(100 * 1024 * 1024)
        .default(PLAN_DEFAULTS.paidImageMaxBytes),
      videoMaxSeconds: z.number().int().min(1).max(3600).default(PLAN_DEFAULTS.videoMaxSeconds),
      videoMaxBytes: z
        .number()
        .int()
        .min(1024 * 1024)
        .max(1024 * 1024 * 1024)
        .default(PLAN_DEFAULTS.videoMaxBytes),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const current = await getSettings(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.platformSettings)
        .set({
          ...args,
          exchangeRates: JSON.stringify(
            parseExchangeRates(JSON.stringify(args.exchangeRates ?? {})),
          ),
          supportWhatsapp: normalizePhone(args.supportWhatsapp),
          // Never store an empty currency: the price must always show one.
          subscriptionCurrency:
            args.subscriptionCurrency || current.subscriptionCurrency || "DZD",
          updatedAt: new Date(),
        })
        .where(eq(schema.platformSettings.id, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSetCompanyVerification: defineAction({
    description: "Admin confirms that the supplied business identity/reference was independently checked, or withdraws verification. Does not change publication status.",
    request: z.object({ companyId: z.number().int().positive(), businessRegistration: z.string().trim().max(100), verified: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id,args.companyId));
      if (!c) throw new Error("الشركة غير موجودة");
      if (args.verified && (c.status !== "approved" || !c.businessRegistration || !c.ownerName || !c.country || !c.pickupAddress || c.businessRegistration !== args.businessRegistration)) {
        throw new Error("يلزم اعتماد الشركة وإكمال الهوية والسجل التجاري وعنوان الاستلام قبل التوثيق");
      }
      const changed = await db.update(schema.companies).set({verifiedAt: args.verified ? new Date() : null}).where(and(
        eq(schema.companies.id,c.id),eq(schema.companies.businessRegistration,c.businessRegistration),
        eq(schema.companies.name,c.name),eq(schema.companies.ownerName,c.ownerName),
        eq(schema.companies.country,c.country),eq(schema.companies.city,c.city),
        eq(schema.companies.pickupAddress,c.pickupAddress),eq(schema.companies.status,c.status),
      )).returning();
      if (changed.length !== 1) throw new Error("تغيرت بيانات الشركة، حدّث الصفحة وحاول من جديد");
      ctx.invalidateQueries();
      return {ok:true};
    },
  }),

  adminSetCompanyStatus: defineAction({
    description:
      "Admin only: approves a company on the free plan, activates/extends its paid subscription, ends the paid subscription (back to free, nothing deleted), rejects or suspends it.",
    request: z.object({
      companyId: z.number().int().positive(),
      action: z.enum(["approve", "reject", "suspend", "extend", "expire"]),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, args.companyId));
      const company = rows[0];
      if (!company) throw new Error("الشركة غير موجودة");
      const settings = await getSettings(ctx);
      if (args.action === "extend") {
        const base =
          company.subscriptionExpiresAt &&
          company.subscriptionExpiresAt.getTime() > Date.now()
            ? company.subscriptionExpiresAt.getTime()
            : Date.now();
        const expires = new Date(base + settings.subscriptionDays * 24 * 60 * 60 * 1000);
        await db
          .update(schema.companies)
          .set({ status: "approved", subscriptionExpiresAt: expires })
          .where(eq(schema.companies.id, company.id));
      } else if (args.action === "approve") {
        await db
          .update(schema.companies)
          .set({ status: "approved" })
          .where(eq(schema.companies.id, company.id));
      } else if (args.action === "expire") {
        // Back to free plan: cars stay published, videos hidden until renewal.
        await db
          .update(schema.companies)
          .set({ status: "approved", subscriptionExpiresAt: new Date(Date.now() - 1000) })
          .where(eq(schema.companies.id, company.id));
      } else if (args.action === "reject") {
        await db
          .update(schema.companies)
          .set({ status: "rejected" })
          .where(eq(schema.companies.id, company.id));
      } else {
        await db
          .update(schema.companies)
          .set({ status: "suspended" })
          .where(eq(schema.companies.id, company.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminDeleteCompany: defineAction({
    description: "Admin only: permanently deletes a company with its cars, videos and bookings.",
    request: z.object({ companyId: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireAdmin(ctx);
      const db = ctx.db<typeof schema>();
      const companyCars = await db
        .select()
        .from(schema.cars)
        .where(eq(schema.cars.companyId, args.companyId));
      for (const car of companyCars) {
        for (const key of [car.imageBlobKey, car.videoBlobKey, car.videoPosterBlobKey]) {
          if (key) await ctx.blobs.delete(key).catch(() => {});
        }
      }
      await db.delete(schema.reviews).where(eq(schema.reviews.companyId, args.companyId));
      await db.delete(schema.reports).where(eq(schema.reports.companyId, args.companyId));
      await db.delete(schema.bookings).where(eq(schema.bookings.companyId, args.companyId));
      await db.delete(schema.cars).where(eq(schema.cars.companyId, args.companyId));
      await db
        .delete(schema.sessions)
        .where(
          and(
            eq(schema.sessions.accountType, "company"),
            eq(schema.sessions.accountId, args.companyId),
          ),
        );
      await db.delete(schema.companies).where(eq(schema.companies.id, args.companyId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;

