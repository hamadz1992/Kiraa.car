import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bytesToBase64, fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  BadgeCheck,
  Banknote,
  Building2,
  CalendarCheck,
  CalendarDays,
  Car,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Crown,
  Eye,
  EyeOff,
  FileText,
  Cog,
  Fuel,
  Gauge,
  Globe,
  Home,
  Hotel, LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Luggage,
  MapPin,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plane,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  Star,
  Store,
  Trash2,
  Truck,
  UserPlus,
  Video,
  Users,
  Wallet,
  X,
  XCircle
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import heroCars from "./assets/hero-cars.webp";
import { InstallBanner } from "./install";
import { api, type ApiResponse } from "./api";
import {
  countryName,
  currencyCodes,
  currencyName,
  defaultCurrencyForCountry,
  detectLang,
  dialCodeForCountry,
  getLang,
  isRtl,
  LANGS,
  locale,
  money,
  num,
  setLang as setCurrentLang,
  sortedCountries,
  t,
  translateServerError,
  type Lang,
} from "./i18n";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type CarT = State["cars"][number];
type CompanyT = State["companies"][number];
type AdminCompanyT = State["adminCompanies"][number];
type BookingT = State["adminBookings"][number];
type ReviewT = State["reviews"][number];
type Dashboard = ApiResponse<typeof api, "companyDashboard">;

type PickupType = "airport" | "city" | "hotel" | "delivery";
type Tab = "home" | "companies" | "company" | "admin";

const CATEGORIES: Record<string, string> = {
  economy: "اقتصادية",
  compact: "مدمجة",
  suv: "دفع رباعي SUV",
  luxury: "فاخرة",
  van: "عائلية / فان",
  pickup: "بيك أب",
};
const FUELS: Record<string, string> = {
  petrol: "بنزين",
  diesel: "ديزل",
  hybrid: "هجينة",
  electric: "كهربائية",
};
const PICKUPS: { value: PickupType; label: string; icon: ReactNode; hint: string }[] = [
  { value: "airport", label: "المطار", icon: <Plane size={18} />, hint: "اسم المطار أو رقم الرحلة" },
  { value: "city", label: "داخل المدينة", icon: <Building2 size={18} />, hint: "الحي أو العنوان" },
  { value: "hotel", label: "فندق", icon: <Hotel size={18} />, hint: "اسم الفندق" },
  { value: "delivery", label: "توصيل لموقعي", icon: <MapPin size={18} />, hint: "عنوان التوصيل" },
];
const BOOKING_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "بانتظار التأكيد", cls: "bg-amber-100 text-amber-800" },
  confirmed: { label: "مؤكد", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "ملغي", cls: "bg-red-100 text-red-700" },
  completed: { label: "مكتمل", cls: "bg-blue-100 text-blue-800" },
};
const COMPANY_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "بانتظار الموافقة", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "معتمدة", cls: "bg-green-100 text-green-800" },
  rejected: { label: "مرفوضة", cls: "bg-red-100 text-red-700" },
  suspended: { label: "موقوفة", cls: "bg-red-100 text-red-700" },
};

function fmtDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat(locale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}
function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}
function todayPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function addDaysStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function daysBetween(from: string, to: string): number {
  const diff = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000,
  );
  return Number.isFinite(diff) ? diff : 0;
}
function waLink(phone: string, text?: string): string {
  // Numbers are stored internationally (+<calling code><number>); wa.me
  // wants the digits only, with no country assumed.
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
function errMsg(e: unknown): string {
  return e instanceof Error
    ? translateServerError(e.message)
    : t("حدث خطأ، حاول مرة أخرى");
}
function pickupLabel(v: string): string {
  const label = PICKUPS.find((p) => p.value === v)?.label;
  return label ? t(label) : v;
}
function mb(bytes: number): string {
  return bytes >= 1024 * 1024
    ? t("{0} ميغابايت", Math.round((bytes / 1024 / 1024) * 10) / 10)
    : t("{0} كيلوبايت", Math.round(bytes / 1024));
}

/** Resize/compress an image in the browser to the plan limits (aspect preserved). */
async function processImage(file: File, maxDimension: number, maxBytes: number): Promise<File> {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) break;
    ctx2d.fillStyle = "#ffffff";
    ctx2d.fillRect(0, 0, width, height);
    ctx2d.drawImage(bitmap, 0, 0, width, height);
    for (const quality of [0.85, 0.72, 0.6, 0.48]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size <= maxBytes) {
        return new File([blob], "car.jpg", { type: "image/jpeg" });
      }
    }
    scale *= 0.8;
  }
  throw new Error(t("تعذر تصغير الصورة إلى حد باقتك، جرّب صورة أخرى"));
}


/** Read a video file's duration and capture a poster frame, in the browser. */
function videoMeta(file: File): Promise<{ duration: number; poster: File | null }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error(t("تعذر قراءة الفيديو، تأكد أنه MP4 أو MOV سليم")));
    };
    video.onerror = fail;
    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = Math.min(0.5, duration / 2 || 0);
      video.onseeked = () => {
        try {
          const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight, 1));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(url);
              resolve({
                duration,
                poster: blob ? new File([blob], "poster.jpg", { type: "image/jpeg" }) : null,
              });
            },
            "image/jpeg",
            0.8,
          );
        } catch {
          URL.revokeObjectURL(url);
          resolve({ duration, poster: null });
        }
      };
    };
  });
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelCls = "mb-1 block text-sm font-bold text-[var(--text)]";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-base font-extrabold text-[var(--on-accent)] disabled:opacity-50";
const navyBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--navy)] px-5 py-3 text-base font-extrabold text-[var(--on-navy)] disabled:opacity-50";
const ghostBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-50";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className={labelCls}>{label}</span>
      {children}
    </div>
  );
}

/** "City · Country" in the current language; either part may be empty. */
function locationLabel(city: string, country: string): string {
  return [city, country ? countryName(country) : ""].filter(Boolean).join(" · ");
}

function LanguageSwitcher({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1">
      <Globe size={18} className="text-[var(--dim)]" aria-hidden />
      <select
        aria-label={t("اللغة")}
        className="min-h-9 w-[4.7rem] bg-transparent text-[13px] font-extrabold text-[var(--text)] outline-none sm:w-auto sm:text-sm"
        value={lang}
        onChange={(e) => onChange(e.target.value as Lang)}
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function CountrySelect({
  value,
  onChange,
  ariaLabel,
  emptyLabel,
}: {
  value: string;
  onChange: (code: string) => void;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      className={inputCls}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{emptyLabel ?? t("اختر البلد")}</option>
      {sortedCountries().map((c) => (
        <option key={c.code} value={c.code}>
          {countryName(c.code)}
        </option>
      ))}
    </select>
  );
}

function CurrencySelect({
  value,
  onChange,
  ariaLabel,
  emptyLabel,
}: {
  value: string;
  onChange: (code: string) => void;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  const codes = [...currencyCodes()].sort((a, b) =>
    currencyName(a).localeCompare(currencyName(b), locale()),
  );
  return (
    <select
      aria-label={ariaLabel}
      className={inputCls}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{emptyLabel ?? t("اختر العملة")}</option>
      {codes.map((code) => (
        <option key={code} value={code}>
          {code} — {currencyName(code)}
        </option>
      ))}
    </select>
  );
}

/** Free-text city with suggestions from cities already on the platform. */
function CityField({
  value,
  onChange,
  ariaLabel,
  suggestions,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
  suggestions: string[];
  placeholder?: string;
}) {
  const listId = useRef(`cities-${Math.random().toString(36).slice(2, 9)}`).current;
  return (
    <>
      <input
        aria-label={ariaLabel}
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        list={suggestions.length ? listId : undefined}
        autoComplete="address-level2"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
      )}
    </>
  );
}

/**
 * International phone: a calling-code selector (by country) plus the local
 * number. The stored value is always +<calling code><number>.
 */
function PhoneField({
  label,
  value,
  onChange,
  ariaLabel,
  defaultCountry,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
  defaultCountry?: string;
  placeholder?: string;
}) {
  const [country, setCountry] = useState<string>(() => {
    if (value.startsWith("+")) {
      const digits = value.slice(1);
      const match = sortedCountries()
        .filter((c) => c.dial && digits.startsWith(c.dial))
        .sort((a, b) => b.dial.length - a.dial.length)[0];
      if (match) return match.code;
    }
    return defaultCountry || "DZ";
  });
  const [number, setNumber] = useState<string>(() => {
    if (value.startsWith("+")) {
      const dial = dialCodeForCountry(country);
      const digits = value.replace(/\D/g, "");
      return dial && digits.startsWith(dial) ? digits.slice(dial.length) : digits;
    }
    return value.replace(/^0+/, "");
  });

  // Follow the company's chosen country while the number is still empty.
  useEffect(() => {
    if (defaultCountry && !number) setCountry(defaultCountry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultCountry]);

  function emit(nextCountry: string, nextNumber: string) {
    const digits = nextNumber.replace(/\D/g, "").replace(/^0+/, "");
    const dial = dialCodeForCountry(nextCountry);
    onChange(digits ? (dial ? `+${dial}${digits}` : digits) : "");
  }

  return (
    <Field label={label}>
      <div className="flex gap-2" dir="ltr">
        <select
          aria-label={t("رمز البلد")}
          className="w-36 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]"
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            emit(e.target.value, number);
          }}
        >
          <option value="">+</option>
          {sortedCountries().map((c) => (
            <option key={c.code} value={c.code}>
              +{c.dial} {countryName(c.code)}
            </option>
          ))}
        </select>
        <input
          aria-label={ariaLabel}
          className={`${inputCls} min-w-0 flex-1`}
          inputMode="tel"
          autoComplete="tel-national"
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            emit(country, e.target.value);
          }}
          placeholder={placeholder ?? t("رقم الهاتف بدون رمز البلد")}
        />
      </div>
    </Field>
  );
}

function Notice({ kind, children }: { kind: "error" | "success" | "info"; children: ReactNode }) {
  const cls =
    kind === "error"
      ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800"
      : kind === "success"
        ? "bg-green-50 text-green-800 border-green-200 dark:bg-green-950/60 dark:text-green-200 dark:border-green-800"
        : "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-100 dark:border-amber-800";
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm font-semibold ${cls}`}>
      {children}
    </div>
  );
}

function Badge({ children, tone = "dim" }: { children: ReactNode; tone?: "dim" | "green" | "amber" | "red" }) {
  const cls =
    tone === "green"
      ? "bg-green-100 text-green-800"
      : tone === "amber"
        ? "bg-amber-100 text-amber-800"
        : tone === "red"
          ? "bg-red-100 text-red-700"
          : "bg-[var(--surface-alt)] text-[var(--dim)]";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>
      {children}
    </span>
  );
}

function Spec({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--dim)]">
      <span className="text-[var(--text)]">{icon}</span>
      {text}
    </span>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <div className="relative">
        <input
          aria-label={label}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          className={`${inputCls} pe-12`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <button
          type="button"
          aria-label={show ? t("إخفاء كلمة السر") : t("إظهار كلمة السر")}
          className="absolute end-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--dim)]"
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
    </Field>
  );
}

function PlanBadge({ plan }: { plan: "free" | "paid" }) {
  return plan === "paid" ? (
    <Badge tone="amber">
      <Crown size={14} /> {" "}{t("الباقة المدفوعة")}{" "}</Badge>
  ) : (
    <Badge>{t("الباقة المجانية")}</Badge>
  );
}

function CarSpecs({ car }: { car: CarT }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      <Spec icon={<Cog size={16} />} text={car.transmission === "automatic" ? t("أوتوماتيك") : t("يدوي")} />
      <Spec icon={<Users size={16} />} text={t("{0} مقاعد", car.seats)} />
      <Spec icon={<Luggage size={16} />} text={t("{0} حقائب", car.bags)} />
      <Spec icon={<Fuel size={16} />} text={t(FUELS[car.fuel] ?? car.fuel)} />
      {car.ac && <Spec icon={<Snowflake size={16} />} text={t("مكيف")} />}
      {car.year && <Spec icon={<CalendarDays size={16} />} text={String(car.year)} />}
    </div>
  );
}

function DaysStepper({
  days,
  setDays,
  label,
}: {
  days: number;
  setDays: (d: number) => void;
  label: string;
}) {
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t("إنقاص أيام الكراء")}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          onClick={() => setDays(Math.max(1, days - 1))}
        >
          <Minus size={18} />
        </button>
        <div className="min-w-20 text-center text-lg font-extrabold text-[var(--text)]">
          {days} {days === 1 ? t("يوم") : days === 2 ? t("يومان") : t("أيام")}
        </div>
        <button
          type="button"
          aria-label={t("زيادة أيام الكراء")}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          onClick={() => setDays(Math.min(90, days + 1))}
        >
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

interface SearchParams {
  pickupType: PickupType;
  country: string;
  city: string;
  location: string;
  date: string;
  time: string;
  returnDate: string;
  returnTime: string;
  /** Empty = return to the same place as pickup. */
  returnLocation: string;
  days: number;
}

interface Creds {
  phone: string;
  password: string;
  token: string;
}

interface Session {
  token: string;
  // Only company owners log in; visitors browse and book as guests.
  accountType: "company";
  name: string;
  phone: string;
}

type Settings = State["settings"];

const MAJOR_CURRENCIES = [
  "DZD", "USD", "EUR", "GBP", "MAD", "TND", "SAR", "AED", "EGP", "TRY",
  "KWD", "QAR", "CAD", "CHF", "CNY", "JPY", "INR", "PKR", "NGN", "ZAR", "BRL",
];

/**
 * Approximate conversion through the admin-set rates (units per 1 USD).
 * Returns null when no display currency is chosen, it matches the original,
 * or a rate is missing — the original company price always stays visible.
 */
function converted(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>,
): string | null {
  if (!to || !from || from === to) return null;
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || !toRate) return null;
  const value = (amount / fromRate) * toRate;
  return `≈ ${money(Math.round(value), to)}`;
}

/** Value normalized for cross-currency sorting (USD equivalent). */
function sortValue(amount: number, currency: string, rates: Record<string, number>): number {
  const rate = rates[currency];
  return rate ? amount / rate : amount;
}

function DisplayCurrencySelect({
  value,
  onChange,
  rates,
}: {
  value: string;
  onChange: (code: string) => void;
  rates: Record<string, number>;
}) {
  // Only currencies with an exchange rate set can convert prices; the full
  // global currency list stays available for company/subscription currency.
  const rated = Object.keys(rates).filter((code) => (rates[code] ?? 0) > 0);
  const majors = MAJOR_CURRENCIES.filter((code) => rated.includes(code));
  const rest = rated
    .filter((code) => !MAJOR_CURRENCIES.includes(code))
    .sort((a, b) => currencyName(a).localeCompare(currencyName(b), locale()));
  const unavailable = value !== "" && !rated.includes(value) ? value : "";
  return (
    <Field label={t("عملة العرض")}>
      <select
        aria-label={t("عملة عرض الأسعار")}
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{t("عملة كل شركة الأصلية")}</option>
        {unavailable && (
          <option value={unavailable} disabled>
            {unavailable} — {currencyName(unavailable)} ({t("غير متاحة: لا سعر صرف مضبوط")})
          </option>
        )}
        {[...majors, ...rest].map((code) => (
          <option key={code} value={code}>
            {code} — {currencyName(code)}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Five-star display; filled stars follow the (rounded) value. */
function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[var(--accent)]"
      role="img"
      aria-label={t("التقييم {0} من 5 نجوم", value)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          className={n <= Math.round(value) ? "fill-current" : "text-[var(--border)]"}
        />
      ))}
    </span>
  );
}

function avgLabel(value: number): string {
  return new Intl.NumberFormat(locale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

/** "23 تقييمًا" / "تقييمان" / "5 تقييمات" in Arabic; plain count elsewhere. */
function ratingsCountLabel(count: number): string {
  if (getLang() !== "ar") return t("{0} تقييم", count);
  if (count === 1) return t("تقييم واحد");
  if (count === 2) return t("تقييمان");
  if (count <= 10) return t("{0} تقييمات", count);
  return t("{0} تقييمًا", count);
}

/**
 * Labeled rating summary for a car or a company: label + stars + average +
 * number of ratings, e.g. «تقييم السيارة: 4.8 ★ (23 تقييمًا)», or
 * «لا تقييمات بعد» when there are none.
 */
function RatingSummary({
  rating,
  label,
}: {
  rating: { ratingAverage: number; ratingCount: number } | undefined;
  label?: string;
}) {
  if (!rating || rating.ratingCount === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dim)]">
        {label && <span className="font-extrabold text-[var(--text)]">{label}</span>}
        <Star size={14} /> {t("لا تقييمات بعد")}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-[var(--text)]">
      {label && <span>{label}</span>}
      <Stars value={rating.ratingAverage} />
      {avgLabel(rating.ratingAverage)}
      <span className="font-semibold text-[var(--dim)]">
        ({ratingsCountLabel(rating.ratingCount)})
      </span>
    </span>
  );
}

/**
 * Rate the car (and, from the same stars, its company) after a completed
 * rental: booking reference + the phone used prove it (one rating per
 * booking, editable).
 */
function RateCompanyForm({ compact = false }: { compact?: boolean }) {
  const queryClient = useQueryClient();
  const [bookingRef, setBookingRef] = useState("");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<{ companyName: string; carName: string } | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const lookup = useMutation({
    mutationFn: () =>
      api.lookupRating({ bookingId: Number(bookingRef), phone: phone.trim() }),
    onSuccess: (res) => {
      setFound({ companyName: res.companyName, carName: res.carName });
      setStars(res.existing?.stars ?? 0);
      setComment(res.existing?.comment ?? "");
      setError("");
      setDone(
        res.existing
          ? t("عندك تقييم سابق لهذا الحجز — عدّله هنا وسيُحدَّث بدل إضافة تقييم جديد.")
          : "",
      );
    },
    onError: (e) => {
      setFound(null);
      setError(errMsg(e));
    },
  });
  const rate = useMutation({
    mutationFn: () =>
      api.rateCompany({
        bookingId: Number(bookingRef),
        phone: phone.trim(),
        stars,
        comment: comment.trim(),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      setError("");
      setDone(
        t(
          "شكراً! سُجّل تقييمك. متوسط تقييم السيارة الآن {0} ({1})، ومتوسط تقييم الشركة {2} ({3}).",
          avgLabel(res.carRatingAverage),
          ratingsCountLabel(res.carRatingCount),
          avgLabel(res.ratingAverage),
          ratingsCountLabel(res.ratingCount),
        ),
      );
    },
    onError: (e) => setError(errMsg(e)),
  });

  function check() {
    if (!/^\d+$/.test(bookingRef.trim()) || Number(bookingRef) < 1) {
      return setError(t("اكتب رقم الحجز الذي وصلك عند تأكيد الحجز، مثال: 12"));
    }
    if (phone.replace(/\D/g, "").length < 7) {
      return setError(t("اكتب رقم الهاتف الذي حجزت به مع رمز البلد"));
    }
    setError("");
    setDone("");
    lookup.mutate();
  }
  function submit() {
    if (stars < 1) return setError(t("اختر عدد النجوم من 1 إلى 5"));
    setError("");
    rate.mutate();
  }

  return (
    <div className="space-y-3">
      {!compact && (
        <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
          {t("أنهيت كراءك؟ قيّم السيارة برقم حجزك ورقم الهاتف الذي حجزت به — نجومك تُحتسب لهذه السيارة وللشركة معاً من نفس التقييم. التقييم متاح فقط بعد إتمام الكراء، وتقييم واحد لكل حجز.")}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("رقم الحجز *")}>
          <input
            {...FIELDS.rateCompany.bookingId}
            aria-label={t("رقم الحجز")}
            className={inputCls}
            inputMode="numeric"
            value={bookingRef}
            onChange={(e) => {
              setBookingRef(e.target.value.replace(/[^\d]/g, ""));
              setFound(null);
            }}
            placeholder={t("مثال: 12")}
            dir="ltr"
          />
        </Field>
        <PhoneField
          label={t("رقم الهاتف الذي حجزت به *")}
          ariaLabel={t("رقم الهاتف الذي حجزت به")}
          value={phone}
          onChange={(v) => {
            setPhone(v);
            setFound(null);
          }}
        />
      </div>
      {!found && (
        <button
          type="button"
          className={primaryBtn}
          disabled={lookup.isPending}
          onClick={check}
        >
          <Star size={18} /> {lookup.isPending ? t("جارٍ التحقق…") : t("تحقق من الحجز وقيّم")}
        </button>
      )}
      {found && (
        <div className="space-y-3 rounded-2xl bg-[var(--surface-alt)] p-4">
          <p className="text-sm font-extrabold text-[var(--text)]">
            {t("تقييمك لسيارة {0} — شركة {1}", found.carName, found.companyName)}
          </p>
          <p className="text-sm font-semibold text-[var(--dim)]">
            {t("نجومك تُحتسب لهذه السيارة وللشركة معاً من نفس التقييم.")}
          </p>
          <div className="flex items-center gap-1" role="radiogroup" aria-label={t("عدد النجوم")}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={t("{0} نجوم", n)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--accent)]"
                onClick={() => setStars(n)}
              >
                <Star size={30} className={n <= stars ? "fill-current" : "text-[var(--border)]"} />
              </button>
            ))}
            {stars > 0 && (
              <span className="text-sm font-extrabold text-[var(--text)]">
                {t("{0} من 5", stars)}
              </span>
            )}
          </div>
          <Field label={t("تعليقك (اختياري)")}>
            <textarea
              {...FIELDS.rateCompany.comment}
              aria-label={t("تعليق التقييم")}
              className={inputCls}
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t("كيف كانت السيارة والتعامل؟")}
            />
          </Field>
          <button
            type="button"
            className={primaryBtn}
            disabled={rate.isPending}
            onClick={submit}
          >
            <Star size={18} /> {rate.isPending ? t("جارٍ الإرسال…") : t("أرسل التقييم")}
          </button>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {done && <Notice kind="success">{done}</Notice>}
    </div>
  );
}

/** Recent visible reviews for one company (masked names). */
function CompanyReviews({ reviews }: { reviews: ReviewT[] }) {
  if (reviews.length === 0) {
    return (
      <p className="text-sm font-semibold text-[var(--dim)]">
        {t("لا آراء بعد لهذه الشركة — أول زبون يُتمّ كراءه يمكنه تقييمها هنا.")}
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {reviews.slice(0, 10).map((r) => (
        <li key={r.id} className="space-y-1 rounded-2xl bg-[var(--surface-alt)] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-[var(--text)]">{r.customerName}</span>
            <Stars value={r.stars} size={14} />
            <span className="text-xs font-semibold text-[var(--dim)]">
              {r.carName} · {fmtDateTime(r.createdAt)}
            </span>
          </div>
          {r.comment && (
            <p className="text-sm font-semibold leading-6 text-[var(--dim)]">{r.comment}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function CarCard({
  car,
  company,
  days,
  displayCurrency,
  rates,
  onOpen,
}: {
  car: CarT;
  company: CompanyT | undefined;
  days: number;
  displayCurrency: string;
  rates: Record<string, number>;
  onOpen: () => void;
}) {
  const dailyConverted = converted(car.dailyPrice, car.companyCurrency, displayCurrency, rates);
  const totalConverted = converted(car.dailyPrice * days, car.companyCurrency, displayCurrency, rates);
  const depositConverted =
    company && company.depositAmount > 0
      ? converted(company.depositAmount, company.currency, displayCurrency, rates)
      : null;
  return (
    <article className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div className="relative">
        {car.image ? (
          <img src={car.image} alt={car.name} className="h-48 w-full object-cover" />
        ) : (
          <div className="flex h-48 w-full items-center justify-center bg-[var(--navy)] text-[var(--accent)]">
            <Car size={72} strokeWidth={1.2} />
          </div>
        )}
        <div className="absolute start-3 top-3 flex gap-2">
          <Badge tone="amber">{t(CATEGORIES[car.category] ?? car.category)}</Badge>
          {car.available ? (
            <Badge tone="green">{t("متاحة")}</Badge>
          ) : (
            <Badge tone="red">{t("غير متاحة حالياً")}</Badge>
          )}
          {car.video && (
            <Badge tone="amber">
              <Video size={14} /> {" "}{t("فيديو")}{" "}</Badge>
          )}
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-extrabold text-[var(--text)]">{car.name}</h3>
            <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-[var(--dim)]">
              <Store size={15} />
              {car.companyName}
              {locationLabel(car.city, car.companyCountry) ? ` · ${locationLabel(car.city, car.companyCountry)}` : ""}
            </p>
            <p className="mt-1.5">
              <RatingSummary rating={car} label={t("تقييم السيارة:")} />
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--dim)]">
              {company?.verified && (
                <Badge tone="green">
                  <BadgeCheck size={14} /> {t("شركة موثقة")}
                </Badge>
              )}
              <span>
                {company && company.completedBookings > 0
                  ? t("{0} حجز مكتمل على المنصة", company.completedBookings)
                  : t("شركة جديدة على المنصة")}
              </span>
            </p>
          </div>
          <div className="shrink-0 text-end">
            <div className="text-2xl font-black text-[var(--text)]">{money(car.dailyPrice, car.companyCurrency)}</div>
            <div className="text-xs font-bold text-[var(--dim)]">{t("لليوم الواحد")}</div>
            {dailyConverted && (
              <div className="text-xs font-extrabold text-[var(--dim)]">{dailyConverted}</div>
            )}
          </div>
        </div>
        <CarSpecs car={car} />
        <div className="flex flex-wrap gap-2">
          {car.insuranceIncluded ? (
            <Badge tone="green">
              <ShieldCheck size={14} /> {t("تأمين مشمول")}
            </Badge>
          ) : (
            <Badge tone="amber">
              <ShieldCheck size={14} /> {t("تأمين غير مشمول")}
            </Badge>
          )}
          {car.freeDelivery && (
            <Badge tone="green">
              <Truck size={14} /> {t("توصيل مجاني")}
            </Badge>
          )}
          <Badge>
            <Gauge size={14} />{" "}
            {company && company.includedKmPerDay > 0
              ? `${num(company.includedKmPerDay)} ${t("كم/يوم مشمولة")}`
              : company?.termsCompleted
                ? t("كيلومترات غير محدودة")
                : t("الكيلومترات المشمولة: اسأل الشركة")}
          </Badge>
          <Badge>
            <Wallet size={14} />{" "}
            {company && company.depositAmount > 0
              ? `${t("الوديعة:")} ${money(company.depositAmount, company.currency)}${depositConverted ? ` (${depositConverted})` : ""}`
              : company?.termsCompleted
                ? t("بدون وديعة")
                : t("الوديعة: اسأل الشركة")}
          </Badge>
        </div>
        <div className="space-y-1 text-sm font-semibold leading-6 text-[var(--dim)]">
          {company?.insuranceNote && (
            <p>
              <span className="font-extrabold text-[var(--text)]">{t("التأمين:")}</span>{" "}
              {company.insuranceNote}
            </p>
          )}
          <p>
            <span className="font-extrabold text-[var(--text)]">{t("سياسة الإلغاء:")}</span>{" "}
            {company?.cancellationPolicy || t("اسأل الشركة قبل تأكيد الحجز")}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
          <div className="text-sm font-bold text-[var(--dim)]">
            {t("الإجمالي لـ")}{days} {days === 1 ? t("يوم") : t("أيام")}:{" "}
            <span className="text-lg font-black text-[var(--text)]">
              {money(car.dailyPrice * days, car.companyCurrency)}
            </span>
            {totalConverted && (
              <span className="block text-xs font-extrabold">{totalConverted} · {t("تحويل تقريبي")}</span>
            )}
          </div>
          <button type="button" className={primaryBtn} onClick={onOpen} disabled={!car.available}>
            {car.available ? t("احجز الآن") : t("غير متاحة")}
          </button>
        </div>
        {/* Trust strip under the card: this car's completed bookings + the company's own rating, labeled separately from the car's. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl bg-[var(--surface-alt)] px-3 py-2.5 text-sm font-bold text-[var(--dim)]">
          {car.completedBookings > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--green)]">
              <CheckCircle2 size={16} />
              {t("{0} حجز مكتمل لهذه السيارة", car.completedBookings)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Car size={16} /> {t("جديدة على المنصة")}
            </span>
          )}
          {company && company.completedBookings > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Store size={16} />
              {t("{0} حجز مكتمل للشركة", company.completedBookings)}
            </span>
          )}
          {(car.ratingCount > 0 || (company?.ratingCount ?? 0) > 0) && (
            <RatingSummary rating={company} label={t("تقييم الشركة:")} />
          )}
        </div>
      </div>
    </article>
  );
}

function BookingCard({
  booking,
  canManage,
  busy,
  onStatus,
  onDelete,
}: {
  booking: BookingT;
  canManage: boolean;
  busy: boolean;
  onStatus: (status: BookingT["status"]) => void;
  onDelete: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const st = BOOKING_STATUS[booking.status] ?? BOOKING_STATUS.pending!;
  return (
    <article className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-[var(--text)]">
            {booking.carName}
            <span className="mr-2 text-sm font-bold text-[var(--dim)]">#{booking.id}</span>
          </h3>
          <p className="text-sm font-semibold text-[var(--dim)]">
            {booking.companyName} · {booking.customerName}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${st.cls}`}>{t(st.label)}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm font-semibold text-[var(--dim)]">
        <span>{t("الاستلام:")}{" "}{pickupLabel(booking.pickupType)}</span>
        <span>{booking.pickupLocation || "—"}</span>
        <span>
          {fmtDate(booking.pickupDate)} · {booking.pickupTime}
        </span>
        <span>
          {t("الإرجاع:")}{" "}{fmtDate(booking.returnDate)}
          {booking.returnTime ? ` · ${booking.returnTime}` : ""} ({booking.days} {t("أيام)")})
        </span>
        {booking.returnLocation && (
          <span className="col-span-2">
            {t("مكان الإرجاع:")} {booking.returnLocation}
          </span>
        )}
        <span>
          {money(booking.dailyPrice, booking.currency)} × {booking.days} = {money(booking.subtotal, booking.currency)}
        </span>
        {booking.deliveryFee > 0 && <span>{t("التوصيل:")}{" "}{money(booking.deliveryFee, booking.currency)}</span>}
        {booking.discountAmount > 0 && (
          <span className="text-[var(--green)]">
            {t("خصم")}{" "}{booking.discountPercent}%: −{money(booking.discountAmount, booking.currency)}
          </span>
        )}
        <span className="text-base font-black text-[var(--text)]">
          {t("الإجمالي:")}{" "}{money(booking.total, booking.currency)}
        </span>
        {booking.depositAmount > 0 && <span>{t("الضمان:")}{" "}{money(booking.depositAmount, booking.currency)}</span>}
      </div>
      {booking.notes && (
        <p className="rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-sm font-semibold text-[var(--dim)]">
          {t("ملاحظة الزبون:")}{" "}{booking.notes}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <a className={ghostBtn} href={`tel:${booking.phone}`} aria-label={t("الاتصال بـ{0}", booking.customerName)}>
          <Phone size={16} /> {booking.phone}
        </a>
        {booking.customerEmail && (
          <a className={ghostBtn} href={`mailto:${booking.customerEmail}`} aria-label={t("مراسلة {0} بالبريد", booking.customerName)}>
            {booking.customerEmail}
          </a>
        )}
        <a
          className={ghostBtn}
          href={waLink(booking.phone, t("مرحباً {0}، بخصوص حجزك لسيارة {1} رقم #{2}", booking.customerName, booking.carName, booking.id))}
          target="_blank"
          rel="noreferrer"
          aria-label={t("مراسلة {0} واتساب", booking.customerName)}
        >
          <MessageCircle size={16} /> {" "}{t("واتساب")}{" "}</a>
        {canManage && booking.status === "completed" && (
          <a
            className={ghostBtn}
            href={waLink(
              booking.phone,
              t("مرحباً {0}، شكراً لكرائك {1} معنا. يسعدنا تقييمك للسيارة ولشركتنا بالنجوم في المنصة من قسم «قيّم السيارة والشركة بعد كرائك»، برقم حجزك #{2} ورقم هاتفك هذا.", booking.customerName, booking.carName, booking.id),
            )}
            target="_blank"
            rel="noreferrer"
            aria-label={t("طلب تقييم من {0} عبر واتساب", booking.customerName)}
          >
            <Star size={16} className="text-[var(--accent)]" /> {t("اطلب تقييماً من الزبون")}
          </a>
        )}
      </div>
      {canManage && (
        <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
          {booking.status === "pending" && (
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => onStatus("confirmed")}>
              <CheckCircle2 size={18} /> {" "}{t("تأكيد الحجز")}{" "}</button>
          )}
          {booking.status === "confirmed" && (
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => onStatus("completed")}>
              <CalendarCheck size={18} /> {" "}{t("إتمام الكراء")}{" "}</button>
          )}
          {(booking.status === "pending" || booking.status === "confirmed") && (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => onStatus("cancelled")}>
              <XCircle size={16} /> {" "}{t("إلغاء")}{" "}</button>
          )}
          {confirmDelete ? (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                disabled={busy}
                onClick={onDelete}
              >
                {t("تأكيد الحذف")}{" "}</button>
              <button type="button" className={ghostBtn} onClick={() => setConfirmDelete(false)}>
                {t("تراجع")}{" "}</button>
            </>
          ) : (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
          )}
        </div>
      )}
    </article>
  );
}

function CarForm({
  initial,
  creds,
  adminCompanyId,
  settings,
  plan,
  company,
  citySuggestions,
  onDone,
  onCancel,
}: {
  initial: CarT | null;
  creds: Creds | null;
  adminCompanyId?: number;
  settings: Settings;
  plan: "free" | "paid";
  company: {
    country: string;
    city: string;
    currency: string;
    depositAmount: number;
    includedKmPerDay: number;
    cancellationPolicy: string;
    insuranceNote: string;
    termsCompleted: boolean;
  };
  citySuggestions: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const imageMaxDimension =
    plan === "paid" ? settings.paidImageMaxDimension : settings.freeImageMaxDimension;
  const imageMaxBytes =
    plan === "paid" ? settings.paidImageMaxBytes : settings.freeImageMaxBytes;
  const queryClient = useQueryClient();
  const [name, setName] = useState(initial?.name ?? "");
  const [carCity, setCarCity] = useState(initial?.city ?? "");
  const [category, setCategory] = useState(initial?.category ?? "economy");
  const [dailyPrice, setDailyPrice] = useState(initial ? String(initial.dailyPrice) : "");
  const [year, setYear] = useState(initial?.year ? String(initial.year) : "");
  const [transmission, setTransmission] = useState(initial?.transmission ?? "automatic");
  const [seats, setSeats] = useState(String(initial?.seats ?? 5));
  const [bags, setBags] = useState(String(initial?.bags ?? 2));
  const [fuel, setFuel] = useState(initial?.fuel ?? "petrol");
  const [ac, setAc] = useState(initial?.ac ?? true);
  const [insurance, setInsurance] = useState(initial?.insuranceIncluded ?? true);
  const [freeDelivery, setFreeDelivery] = useState(initial?.freeDelivery ?? false);
  const [available, setAvailable] = useState(initial?.available ?? true);
  const [description, setDescription] = useState(initial?.description ?? "");
  // Structured company terms (required): prefilled from the company profile.
  const [depositAmount, setDepositAmount] = useState(String(company.depositAmount));
  const [includedKm, setIncludedKm] = useState(String(company.includedKmPerDay));
  const [cancellation, setCancellation] = useState(company.cancellationPolicy);
  const [insuranceNote, setInsuranceNote] = useState(company.insuranceNote);
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const processed = file
        ? await processImage(file, imageMaxDimension, imageMaxBytes)
        : null;
      const image = processed ? await fileToBase64(processed) : null;
      const car = {
        city: carCity.trim(),
        name: name.trim(),
        category,
        dailyPrice: Number(dailyPrice),
        year: year ? Number(year) : null,
        transmission,
        seats: Number(seats) || 5,
        bags: Number(bags) || 0,
        fuel,
        ac,
        insuranceIncluded: insurance,
        freeDelivery,
        available,
        description: description.trim(),
        imageUrl: file ? "" : imageUrl.trim(),
        image: image ? { dataBase64: image.dataBase64, mimeType: image.mimeType } : null,
        removeImage: false,
      };
      const auth = {
        companyPhone: creds?.phone ?? "",
        companyPassword: creds?.password ?? "",
        sessionToken: creds?.token ?? "",
        ...(adminCompanyId ? { companyId: adminCompanyId } : {}),
      };
      const terms = {
        depositAmount: Number(depositAmount),
        includedKmPerDay: Number(includedKm),
        cancellationPolicy: cancellation.trim(),
        insuranceNote: insuranceNote.trim(),
      };
      if (initial) return api.updateCar({ ...auth, carId: initial.id, car, terms });
      return api.addCar({ ...auth, car, terms });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      onDone();
    },
    onError: (e) => setError(errMsg(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError(t("اكتب اسم السيارة، مثال: هيونداي أكسنت"));
    if (!Number(dailyPrice) || Number(dailyPrice) < 1) return setError(t("اكتب سعر الكراء لليوم الواحد"));
    if (depositAmount.trim() === "" || Number(depositAmount) < 0 || Number.isNaN(Number(depositAmount)))
      return setError(t("اكتب مبلغ الوديعة (0 إذا لا توجد وديعة)"));
    if (includedKm.trim() === "" || Number(includedKm) < 0 || Number.isNaN(Number(includedKm)))
      return setError(t("اكتب الكيلومترات المشمولة يومياً (0 إذا غير محدودة)"));
    if (cancellation.trim().length < 3) return setError(t("اكتب سياسة الإلغاء"));
    if (insuranceNote.trim().length < 3) return setError(t("اكتب ملاحظة التأمين"));
    setError("");
    save.mutate();
  }

  const checkCls = "flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)]";

  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <h3 className="text-lg font-extrabold text-[var(--text)]">
        {initial ? t("تعديل {0}", initial.name) : t("إضافة سيارة جديدة")}
      </h3>
      {initial?.image && !file && (
        <img src={initial.image} alt={initial.name} className="h-40 w-full rounded-2xl object-cover" />
      )}
      {file && (
        <img src={URL.createObjectURL(file)} alt={t("معاينة صورة السيارة")} className="h-40 w-full rounded-2xl object-cover" />
      )}
      <Field label={t("اسم السيارة *")}>
        <input {...FIELDS.addCar.car.name} aria-label={t("اسم السيارة")} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("مثال: هيونداي أكسنت")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("البلد")}>
          <input
            aria-label={t("بلد الشركة")}
            className={`${inputCls} opacity-70`}
            value={company.country ? countryName(company.country) : t("غير محدد — حدده من ملف الشركة")}
            readOnly
          />
        </Field>
        <Field label={t("مدينة الاستلام")}>
          <CityField
            ariaLabel={t("مدينة استلام السيارة")}
            value={carCity}
            onChange={setCarCity}
            suggestions={citySuggestions}
            placeholder={company.city || t("مدينة الاستلام")}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("الفئة")}>
          <select aria-label={t("فئة السيارة")} className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as CarT["category"])}>
            {Object.entries(CATEGORIES).map(([v, l]) => (
              <option key={v} value={v}>{t(l)}</option>
            ))}
          </select>
        </Field>
        <Field label={t("سعر اليوم ({0}) *", company.currency || t("عملة شركتك"))}>
          <input {...FIELDS.addCar.car.dailyPrice} aria-label={t("سعر اليوم")} className={inputCls} inputMode="numeric" value={dailyPrice} onChange={(e) => setDailyPrice(e.target.value)} placeholder="5000" />
        </Field>
        <Field label={t("سنة الصنع")}>
          <input {...FIELDS.addCar.car.year} aria-label={t("سنة الصنع")} className={inputCls} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2023" />
        </Field>
        <Field label={t("علبة السرعة")}>
          <select aria-label={t("علبة السرعة")} className={inputCls} value={transmission} onChange={(e) => setTransmission(e.target.value as CarT["transmission"])}>
            <option value="automatic">{t("أوتوماتيك")}</option>
            <option value="manual">{t("يدوي")}</option>
          </select>
        </Field>
        <Field label={t("المقاعد")}>
          <input {...FIELDS.addCar.car.seats} aria-label={t("عدد المقاعد")} className={inputCls} inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </Field>
        <Field label={t("الحقائب")}>
          <input {...FIELDS.addCar.car.bags} aria-label={t("عدد الحقائب")} className={inputCls} inputMode="numeric" value={bags} onChange={(e) => setBags(e.target.value)} />
        </Field>
        <Field label={t("الوقود")}>
          <select aria-label={t("نوع الوقود")} className={inputCls} value={fuel} onChange={(e) => setFuel(e.target.value as CarT["fuel"])}>
            {Object.entries(FUELS).map(([v, l]) => (
              <option key={v} value={v}>{t(l)}</option>
            ))}
          </select>
        </Field>
        <Field label={t("صورة السيارة")}>
          <input
            aria-label={t("رفع صورة السيارة")}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className={inputCls}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
      </div>
      <Field label={t("أو رابط صورة (اختياري)")}>
        <input
          {...FIELDS.addCar.car.imageUrl}
          aria-label={t("رابط صورة السيارة")}
          className={inputCls}
          inputMode="url"
          dir="ltr"
          value={imageUrl}
          onChange={(e) => setImageUrl(e.target.value)}
          placeholder="https://example.com/car.jpg"
        />
      </Field>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("صورة باقتك (")}{plan === "paid" ? t("المدفوعة") : t("المجانية")}{t("): حتى")}{" "}{imageMaxDimension} {" "}{t("بكسل و")}{mb(imageMaxBytes)}{t(". الصور الأكبر تُصغَّر وتُضغط تلقائياً عند الرفع من جهازك مع الحفاظ على أبعادها النسبية، وصورة الرابط تُستورد وتُفحص بنفس حدود باقتك. إن اخترت ملفاً ورابطاً معاً يُعتمد الملف.")}{" "}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={checkCls}>
          <input type="checkbox" checked={ac} onChange={(e) => setAc(e.target.checked)} className="h-5 w-5" /> {" "}{t("مكيف")}{" "}</label>
        <label className={checkCls}>
          <input type="checkbox" checked={insurance} onChange={(e) => setInsurance(e.target.checked)} className="h-5 w-5" /> {" "}{t("تأمين مشمول")}{" "}</label>
        <label className={checkCls}>
          <input type="checkbox" checked={freeDelivery} onChange={(e) => setFreeDelivery(e.target.checked)} className="h-5 w-5" /> {" "}{t("توصيل مجاني")}{" "}</label>
        <label className={checkCls}>
          <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="h-5 w-5" /> {" "}{t("متاحة للحجز")}{" "}</label>
      </div>
      <div className="space-y-3 rounded-2xl bg-[var(--surface-alt)] p-4">
        <h4 className="text-sm font-extrabold text-[var(--text)]">
          {t("شروط الشركة (إلزامية) — تظهر في بطاقة كل سيارة")}
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("مبلغ الوديعة ({0}) *", company.currency || t("عملة شركتك"))}>
            <input {...FIELDS.addCar.terms.depositAmount} aria-label={t("مبلغ الوديعة")} className={inputCls} inputMode="numeric" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} placeholder={t("0 = بدون وديعة")} />
          </Field>
          <Field label={t("كيلومترات مشمولة يومياً *")}>
            <input {...FIELDS.addCar.terms.includedKmPerDay} aria-label={t("كيلومترات مشمولة يومياً")} className={inputCls} inputMode="numeric" value={includedKm} onChange={(e) => setIncludedKm(e.target.value)} placeholder={t("0 = كيلومترات غير محدودة")} />
          </Field>
        </div>
        <Field label={t("سياسة الإلغاء *")}>
          <textarea {...FIELDS.addCar.terms.cancellationPolicy} aria-label={t("سياسة الإلغاء")} className={inputCls} rows={2} value={cancellation} onChange={(e) => setCancellation(e.target.value)} placeholder={t("مثال: إلغاء مجاني قبل 24 ساعة من الاستلام")} />
        </Field>
        <Field label={t("ملاحظة التأمين *")}>
          <textarea {...FIELDS.addCar.terms.insuranceNote} aria-label={t("ملاحظة التأمين")} className={inputCls} rows={2} value={insuranceNote} onChange={(e) => setInsuranceNote(e.target.value)} placeholder={t("مثال: تأمين شامل مع تحمل قدره…")} />
        </Field>
      </div>
      <Field label={t("وصف قصير")}>
        <textarea {...FIELDS.addCar.car.description} aria-label={t("وصف السيارة")} className={inputCls} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("حالة السيارة، تجهيزات إضافية…")} />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex gap-2">
        <button type="submit" className={`${primaryBtn} flex-1`} disabled={save.isPending}>
          {save.isPending ? t("جارٍ الحفظ…") : initial ? t("حفظ التعديلات") : t("إضافة السيارة")}
        </button>
        <button type="button" className={ghostBtn} onClick={onCancel}>
          {t("إلغاء")}{" "}</button>
      </div>
    </form>
  );
}

/** Free vs paid comparison, driven by the central plan settings. */
function PlanComparison({ settings }: { settings: Settings }) {
  const yes = (
    <span className="inline-flex items-center gap-1 font-extrabold text-[var(--green)]">
      <Check size={16} aria-hidden /> {t("مشمول")}
    </span>
  );
  const no = (
    <span className="inline-flex items-center gap-1 font-bold text-[var(--dim)]">
      <X size={16} aria-hidden /> {t("غير مشمول")}
    </span>
  );
  const rows: { label: string; free: ReactNode; paid: ReactNode }[] = [
    {
      label: t("السعر"),
      free: money(0, settings.subscriptionCurrency),
      paid: `${money(settings.subscriptionFee, settings.subscriptionCurrency)} / ${num(settings.subscriptionDays)} ${t("يوماً")}`,
    },
    {
      label: t("السيارات المنشورة"),
      free: t("حتى {0} سيارات", settings.freeCarLimit),
      paid: t("بلا حد"),
    },
    {
      label: t("صور السيارات"),
      free: t("حتى {0} بكسل و{1}", settings.freeImageMaxDimension, mb(settings.freeImageMaxBytes)),
      paid: t("حتى {0} بكسل و{1}", settings.paidImageMaxDimension, mb(settings.paidImageMaxBytes)),
    },
    {
      label: t("فيديو لكل سيارة"),
      free: no,
      paid: t("حتى {0} ثانية و{1}", settings.videoMaxSeconds, mb(settings.videoMaxBytes)),
    },
    { label: t("استقبال طلبات الحجز"), free: yes, paid: yes },
    { label: t("شارة شركة موثقة بعد الاعتماد"), free: yes, paid: yes },
  ];
  return (
    <div className="space-y-2">
    <div className="overflow-hidden rounded-2xl border border-[var(--border)]">
      <table className="w-full text-start text-sm">
        <caption className="sr-only">{t("مقارنة الباقة المجانية والمدفوعة")}</caption>
        <thead>
          <tr className="bg-[var(--surface-alt)] text-[var(--text)]">
            <th scope="col" className="px-3 py-2.5 text-start font-extrabold">
              {t("المقارنة")}
            </th>
            <th scope="col" className="px-3 py-2.5 text-start font-extrabold">
              {t("المجانية")}
            </th>
            <th scope="col" className="bg-amber-100 px-3 py-2.5 text-start font-extrabold dark:bg-amber-900/60">
              <span className="inline-flex items-center gap-1">
                <Crown size={15} aria-hidden /> {t("المدفوعة")}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-[var(--border)]">
              <th scope="row" className="px-3 py-2.5 text-start font-bold text-[var(--dim)]">
                {row.label}
              </th>
              <td className="px-3 py-2.5 font-semibold text-[var(--text)]">{row.free}</td>
              <td className="bg-amber-50 px-3 py-2.5 font-semibold text-[var(--text)] dark:bg-amber-950/40">
                {row.paid}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
      {t(
        "سعر الباقة المدفوعة الحالي ({0} / {1} يوماً) سعر مؤقت/افتراضي قابل للتعديل من إدارة المنصة، وليس سعراً نهائياً. الدفع يدوي حالياً: تواصل مع إدارة المنصة لمعرفة وسيلة الدفع في بلدك، ادفع واحتفظ بالوصل، ثم اكتب مرجع الدفع في حساب شركتك، وتفعّل الإدارة اشتراكك بعد التحقق من الدفع.",
        money(settings.subscriptionFee, settings.subscriptionCurrency),
        settings.subscriptionDays,
      )}
    </p>
    </div>
  );
}

function TrustSections({ settings }: { settings: Settings }) {
  const steps = [
    {
      title: t("ابحث وقارن"),
      body: t("اختر مدينتك وتاريخي الاستلام والإرجاع، وقارن السيارات بالسعر الإجمالي والوديعة والكيلومترات والتأمين وسياسة الإلغاء."),
    },
    {
      title: t("أرسل طلب الحجز"),
      body: t("احجز كضيف دون أي حساب: اكتب اسمك ورقم هاتفك أو واتساب فقط، ويصل الطلب إلى الشركة مباشرة دون دفع مسبق على المنصة."),
    },
    {
      title: t("أكّد واستلم"),
      body: t("تتواصل معك الشركة لتأكيد الحجز وطريقة الدفع ومكان الاستلام. ادفع الوديعة عند الاستلام وتسترجعها عند إرجاع السيارة سليمة."),
    },
  ];
  const faqs: { q: string; a: string }[] = [
    {
      q: t("هل الحجز مؤكد فور إرسال الطلب؟"),
      a: t("لا، الطلب يصل الشركة وهي التي تؤكده بعد التواصل معك على رقم الهاتف أو واتساب الذي كتبته في طلب الحجز. لا تحتاج أي حساب للتصفح أو الحجز."),
    },
    {
      q: t("هل أحتاج حساباً للتصفح أو الحجز؟"),
      a: t("لا. الزوار يتصفحون السيارات ويقارنون ويحجزون كضيوف بالاسم ورقم الهاتف أو واتساب فقط. تسجيل الدخول خاص بأصحاب شركات الكراء لإدارة سياراتهم وحجوزاتهم."),
    },
    {
      q: t("كيف أدفع ثمن الكراء والوديعة؟"),
      a: t("الدفع يكون للشركة مباشرة بالطريقة التي تتفقان عليها عند التأكيد. الوديعة مبلغ ضمان يُدفع عند الاستلام ويُسترجع عند إرجاع السيارة سليمة، وهي غير مشمولة في السعر الإجمالي."),
    },
    {
      q: t("هل يمكنني الإرجاع في مكان مختلف عن الاستلام؟"),
      a: t("نعم، فعّل خيار «إرجاع في مكان مختلف» عند البحث أو الحجز واكتب مكان الإرجاع، وستؤكد الشركة إمكانية ذلك وأي رسوم إضافية قبل التأكيد."),
    },
    {
      q: t("ماذا تعني شارة «شركة موثقة»؟"),
      a: t("تعني أن إدارة المنصة راجعت تسجيل الشركة واعتمدتها للعرض على المنصة. اقرأ دائماً شروط الشركة: التأمين والكيلومترات المشمولة وسياسة الإلغاء ظاهرة في بطاقة كل سيارة."),
    },
    {
      q: t("عندي شركة كراء، كيف أعرض سياراتي؟"),
      a: t("سجّل شركتك مجاناً واعرض سياراتك ضمن حد الباقة المجانية، أو اشترك في الباقة المدفوعة لسيارات بلا حد وفيديو لكل سيارة. تظهر شركتك للزبائن بعد موافقة الإدارة."),
    },
    {
      q: t("هل أستطيع رؤية الأسعار بعملتي؟"),
      a: t("نعم، اختر «عملة العرض» عند البحث وستظهر الأسعار محوّلة تقريبياً بعلامة ≈ إلى جانب السعر الأصلي بعملة الشركة، وهو السعر المعتمد عند الحجز والدفع. المنصة عالمية: كل شركة تسعّر بعملتها، والمقارنة والترتيب يراعيان فروق العملات."),
    },
    {
      q: t("كيف ألغي حجزي؟"),
      a: t("تواصل مع الشركة مباشرة بالهاتف أو واتساب من بطاقة الحجز، وتسري سياسة الإلغاء الخاصة بالشركة الظاهرة في بطاقة السيارة."),
    },
  ];
  const support = settings.supportWhatsapp.trim();
  return (
    <div className="space-y-4">
      <section id="how-it-works" className="scroll-mt-24 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="text-xl font-black text-[var(--text)]">{t("كيف يعمل الحجز؟")}</h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-3">
          {steps.map((step, i) => (
            <li key={step.title} className="space-y-1.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--navy)] text-base font-black text-[var(--on-navy)]">
                {num(i + 1)}
              </span>
              <h3 className="font-extrabold text-[var(--text)]">{step.title}</h3>
              <p className="text-sm font-semibold leading-6 text-[var(--dim)]">{step.body}</p>
            </li>
          ))}
        </ol>
        {support && (
          <a
            className={`${primaryBtn} mt-5`}
            href={waLink(support, t("مرحباً، أحتاج مساعدة بخصوص الحجز على المنصة"))}
            target="_blank"
            rel="noreferrer"
            aria-label={t("دعم واتساب")}
          >
            <MessageCircle size={19} /> {t("دعم واتساب")}
          </a>
        )}
      </section>

      <section id="faq" className="scroll-mt-24 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="text-xl font-black text-[var(--text)]">{t("أسئلة شائعة")}</h2>
        <div className="mt-3 divide-y divide-[var(--border)]">
          {faqs.map((faq) => (
            <details key={faq.q} className="group py-1">
              <summary className="cursor-pointer py-2.5 font-extrabold text-[var(--text)]">
                {faq.q}
              </summary>
              <p className="pb-3 text-sm font-semibold leading-7 text-[var(--dim)]">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="terms" className="scroll-mt-24 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-xl font-black text-[var(--text)]">
          <FileText size={21} /> {t("الشروط والخصوصية")}
        </h2>
        <details className="mt-2">
          <summary className="cursor-pointer py-2 font-extrabold text-[var(--text)]">
            {t("شروط الاستخدام")}
          </summary>
          <div className="space-y-2 pb-3 text-sm font-semibold leading-7 text-[var(--dim)]">
            <p>{t("المنصة وسيط يعرض سيارات شركات كراء معتمدة ويوصل طلبات الحجز إليها. عقد الكراء والدفع والوديعة تكون بين الزبون والشركة مباشرة، وتسري شروط الشركة المعلنة في بطاقة السيارة (التأمين، الكيلومترات المشمولة، سياسة الإلغاء).")}</p>
            <p>{t("طلب الحجز لا يصبح مؤكداً إلا بعد تأكيد الشركة. الأسعار والتوفر من مسؤولية الشركة، وقد تتغير قبل التأكيد. على الزبون تقديم معلومات صحيحة ورخصة سياقة سارية عند الاستلام حسب قانون بلد الكراء.")}</p>
            <p>{t("تسجيل الشركات يخضع لموافقة إدارة المنصة، وللإدارة إيقاف أي شركة تخالف الشروط أو تقدم معلومات مضللة. اشتراك الباقة المدفوعة يُفعَّل بعد التحقق من الدفع، وعند انتهائه تبقى السيارات منشورة ضمن حدود الباقة المجانية دون حذف.")}</p>
          </div>
        </details>
        <details>
          <summary className="cursor-pointer py-2 font-extrabold text-[var(--text)]">
            {t("سياسة الخصوصية")}
          </summary>
          <div className="space-y-2 pb-3 text-sm font-semibold leading-7 text-[var(--dim)]">
            <p>{t("الزوار يحجزون كضيوف دون حساب. نحفظ فقط البيانات اللازمة لتنفيذ طلب الحجز: الاسم ورقم الهاتف والبريد الإلكتروني إن قدمته، وتفاصيل الطلب. يصل إلى الشركة التي تحجز عندها اسمك ورقم هاتفك وتفاصيل حجزك لتأكيده وتنفيذه. حسابات الشركات محفوظة لإدارة سياراتها وحجوزاتها.")}</p>
            <p>{t("لا نبيع بياناتك ولا نشاركها مع أطراف أخرى لأغراض تسويقية. كلمات سر الشركات محفوظة بصورة مشفرة لا يمكن قراءتها. يمكنك طلب تصحيح بياناتك أو حذفها بالتواصل مع إدارة المنصة.")}</p>
          </div>
        </details>
      </section>
    </div>
  );
}

function SiteFooter({
  settings,
  onSection,
}: {
  settings: Settings;
  onSection: (id: string) => void;
}) {
  const support = settings.supportWhatsapp.trim();
  const links: { id: string; label: string }[] = [
    { id: "how-it-works", label: t("كيف يعمل الحجز؟") },
    { id: "faq", label: t("أسئلة شائعة") },
    { id: "terms", label: t("الشروط والخصوصية") },
  ];
  return (
    <footer className="mx-auto max-w-5xl px-4 pb-6 pt-8">
      <div className="space-y-3 rounded-3xl bg-[var(--navy)] px-5 py-6 text-[var(--on-navy)]">
        <p className="flex items-center gap-2 text-lg font-black">
          <Car size={22} className="text-[var(--accent)]" />
          {settings.brandName}
          <span className="text-sm font-bold tracking-wide opacity-80" dir="ltr">
            {settings.brandLatin}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <button
              key={link.id}
              type="button"
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-extrabold"
              onClick={() => onSection(link.id)}
            >
              {link.label}
            </button>
          ))}
          {support && (
            <a
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-extrabold text-[var(--on-accent)]"
              href={waLink(support, t("مرحباً، أحتاج مساعدة بخصوص الحجز على المنصة"))}
              target="_blank"
              rel="noreferrer"
              aria-label={t("دعم واتساب")}
            >
              <MessageCircle size={16} /> {t("دعم واتساب")}
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}

function HomeView({
  state,
  search,
  setSearch,
  companyFilter,
  setCompanyFilter,
  displayCurrency,
  setDisplayCurrency,
  onOpenCar,
  goRegister,
}: {
  state: State;
  search: SearchParams;
  setSearch: (s: SearchParams) => void;
  companyFilter: number | null;
  setCompanyFilter: (id: number | null) => void;
  displayCurrency: string;
  setDisplayCurrency: (code: string) => void;
  onOpenCar: (car: CarT) => void;
  goRegister: () => void;
}) {
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("priceAsc");
  const [transmission, setTransmission] = useState("all");
  const [query, setQuery] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [minStars, setMinStars] = useState(0);
  const [diffReturn, setDiffReturn] = useState(search.returnLocation !== "");
  const [searchError, setSearchError] = useState("");
  const resultsRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Coverage actually present on the platform: approved companies and their cars.
  const countries = useMemo(
    () =>
      Array.from(new Set(state.companies.map((c) => c.country).filter(Boolean))).sort((a, b) =>
        countryName(a).localeCompare(countryName(b), locale()),
      ),
    [state.companies],
  );
  const allCities = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...state.cars.map((car) => car.city),
            ...state.companies.map((c) => c.city),
          ].filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, locale())),
    [state.cars, state.companies],
  );
  const companyById = useMemo(
    () => new Map(state.companies.map((c) => [c.id, c])),
    [state.companies],
  );

  const days = Math.max(1, daysBetween(search.date, search.returnDate) || search.days);
  const update = (patch: Partial<SearchParams>) => {
    const next = { ...search, ...patch };
    next.days = Math.max(1, daysBetween(next.date, next.returnDate) || 1);
    setSearch(next);
  };

  const cars = useMemo(() => {
    const cityQuery = search.city.trim().toLowerCase();
    let list = state.cars.filter((car) => {
      if (search.country && car.companyCountry !== search.country) return false;
      if (cityQuery && !car.city.toLowerCase().includes(cityQuery)) return false;
      if (companyFilter && car.companyId !== companyFilter) return false;
      if (category !== "all" && car.category !== category) return false;
      if (transmission !== "all" && car.transmission !== transmission) return false;
      if (onlyAvailable && !car.available) return false;
      if (minStars > 0 && (car.ratingCount === 0 || car.ratingAverage < minStars)) return false;
      if (query.trim() && !`${car.name} ${car.companyName}`.includes(query.trim())) return false;
      return true;
    });
    const rates = state.settings.exchangeRates;
    list = [...list].sort((a, b) => {
      if (sort === "seats") return b.seats - a.seats;
      if (sort === "rating") {
        // Highest-rated car first: average, then number of ratings;
        // cars with no ratings yet go last.
        if ((a.ratingCount === 0) !== (b.ratingCount === 0)) {
          return a.ratingCount === 0 ? 1 : -1;
        }
        const diff = b.ratingAverage - a.ratingAverage;
        return diff !== 0 ? diff : b.ratingCount - a.ratingCount;
      }
      if (sort === "completed") return b.completedBookings - a.completedBookings;
      const diff =
        sortValue(a.dailyPrice, a.companyCurrency, rates) -
        sortValue(b.dailyPrice, b.companyCurrency, rates);
      return sort === "priceDesc" ? -diff : diff;
    });
    return list;
  }, [state.cars, state.settings.exchangeRates, search.country, search.city, companyFilter, category, transmission, onlyAvailable, minStars, query, sort]);

  const filtersActive =
    category !== "all" || transmission !== "all" || query.trim() !== "" || onlyAvailable || minStars > 0;
  // Extra fields and filters appear only once there are results to refine.
  const showRefinements = cars.length > 0 || filtersActive;
  const pickupHint = PICKUPS.find((p) => p.value === search.pickupType)?.hint ?? "";
  const settings = state.settings;
  const stats = [
    {
      value: state.companies.length,
      min: settings.statsMinCompanies,
      label: t("شركة معتمدة"),
    },
    { value: state.cars.length, min: settings.statsMinCars, label: t("سيارة متاحة للمقارنة") },
    { value: countries.length, min: settings.statsMinCities, label: t("بلد") },
    { value: allCities.length, min: settings.statsMinCities, label: t("مدينة") },
  ].filter((stat) => stat.value > 0 && stat.value >= stat.min);

  function submitSearch() {
    if (!search.date || !search.returnDate) {
      return setSearchError(t("اختر تاريخي الاستلام والإرجاع"));
    }
    if (daysBetween(search.date, search.returnDate) < 1) {
      return setSearchError(t("تاريخ الإرجاع يجب أن يكون بعد تاريخ الاستلام"));
    }
    if (daysBetween(search.date, search.returnDate) > 90) {
      return setSearchError(t("أقصى مدة كراء في الطلب الواحد 90 يوماً"));
    }
    setSearchError("");
    resultsRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-b-[2rem] bg-[var(--navy)] text-[var(--on-navy)]">
        <img
          src={heroCars}
          alt={t("صف سيارات كراء جاهزة للاستلام")}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b1f3a]/88 via-[#0b1f3a]/74 to-[#0b1f3a]/94" aria-hidden />
        <div className="relative mx-auto max-w-5xl px-4 pb-6 pt-safe">
          <div className="pt-5">
            <p className="flex flex-wrap items-center gap-2 text-base font-black">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
                <Car size={20} />
              </span>
              {settings.brandName}
              <span className="text-sm font-bold tracking-widest text-[var(--accent)]" dir="ltr">
                {settings.brandLatin}
              </span>
            </p>
            <h1 className="mt-3 text-3xl font-black leading-tight">
              {t("اكرِ سيارتك أينما كنت في العالم")}
              <span className="mt-1 block text-lg font-bold text-[var(--accent)]">
                {t("شركات كراء موثقة من أي بلد ومدينة — قارن الأسعار الإجمالية والشروط بعملتك واحجز في دقيقة")}
              </span>
            </h1>
            {allCities.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-extrabold">{t("مدن متوفرة الآن:")}</span>
                {allCities.slice(0, 8).map((city) => (
                  <button
                    key={city}
                    type="button"
                    className="rounded-full bg-white/15 px-3 py-1 text-sm font-bold"
                    onClick={() => {
                      update({ city });
                      resultsRef.current?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    {city}
                  </button>
                ))}
                {allCities.length > 8 && (
                  <span className="text-sm font-bold opacity-80">
                    {t("و{0} مدينة أخرى", allCities.length - 8)}
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-3 max-w-xl text-sm font-semibold leading-7 opacity-90">
                {t("المنصة مفتوحة لشركات الكراء والزبائن من أي بلد ومدينة في العالم. إذا كنت صاحب شركة كراء، سجّل شركتك واعرض سياراتك أينما كنت.")}
              </p>
            )}
            {settings.firstBookingDiscountPercent > 0 && (
              <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-1.5 text-sm font-extrabold text-[var(--on-accent)]">
                <Wallet size={16} /> {t("خصم")} {settings.firstBookingDiscountPercent}
                {t("% على أول حجز")}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${primaryBtn} flex-1 text-lg sm:flex-none sm:px-8`}
                onClick={() => searchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
              >
                <Car size={20} /> {t("احجز سيارة")}
              </button>
              <button
                type="button"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/40 bg-white/10 px-5 py-3 text-lg font-extrabold text-white sm:flex-none sm:px-8"
                onClick={goRegister}
              >
                <Store size={20} /> {t("سجّل شركتك")}
              </button>
            </div>
          </div>

          <div
            ref={searchRef}
            className="mt-5 space-y-4 rounded-3xl bg-[var(--surface)] p-4 text-[var(--text)] shadow-lg"
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Field label={t("بلد الاستلام")}>
                <select
                  aria-label={t("بلد الاستلام")}
                  className={inputCls}
                  value={search.country}
                  onChange={(e) => update({ country: e.target.value })}
                >
                  <option value="">{t("كل بلدان العالم")}</option>
                  {sortedCountries().map((c) => (
                    <option key={c.code} value={c.code}>
                      {countryName(c.code)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("مدينة الاستلام")}>
                <CityField
                  ariaLabel={t("مدينة الاستلام")}
                  value={search.city}
                  onChange={(city) => update({ city })}
                  suggestions={allCities}
                  placeholder={allCities[0] ?? t("اكتب مدينتك في أي بلد")}
                />
              </Field>
              <DisplayCurrencySelect value={displayCurrency} onChange={setDisplayCurrency} rates={state.settings.exchangeRates} />
              <label className="flex items-end gap-2 pb-2 text-sm font-bold text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={diffReturn}
                  onChange={(e) => {
                    setDiffReturn(e.target.checked);
                    if (!e.target.checked) update({ returnLocation: "" });
                  }}
                  className="h-5 w-5"
                />
                {t("إرجاع في مكان مختلف")}
              </label>
              {diffReturn && (
                <Field label={t("مكان الإرجاع")}>
                  <CityField
                    ariaLabel={t("مكان الإرجاع المختلف")}
                    value={search.returnLocation}
                    onChange={(returnLocation) => update({ returnLocation })}
                    suggestions={allCities}
                    placeholder={t("مدينة أو عنوان الإرجاع")}
                  />
                </Field>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Field label={t("تاريخ الاستلام")}>
                <input
                  aria-label={t("تاريخ الاستلام")}
                  type="date"
                  className={inputCls}
                  value={search.date}
                  min={todayPlus(0)}
                  onChange={(e) => {
                    const date = e.target.value;
                    update({
                      date,
                      returnDate:
                        daysBetween(date, search.returnDate) >= 1
                          ? search.returnDate
                          : addDaysStr(date, days),
                    });
                  }}
                />
              </Field>
              <Field label={t("وقت الاستلام")}>
                <input
                  aria-label={t("وقت الاستلام")}
                  type="time"
                  className={inputCls}
                  value={search.time}
                  onChange={(e) => update({ time: e.target.value })}
                />
              </Field>
              <Field label={t("تاريخ الإرجاع")}>
                <input
                  aria-label={t("تاريخ الإرجاع")}
                  type="date"
                  className={inputCls}
                  value={search.returnDate}
                  min={addDaysStr(search.date, 1)}
                  onChange={(e) => update({ returnDate: e.target.value })}
                />
              </Field>
              <Field label={t("وقت الإرجاع")}>
                <input
                  aria-label={t("وقت الإرجاع")}
                  type="time"
                  className={inputCls}
                  value={search.returnTime}
                  onChange={(e) => update({ returnTime: e.target.value })}
                />
              </Field>
            </div>
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--dim)]">
              <CalendarDays size={16} />
              {t("مدة الكراء: {0} أيام · الإرجاع {1}", days, fmtDate(search.returnDate))}
              {search.returnLocation
                ? ` · ${t("مكان الإرجاع:")} ${search.returnLocation}`
                : ""}
            </p>
            {showRefinements && (
              <details className="rounded-2xl border border-[var(--border)] p-3">
                <summary className="cursor-pointer font-extrabold text-[var(--text)]">
                  {t("خيارات إضافية: نوع مكان الاستلام")}
                </summary>
                <div className="mt-3 space-y-3">
                  <div>
                    <span className={labelCls}>{t("مكان الاستلام")}</span>
                    <div className="grid grid-cols-4 gap-2">
                      {PICKUPS.map((p) => (
                        <button
                          key={p.value}
                          type="button"
                          aria-pressed={search.pickupType === p.value}
                          onClick={() => update({ pickupType: p.value })}
                          className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 text-xs font-extrabold ${
                            search.pickupType === p.value
                              ? "border-[var(--accent)] bg-amber-50 text-[var(--text)] dark:bg-amber-950/50"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                          }`}
                        >
                          {p.icon}
                          {t(p.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t("تفاصيل المكان")}>
                      <input
                        aria-label={t("تفاصيل مكان الاستلام")}
                        className={inputCls}
                        value={search.location}
                        onChange={(e) => update({ location: e.target.value })}
                        placeholder={t(pickupHint)}
                      />
                    </Field>
                  </div>
                </div>
              </details>
            )}
            {searchError && <Notice kind="error">{searchError}</Notice>}
            <button type="button" className={`${primaryBtn} w-full text-lg`} onClick={submitSearch}>
              <Search size={20} /> {t("ابحث عن سيارة")}
            </button>
          </div>

          {stats.length > 0 && (
            <div
              className="mt-4 grid gap-2 text-center"
              style={{ gridTemplateColumns: `repeat(${stats.length}, 1fr)` }}
            >
              {stats.map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-white/10 px-2 py-3">
                  <div className="text-2xl font-black">{num(stat.value)}</div>
                  <div className="text-xs font-bold opacity-80">{stat.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div ref={resultsRef} className="mx-auto max-w-5xl scroll-mt-4 space-y-4 px-4">
        {showRefinements && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={category === "all"}
                onClick={() => setCategory("all")}
                className={`rounded-full px-4 py-2 text-sm font-extrabold ${category === "all" ? "bg-[var(--navy)] text-[var(--on-navy)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}
              >
                {t("كل الفئات")}
              </button>
              {Object.entries(CATEGORIES).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={category === v}
                  onClick={() => setCategory(v)}
                  className={`rounded-full px-4 py-2 text-sm font-extrabold ${category === v ? "bg-[var(--navy)] text-[var(--on-navy)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}
                >
                  {t(l)}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field label={t("ابحث بالاسم")}>
                <input aria-label={t("البحث باسم السيارة أو الشركة")} className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("سيارة أو شركة…")} />
              </Field>
              <Field label={t("الترتيب")}>
                <select aria-label={t("ترتيب النتائج")} className={inputCls} value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="priceAsc">{t("السعر: من الأرخص")}</option>
                  <option value="priceDesc">{t("السعر: من الأغلى")}</option>
                  <option value="rating">{t("الأعلى تقييماً")}</option>
                  <option value="completed">{t("الأكثر حجوزات مكتملة")}</option>
                  <option value="seats">{t("عدد المقاعد")}</option>
                </select>
              </Field>
              <Field label={t("علبة السرعة")}>
                <select aria-label={t("تصفية علبة السرعة")} className={inputCls} value={transmission} onChange={(e) => setTransmission(e.target.value)}>
                  <option value="all">{t("الكل")}</option>
                  <option value="automatic">{t("أوتوماتيك")}</option>
                  <option value="manual">{t("يدوي")}</option>
                </select>
              </Field>
              <Field label={t("الحد الأدنى لتقييم السيارة")}>
                <select aria-label={t("تصفية بحد أدنى لتقييم السيارة")} className={inputCls} value={minStars} onChange={(e) => setMinStars(Number(e.target.value))}>
                  <option value={0}>{t("كل التقييمات")}</option>
                  <option value={3}>{t("{0} نجوم فأكثر", 3)}</option>
                  <option value={4}>{t("{0} نجوم فأكثر", 4)}</option>
                  <option value={4.5}>{t("{0} نجوم فأكثر", avgLabel(4.5))}</option>
                </select>
              </Field>
              <label className="flex items-end gap-2 pb-2 text-sm font-bold text-[var(--text)]">
                <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="h-5 w-5" />
                {t("المتاحة فقط")}
              </label>
            </div>
          </>
        )}
        {companyFilter && (
          <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <span className="text-sm font-extrabold text-[var(--text)]">
              {t("سيارات:")} {companyById.get(companyFilter)?.name ?? ""}
            </span>
            <button type="button" className={ghostBtn} onClick={() => setCompanyFilter(null)}>
              {t("عرض كل الشركات")}
            </button>
          </div>
        )}

        {state.cars.length === 0 ? (
          <div className="space-y-4 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
            <Car size={56} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
            <h2 className="text-xl font-extrabold text-[var(--text)]">{t("لا توجد سيارات على المنصة بعد")}</h2>
            <p className="mx-auto max-w-md text-sm font-semibold leading-7 text-[var(--dim)]">
              {t("المنصة جديدة وتنتظر أولى شركات الكراء. إذا كنت صاحب شركة تأجير سيارات، أنشئ حساب شركتك مجاناً واعرض حتى")}{" "}
              {settings.freeCarLimit} {t("سيارات، أو اشترك في الباقة المدفوعة لسيارات بلا حد وفيديو لكل سيارة.")}
            </p>
            <button type="button" className={primaryBtn} onClick={goRegister}>
              <Store size={18} /> {t("سجّل شركتك")}
            </button>
          </div>
        ) : cars.length === 0 ? (
          <div className="space-y-3 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
            <Search size={44} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
            <h2 className="text-lg font-extrabold text-[var(--text)]">{t("لا نتائج مطابقة لبحثك")}</h2>
            <p className="text-sm font-semibold text-[var(--dim)]">
              {t("جرّب بلداً أو مدينة أخرى من أي مكان في العالم، أو أزل بعض عوامل التصفية.")}
            </p>
            <button
              type="button"
              className={ghostBtn}
              onClick={() => {
                setCategory("all");
                setTransmission("all");
                setQuery("");
                setOnlyAvailable(false);
                setMinStars(0);
                setCompanyFilter(null);
                update({ country: "", city: "" });
              }}
            >
              {t("إزالة كل عوامل التصفية")}
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm font-extrabold text-[var(--dim)]">
              {cars.length} {t("سيارة · الأسعار الإجمالية لمدة")} {days} {t("أيام")}
              {displayCurrency
                ? ` · ${t("الأسعار بعلامة ≈ محوّلة تقريبياً إلى {0}، والسعر الأصلي بعملة الشركة هو المعتمد", displayCurrency)}`
                : ""}
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {cars.map((car) => (
                <CarCard
                  key={car.id}
                  car={car}
                  company={companyById.get(car.companyId)}
                  days={days}
                  displayCurrency={displayCurrency}
                  rates={settings.exchangeRates}
                  onOpen={() => onOpenCar(car)}
                />
              ))}
            </div>
          </>
        )}

        <section className="rounded-3xl bg-[var(--navy)] px-5 py-6 text-[var(--on-navy)]">
          <h2 className="text-xl font-black">{t("عندك شركة كراء سيارات؟")}</h2>
          <p className="mt-2 text-sm font-semibold leading-7 opacity-90">
            {t("أنشئ حساب شركتك مجاناً واعرض حتى")} {settings.freeCarLimit}{" "}
            {t("سيارات، أو اشترك في الباقة المدفوعة (")}
            {money(settings.subscriptionFee, settings.subscriptionCurrency)} /{" "}
            {settings.subscriptionDays} {t("يوماً — سعر مؤقت قابل للتعديل من إدارة المنصة) لسيارات بلا حد وفيديو لكل سيارة وصور أكبر، واستقبل طلبات الحجز مباشرة من الزبائن.")}
          </p>
          <button type="button" className={`${primaryBtn} mt-4`} onClick={goRegister}>
            <Store size={18} /> {t("سجّل شركتك")}
          </button>
        </section>

        <section className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-xl font-black text-[var(--text)]">
            <Star size={22} className="text-[var(--accent)]" /> {t("قيّم السيارة والشركة بعد كرائك")}
          </h2>
          <RateCompanyForm />
        </section>

        <TrustSections settings={settings} />
      </div>
    </div>
  );
}

function CompaniesView({
  state,
  displayCurrency,
  setDisplayCurrency,
  onShowCars,
  goRegister,
}: {
  state: State;
  displayCurrency: string;
  setDisplayCurrency: (code: string) => void;
  onShowCars: (companyId: number) => void;
  goRegister: () => void;
}) {
  const rates = state.settings.exchangeRates;
  const [country, setCountry] = useState("");
  const countries = Array.from(
    new Set(state.companies.map((c) => c.country).filter(Boolean)),
  ).sort((a, b) => countryName(a).localeCompare(countryName(b), locale()));
  const visible = state.companies.filter((c) => !country || c.country === country);
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
      <h1 className="text-2xl font-black text-[var(--text)]">{t("شركات الكراء على المنصة")}</h1>
      <div className="grid gap-3 md:grid-cols-2">
        <DisplayCurrencySelect value={displayCurrency} onChange={setDisplayCurrency} rates={rates} />
      </div>
      {countries.length > 1 && (
        <Field label={t("البلد")}>
          <select
            aria-label={t("تصفية الشركات بالبلد")}
            className={inputCls}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="">{t("كل البلدان")}</option>
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryName(code)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {state.companies.length === 0 ? (
        <div className="space-y-4 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <Store size={52} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
          <h2 className="text-lg font-extrabold text-[var(--text)]">{t("لا شركات معتمدة بعد")}</h2>
          <p className="mx-auto max-w-md text-sm font-semibold leading-7 text-[var(--dim)]">
            {t("كن أول شركة تعرض سياراتها على المنصة: حساب مجاني حتى")}{" "}
            {state.settings.freeCarLimit} {" "}{t("سيارات، وباقة مدفوعة (")}{money(state.settings.subscriptionFee, state.settings.subscriptionCurrency)}{" "}
            / {state.settings.subscriptionDays} {" "}{t("يوماً) لسيارات بلا حد وفيديو لكل سيارة.")}{" "}</p>
          <button type="button" className={primaryBtn} onClick={goRegister}>
            {t("سجّل شركتك")}{" "}</button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((c) => (
            <article key={c.id} className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-[var(--text)]">
                    {c.name}
                    {c.verified && (
                      <Badge tone="green">
                        <BadgeCheck size={14} /> {t("شركة موثقة")}
                      </Badge>
                    )}
                  </h2>
                  <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-[var(--dim)]">
                    <MapPin size={15} /> {locationLabel(c.city, c.country)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone="amber">{c.carCount} {" "}{t("سيارة")}</Badge>
                  {c.plan === "paid" && <PlanBadge plan="paid" />}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge>
                  {c.completedBookings > 0 ? t("{0} حجز مكتمل", c.completedBookings) : t("جديدة على المنصة")}
                </Badge>
                <RatingSummary rating={c} label={t("تقييم الشركة:")} />
                {c.deliveryFee > 0 ? (
                  <Badge>
                    {t("التوصيل:")} {money(c.deliveryFee, c.currency)}
                    {converted(c.deliveryFee, c.currency, displayCurrency, rates)
                      ? ` (${converted(c.deliveryFee, c.currency, displayCurrency, rates)})`
                      : ""}
                  </Badge>
                ) : (
                  <Badge tone="green">{t("توصيل مجاني")}</Badge>
                )}
                {c.depositAmount > 0 ? (
                  <Badge>
                    {t("الضمان:")} {money(c.depositAmount, c.currency)}
                    {converted(c.depositAmount, c.currency, displayCurrency, rates)
                      ? ` (${converted(c.depositAmount, c.currency, displayCurrency, rates)})`
                      : ""}
                  </Badge>
                ) : c.termsCompleted ? (
                  <Badge>{t("بدون وديعة")}</Badge>
                ) : null}
                {c.includedKmPerDay > 0 ? (
                  <Badge>{c.includedKmPerDay} {" "}{t("كم/يوم")}</Badge>
                ) : c.termsCompleted ? (
                  <Badge>{t("كيلومترات غير محدودة")}</Badge>
                ) : null}
              </div>
              {c.cancellationPolicy && (
                <p className="text-sm font-semibold leading-6 text-[var(--dim)]">
                  {t("سياسة الإلغاء:")}{" "}{c.cancellationPolicy}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${primaryBtn} flex-1`} onClick={() => onShowCars(c.id)}>
                  <Car size={18} /> {" "}{t("عرض سياراتها")}{" "}</button>
                <a className={ghostBtn} href={`tel:${c.phone}`} aria-label={t("الاتصال بـ{0}", c.name)}>
                  <Phone size={16} /> {" "}{t("اتصال")}{" "}</a>
                <a
                  className={ghostBtn}
                  href={waLink(c.whatsapp || c.phone, t("مرحباً {0}، أستفسر عن كراء سيارة", c.name))}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("مراسلة {0} واتساب", c.name)}
                >
                  <MessageCircle size={16} /> {" "}{t("واتساب")}{" "}</a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function CarDetail({
  state,
  car,
  search,
  displayCurrency,
  setDisplayCurrency,
  onBack,
  onBooked,
}: {
  state: State;
  car: CarT;
  search: SearchParams;
  displayCurrency: string;
  setDisplayCurrency: (code: string) => void;
  onBack: () => void;
  onBooked: (booking: BookingT) => void;
}) {
  const queryClient = useQueryClient();
  const company = state.companies.find((c) => c.id === car.companyId);
  const [pickupType, setPickupType] = useState<PickupType>(search.pickupType);
  const [location, setLocation] = useState(search.location);
  const [date, setDate] = useState(search.date);
  const [time, setTime] = useState(search.time);
  const [returnDate, setReturnDate] = useState(
    search.returnDate || addDaysStr(search.date, search.days),
  );
  const [returnTime, setReturnTime] = useState(search.returnTime || search.time);
  const [diffReturn, setDiffReturn] = useState(search.returnLocation !== "");
  const [returnLocation, setReturnLocation] = useState(search.returnLocation);
  const days = Math.max(1, daysBetween(date, returnDate) || 1);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const subtotal = car.dailyPrice * days;
  const deliveryFee =
    pickupType === "city" || car.freeDelivery ? 0 : (company?.deliveryFee ?? 0);
  const discount = state.settings.firstBookingDiscountPercent;
  const estimatedDiscount = Math.round((subtotal * discount) / 100);
  const total = subtotal + deliveryFee;

  const book = useMutation({
    mutationFn: () =>
      api.createBooking({
        carId: car.id,
        customerName: customerName.trim(),
        phone: phone.trim(),
        customerEmail: customerEmail.trim(),
        pickupType,
        pickupLocation: location.trim(),
        pickupDate: date,
        pickupTime: time,
        returnDate,
        returnTime,
        returnLocation: diffReturn ? returnLocation.trim() : "",
        days,
        notes: notes.trim(),
      }),
    onSuccess: ({ booking }) => {
      queryClient.invalidateQueries({ queryKey: ["state"] });
      onBooked(booking);
    },
    onError: (e) => setError(errMsg(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (customerName.trim().length < 2) return setError(t("اكتب اسمك الكامل"));
    if (phone.replace(/\D/g, "").length < 7)
      return setError(t("اكتب رقم هاتف أو واتساب صحيحاً مع رمز البلد — ستتواصل معك الشركة عليه"));
    if (customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim()))
      return setError(t("اكتب بريداً إلكترونياً صحيحاً أو اتركه فارغاً"));
    if (!date || !returnDate) return setError(t("اختر تاريخي الاستلام والإرجاع"));
    if (daysBetween(date, returnDate) < 1 || daysBetween(date, returnDate) > 90)
      return setError(t("تاريخ الإرجاع يجب أن يكون بعد تاريخ الاستلام (من يوم إلى 90 يوماً)"));
    if (diffReturn && returnLocation.trim().length < 2)
      return setError(t("اكتب مكان الإرجاع المختلف أو ألغِ الخيار"));
    setError("");
    book.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pt-4">
      <button type="button" className={ghostBtn} onClick={onBack}>
        <ChevronRight size={18} className="ltr:rotate-180" /> {" "}{t("رجوع للنتائج")}{" "}</button>
      <article className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        {car.image ? (
          <img src={car.image} alt={car.name} className="h-64 w-full object-cover" />
        ) : (
          <div className="flex h-64 w-full items-center justify-center bg-[var(--navy)] text-[var(--accent)]">
            <Car size={96} strokeWidth={1.1} />
          </div>
        )}
        {car.video && (
          <video
            controls
            playsInline
            preload="metadata"
            src={car.video}
            poster={car.videoPoster ?? car.image ?? undefined}
            aria-label={t("فيديو سيارة {0}", car.name)}
            className="aspect-video w-full bg-black object-contain"
          />
        )}
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black text-[var(--text)]">{car.name}</h1>
              <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
                {t(CATEGORIES[car.category] ?? car.category)}
                {car.year ? ` · ${car.year}` : ""}
              </p>
              <p className="mt-1.5">
                <RatingSummary rating={car} label={t("تقييم السيارة:")} />
              </p>
            </div>
            <div className="shrink-0 text-end">
              <div className="text-3xl font-black text-[var(--text)]">{money(car.dailyPrice, car.companyCurrency)}</div>
              <div className="text-xs font-bold text-[var(--dim)]">{t("لليوم الواحد")}</div>
              {converted(car.dailyPrice, car.companyCurrency, displayCurrency, state.settings.exchangeRates) && (
                <div className="text-sm font-extrabold text-[var(--dim)]">
                  {converted(car.dailyPrice, car.companyCurrency, displayCurrency, state.settings.exchangeRates)}
                </div>
              )}
            </div>
          </div>
          <CarSpecs car={car} />
          {car.description && (
            <p className="text-base font-medium leading-8 text-[var(--dim)]">{car.description}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {car.insuranceIncluded && (
              <Badge tone="green"><ShieldCheck size={14} /> {" "}{t("تأمين مشمول")}</Badge>
            )}
            {car.freeDelivery && (
              <Badge tone="green"><Truck size={14} /> {" "}{t("توصيل مجاني")}</Badge>
            )}
            {company && company.includedKmPerDay > 0 ? (
              <Badge><Gauge size={14} /> {company.includedKmPerDay} {" "}{t("كم مشمولة يومياً")}</Badge>
            ) : company?.termsCompleted ? (
              <Badge><Gauge size={14} /> {t("كيلومترات غير محدودة")}</Badge>
            ) : null}
            {company && company.depositAmount > 0 ? (
              <Badge><Wallet size={14} /> {" "}{t("ضمان")}{" "}{money(company.depositAmount, company.currency)}</Badge>
            ) : company?.termsCompleted ? (
              <Badge><Wallet size={14} /> {t("بدون وديعة")}</Badge>
            ) : null}
          </div>
          {company && (
            <div className="space-y-2 rounded-2xl bg-[var(--surface-alt)] p-4">
              <h2 className="flex flex-wrap items-center gap-2 text-base font-extrabold text-[var(--text)]">
                <Store size={18} /> {company.name}
                {company.verified && (
                  <Badge tone="green">
                    <BadgeCheck size={14} /> {t("شركة موثقة")}
                  </Badge>
                )}
                <span className="text-sm font-bold text-[var(--dim)]">
                  {locationLabel(company.city, company.country)} ·{" "}
                  {company.completedBookings > 0
                    ? t("{0} حجز مكتمل", company.completedBookings)
                    : t("جديدة على المنصة")}
                </span>
                <RatingSummary rating={company} label={t("تقييم الشركة:")} />
              </h2>
              {car.completedBookings > 0 && (
                <p className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--green)]">
                  <CheckCircle2 size={16} />
                  {t("{0} حجز مكتمل لهذه السيارة", car.completedBookings)}
                </p>
              )}
              {company.insuranceNote && (
                <p className="text-sm font-semibold leading-6 text-[var(--dim)]">
                  {t("التأمين:")}{" "}{company.insuranceNote}
                </p>
              )}
              {company.cancellationPolicy && (
                <p className="text-sm font-semibold leading-6 text-[var(--dim)]">
                  {t("سياسة الإلغاء:")}{" "}{company.cancellationPolicy}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <a className={ghostBtn} href={`tel:${company.phone}`} aria-label={t("الاتصال بـ{0}", company.name)}>
                  <Phone size={16} /> {company.phone}
                </a>
                <a
                  className={ghostBtn}
                  href={waLink(company.whatsapp || company.phone, t("مرحباً {0}، أستفسر عن كراء {1}", company.name, car.name))}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("مراسلة {0} واتساب", company.name)}
                >
                  <MessageCircle size={16} /> {" "}{t("واتساب")}{" "}</a>
              </div>
            </div>
          )}
        </div>
      </article>

      {company && (
        <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-black text-[var(--text)]">
            <Star size={22} className="text-[var(--accent)]" />
            {t("تقييمات {0}", company.name)}
          </h2>
          <CompanyReviews
            reviews={state.reviews.filter((r) => r.companyId === company.id)}
          />
          <div className="border-t border-[var(--border)] pt-4">
            <h3 className="mb-3 text-base font-extrabold text-[var(--text)]">
              {t("قيّم السيارة والشركة بعد كرائك")}
            </h3>
            <RateCompanyForm />
          </div>
        </section>
      )}

      <form onSubmit={submit} className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-xl font-black text-[var(--text)]">
          <CalendarCheck size={22} /> {" "}{t("طلب الحجز")}{" "}</h2>
        <div>
          <span className={labelCls}>{t("مكان الاستلام")}</span>
          <div className="grid grid-cols-4 gap-2">
            {PICKUPS.map((p) => (
              <button
                key={p.value}
                type="button"
                aria-pressed={pickupType === p.value}
                onClick={() => setPickupType(p.value)}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 text-xs font-extrabold ${
                  pickupType === p.value
                    ? "border-[var(--accent)] bg-amber-50 dark:bg-amber-950/50 text-[var(--text)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                }`}
              >
                {p.icon}
                {t(p.label)}
              </button>
            ))}
          </div>
        </div>
        <Field label={t("تفاصيل مكان الاستلام")}>
          <input
            {...FIELDS.createBooking.pickupLocation}
            aria-label={t("تفاصيل مكان الاستلام")}
            className={inputCls}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t(PICKUPS.find((p) => p.value === pickupType)?.hint ?? "")}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("تاريخ الاستلام *")}>
            <input
              aria-label={t("تاريخ الاستلام")}
              type="date"
              className={inputCls}
              value={date}
              min={todayPlus(0)}
              onChange={(e) => {
                const next = e.target.value;
                setDate(next);
                if (daysBetween(next, returnDate) < 1) setReturnDate(addDaysStr(next, days));
              }}
            />
          </Field>
          <Field label={t("وقت الاستلام")}>
            <input aria-label={t("وقت الاستلام")} type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label={t("تاريخ الإرجاع *")}>
            <input
              aria-label={t("تاريخ الإرجاع")}
              type="date"
              className={inputCls}
              value={returnDate}
              min={addDaysStr(date, 1)}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </Field>
          <Field label={t("وقت الإرجاع")}>
            <input aria-label={t("وقت الإرجاع")} type="time" className={inputCls} value={returnTime} onChange={(e) => setReturnTime(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          <input
            type="checkbox"
            checked={diffReturn}
            onChange={(e) => setDiffReturn(e.target.checked)}
            className="h-5 w-5"
          />
          {t("إرجاع في مكان مختلف")}
        </label>
        {diffReturn && (
          <Field label={t("مكان الإرجاع *")}>
            <input
              {...FIELDS.createBooking.returnLocation}
              aria-label={t("مكان الإرجاع المختلف")}
              className={inputCls}
              value={returnLocation}
              onChange={(e) => setReturnLocation(e.target.value)}
              placeholder={t("مدينة أو عنوان الإرجاع")}
            />
          </Field>
        )}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <DaysStepper
            label={t("مدة الكراء")}
            days={days}
            setDays={(d) => setReturnDate(addDaysStr(date, d))}
          />
          <p className="flex items-center gap-1.5 pb-2 text-sm font-bold text-[var(--dim)]">
            <Clock size={16} /> {t("الإرجاع:")} {returnDate ? fmtDate(returnDate) : "—"}
            {returnTime ? ` · ${returnTime}` : ""}
          </p>
        </div>
        <div className="space-y-3 rounded-2xl bg-[var(--surface-alt)] p-4">
          <p className="text-sm font-extrabold leading-7 text-[var(--text)]">
            {t("احجز كضيف — دون أي حساب. اكتب اسمك ورقم هاتفك أو واتساب وستتواصل معك الشركة لتأكيد الحجز.")}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={t("اسمك الكامل *")}>
              <input
                {...FIELDS.createBooking.customerName}
                aria-label={t("اسمك الكامل")}
                className={inputCls}
                autoComplete="name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t("الاسم واللقب")}
              />
            </Field>
            <PhoneField
              label={t("رقم الهاتف / واتساب *")}
              ariaLabel={t("رقم الهاتف أو واتساب")}
              value={phone}
              onChange={setPhone}
            />
            <Field label={t("البريد الإلكتروني (اختياري)")}>
              <input
                {...FIELDS.createBooking.customerEmail}
                aria-label={t("البريد الإلكتروني (اختياري)")}
                className={inputCls}
                inputMode="email"
                autoComplete="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
              />
            </Field>
          </div>
        </div>
        <Field label={t("ملاحظات (اختياري)")}>
          <textarea {...FIELDS.createBooking.notes} aria-label={t("ملاحظات الحجز")} className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("مقعد طفل، سائق إضافي…")} />
        </Field>
        <DisplayCurrencySelect value={displayCurrency} onChange={setDisplayCurrency} rates={state.settings.exchangeRates} />
        <div className="space-y-1.5 rounded-2xl bg-[var(--surface-alt)] p-4 text-sm font-bold text-[var(--dim)]">
          <div className="flex justify-between">
            <span>{money(car.dailyPrice, car.companyCurrency)} × {days} {" "}{t("أيام")}</span>
            <span>{money(subtotal, car.companyCurrency)}</span>
          </div>
          <div className="flex justify-between">
            <span>{t("رسوم التوصيل / الاستلام")}</span>
            <span>
              {deliveryFee === 0 ? t("مجاني") : money(deliveryFee, car.companyCurrency)}
              {deliveryFee > 0 &&
              converted(deliveryFee, car.companyCurrency, displayCurrency, state.settings.exchangeRates)
                ? ` (${converted(deliveryFee, car.companyCurrency, displayCurrency, state.settings.exchangeRates)})`
                : ""}
            </span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-[var(--green)]">
              <span>{t("خصم أول حجز")}{" "}{discount}{t("% (يُطبق تلقائياً إن كان أول حجز برقمك)")}</span>
              <span>−{money(estimatedDiscount, car.companyCurrency)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-[var(--border)] pt-2 text-lg font-black text-[var(--text)]">
            <span>{t("الإجمالي التقديري")}</span>
            <span className="text-end">
              {money(discount > 0 ? total - estimatedDiscount : total, car.companyCurrency)}
              {converted(
                discount > 0 ? total - estimatedDiscount : total,
                car.companyCurrency,
                displayCurrency,
                state.settings.exchangeRates,
              ) && (
                <span className="block text-sm font-extrabold text-[var(--dim)]">
                  {converted(
                    discount > 0 ? total - estimatedDiscount : total,
                    car.companyCurrency,
                    displayCurrency,
                    state.settings.exchangeRates,
                  )}{" "}
                  · {t("تحويل تقريبي")}
                </span>
              )}
            </span>
          </div>
          {company && company.depositAmount > 0 && (
            <p className="text-xs font-semibold">
              {t("مبلغ الضمان")}{" "}{money(company.depositAmount, company.currency)} {" "}{t("يُدفع عند الاستلام ويُسترجع عند إرجاع السيارة سليمة، وهو غير مشمول في الإجمالي.")}{" "}</p>
          )}
        </div>
        {error && <Notice kind="error">{error}</Notice>}
        <button type="submit" className={`${primaryBtn} w-full text-lg`} disabled={book.isPending || !car.available}>
          {book.isPending ? t("جارٍ إرسال الطلب…") : t("أرسل طلب الحجز")}
        </button>
        <p className="text-center text-xs font-semibold text-[var(--dim)]">
          {t("طلبك يصل الشركة مباشرة، وستتواصل معك لتأكيد الحجز وطريقة الدفع.")}{" "}</p>
      </form>
    </div>
  );
}

function Confirmation({
  state,
  booking,
  onHome,
}: {
  state: State;
  booking: BookingT;
  onHome: () => void;
}) {
  const company = state.companies.find((c) => c.id === booking.companyId);
  const waText = t("مرحباً {0}، أرسلت طلب حجز رقم #{1} لسيارة {2} من {3} لمدة {4} أيام. اسمي {5}.", booking.companyName, booking.id, booking.carName, booking.pickupDate, booking.days, booking.customerName);
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-8">
      <div className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-sm">
        <CheckCircle2 size={64} className="mx-auto text-[var(--green)]" />
        <h1 className="text-2xl font-black text-[var(--text)]">{t("وصل طلب حجزك إلى الشركة")}</h1>
        <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
          {t("رقم الطلب")}{" "}<span className="font-black text-[var(--text)]">#{booking.id}</span> {" "}{t("— الحالة: بانتظار تأكيد")}{" "}{booking.companyName}{t(". ستتواصل معك الشركة على رقمك")}{" "}{booking.phone} {" "}{t("لتأكيد الحجز وطريقة الدفع.")}{" "}</p>
      </div>
      <div className="space-y-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm font-bold text-[var(--dim)] shadow-sm">
        <div className="flex justify-between"><span>{t("السيارة")}</span><span className="text-[var(--text)]">{booking.carName}</span></div>
        <div className="flex justify-between"><span>{t("الشركة")}</span><span className="text-[var(--text)]">{booking.companyName}</span></div>
        <div className="flex justify-between"><span>{t("الاستلام")}</span><span className="text-[var(--text)]">{pickupLabel(booking.pickupType)}{booking.pickupLocation ? ` · ${booking.pickupLocation}` : ""}</span></div>
        <div className="flex justify-between"><span>{t("من")}</span><span className="text-[var(--text)]">{fmtDate(booking.pickupDate)} · {booking.pickupTime}</span></div>
        <div className="flex justify-between"><span>{t("إلى")}</span><span className="text-[var(--text)]">{fmtDate(booking.returnDate)}{booking.returnTime ? ` · ${booking.returnTime}` : ""} ({booking.days} {t("أيام)")})</span></div>
        {booking.returnLocation && (
          <div className="flex justify-between"><span>{t("مكان الإرجاع")}</span><span className="text-[var(--text)]">{booking.returnLocation}</span></div>
        )}
        <div className="flex justify-between"><span>{money(booking.dailyPrice, booking.currency)} × {booking.days} {" "}{t("أيام")}</span><span>{money(booking.subtotal, booking.currency)}</span></div>
        {booking.deliveryFee > 0 && (
          <div className="flex justify-between"><span>{t("التوصيل")}</span><span>{money(booking.deliveryFee, booking.currency)}</span></div>
        )}
        {booking.discountAmount > 0 && (
          <div className="flex justify-between text-[var(--green)]">
            <span>{t("خصم أول حجز")}{" "}{booking.discountPercent}%</span><span>−{money(booking.discountAmount, booking.currency)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-[var(--border)] pt-2 text-lg font-black text-[var(--text)]">
          <span>{t("الإجمالي")}</span><span>{money(booking.total, booking.currency)}</span>
        </div>
        {booking.depositAmount > 0 && (
          <p className="text-xs font-semibold">{t("الضمان عند الاستلام:")}{" "}{money(booking.depositAmount, booking.currency)} {" "}{t("(يُسترجع عند الإرجاع).")}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {company && (
          <>
            <a className={`${primaryBtn} flex-1`} href={waLink(company.whatsapp || company.phone, waText)} target="_blank" rel="noreferrer">
              <MessageCircle size={18} /> {" "}{t("تأكيد عبر واتساب")}{" "}</a>
            <a className={ghostBtn} href={`tel:${company.phone}`} aria-label={t("الاتصال بـ{0}", company.name)}>
              <Phone size={16} /> {" "}{t("اتصال بالشركة")}{" "}</a>
          </>
        )}
        <button type="button" className={navyBtn} onClick={onHome}>
          <Home size={18} /> {" "}{t("تصفح سيارات أخرى")}{" "}</button>
      </div>
      <div className="flex items-start gap-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm font-semibold leading-7 text-[var(--dim)] shadow-sm">
        <Star size={20} className="mt-0.5 shrink-0 text-[var(--accent)]" />
        <p>
          {t("احتفظ برقم حجزك #{0}. بعد إتمام الكراء يمكنك تقييم السيارة والشركة بالنجوم من قسم «قيّم السيارة والشركة بعد كرائك» في الصفحة الرئيسية، برقم الحجز ورقم الهاتف الذي حجزت به.", booking.id)}
        </p>
      </div>
    </div>
  );
}

/** Company owners only: visitors never log in — they browse and book as guests. */
function AuthView({
  state,
  initialMode,
  onLogin,
  onBack,
}: {
  state: State;
  initialMode: "login" | "register";
  onLogin: (session: Session) => void;
  onBack?: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [error, setError] = useState("");
  // login fields
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  // shared register fields
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // company fields
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [country, setCountry] = useState("DZ");
  const [city, setCity] = useState("");
  const [currency, setCurrency] = useState("DZD");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  // account recovery by registered phone
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryPhone, setRecoveryPhone] = useState("");
  const [recoveryRequested, setRecoveryRequested] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const finish = (session: Session) => {
    queryClient.invalidateQueries({ queryKey: ["state"] });
    onLogin(session);
  };

  const login = useMutation({
    mutationFn: () => api.login({ identifier: identifier.trim(), password: loginPassword }),
    onSuccess: ({ session }) => finish(session),
    onError: (e) => setError(errMsg(e)),
  });

  const registerCompany = useMutation({
    mutationFn: () =>
      api.registerCompany({
        name: name.trim(),
        ownerName: ownerName.trim(),
        country,
        city: city.trim(),
        currency,
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        paymentReference: paymentReference.trim(),
      }),
    onSuccess: ({ session }) => finish(session),
    onError: (e) => setError(errMsg(e)),
  });

  function switchMode(next: "login" | "register") {
    setMode(next);
    setShowRecovery(false);
    setError("");
    window.scrollTo({ top: 0 });
  }

  const requestRecovery = useMutation({
    mutationFn: () => api.requestPasswordRecovery({ phone: recoveryPhone.trim() }),
    onSuccess: () => {
      setRecoveryRequested(true);
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const resetPassword = useMutation({
    mutationFn: () =>
      api.resetPasswordWithCode({
        phone: recoveryPhone.trim(),
        code: recoveryCode.trim(),
        newPassword,
        confirmPassword: confirmNewPassword,
      }),
    onSuccess: ({ session }) => finish(session),
    onError: (e) => setError(errMsg(e)),
  });

  function submitRecoveryRequest() {
    if (recoveryPhone.replace(/\D/g, "").length < 7)
      return setError(t("اكتب رقم الهاتف المسجل مع رمز البلد"));
    setError("");
    requestRecovery.mutate();
  }
  function submitRecoveryReset() {
    if (recoveryCode.trim().length < 4) return setError(t("اكتب رمز الاستعادة"));
    if (newPassword.length < 6) return setError(t("كلمة السر 6 أحرف على الأقل"));
    if (newPassword !== confirmNewPassword)
      return setError(t("كلمة السر وتأكيدها غير متطابقين"));
    setError("");
    resetPassword.mutate();
  }

  function submitLogin(e: FormEvent) {
    e.preventDefault();
    if (identifier.trim().length < 3) return setError(t("اكتب رقم الهاتف أو البريد الإلكتروني"));
    if (!loginPassword) return setError(t("اكتب كلمة السر"));
    setError("");
    login.mutate();
  }

  function submitRegister(e: FormEvent) {
    e.preventDefault();
    if (phone.replace(/\D/g, "").length < 7)
      return setError(t("اكتب رقم هاتف صحيحاً مع رمز البلد — سيكون وسيلة دخولك"));
    if (password.length < 6) return setError(t("كلمة السر 6 أحرف على الأقل"));
    if (password !== confirmPassword) return setError(t("كلمة السر وتأكيدها غير متطابقين"));
    if (name.trim().length < 2) return setError(t("اكتب اسم الشركة"));
    if (ownerName.trim().length < 2) return setError(t("اكتب اسم صاحب الشركة"));
    if (!country) return setError(t("اختر بلد الشركة"));
    if (city.trim().length < 2) return setError(t("اكتب مدينة الشركة"));
    if (!currency) return setError(t("اختر عملة أسعار شركتك"));
    setError("");
    registerCompany.mutate();
  }

  const registering = registerCompany.isPending;

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-5">
      {onBack && (
        <button type="button" className={ghostBtn} onClick={onBack}>
          <ChevronRight size={18} className="ltr:rotate-180" /> {" "}{t("رجوع")}{" "}</button>
      )}
      <div className="rounded-3xl bg-[var(--navy)] px-5 py-6 text-center text-[var(--on-navy)]">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
          {mode === "login" ? <LogIn size={28} /> : <UserPlus size={28} />}
        </div>
        <h1 className="text-3xl font-black">
          {mode === "login" ? t("دخول الشركات") : t("سجّل شركتك")}
        </h1>
        <p className="mt-2 text-sm font-semibold leading-7 opacity-90">
          {mode === "login"
            ? t("هذا الدخول خاص بأصحاب شركات الكراء لإدارة سياراتهم وحجوزاتهم. الزوار يتصفحون ويحجزون دون أي حساب.")
            : t("لأصحاب شركات الكراء فقط: أنشئ حساب شركتك واعرض سياراتك واستقبل طلبات الحجز. الزوار يحجزون كضيوف دون حساب.")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5">
        <button
          type="button"
          aria-pressed={mode === "login"}
          onClick={() => switchMode("login")}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 text-base font-extrabold ${mode === "login" ? "bg-[var(--navy)] text-[var(--on-navy)]" : "text-[var(--dim)]"}`}
        >
          <LogIn size={19} /> {" "}{t("دخول الشركات")}{" "}</button>
        <button
          type="button"
          aria-pressed={mode === "register"}
          onClick={() => switchMode("register")}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 text-base font-extrabold ${mode === "register" ? "bg-[var(--navy)] text-[var(--on-navy)]" : "text-[var(--dim)]"}`}
        >
          <UserPlus size={19} /> {" "}{t("سجّل شركتك")}{" "}</button>
      </div>

      {error && <Notice kind="error">{error}</Notice>}

      {mode === "login" && showRecovery ? (
        <div className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            {t("استعادة حساب الشركة برقم الهاتف")}
          </h2>
          <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
            {t("اكتب رقم الهاتف المسجل لشركتك. لا توجد رسائل SMS تلقائية حالياً: تراجع إدارة المنصة طلبك وترسل رمز استعادة مؤقتاً إلى رقمك عبر واتساب، وصلاحيته 15 دقيقة من إرساله. لن يظهر الرمز على هذه الشاشة.")}
          </p>
          <PhoneField
            label={t("رقم الهاتف المسجل *")}
            ariaLabel={t("رقم الهاتف المسجل")}
            value={recoveryPhone}
            onChange={setRecoveryPhone}
          />
          <button
            type="button"
            className={`${primaryBtn} w-full`}
            disabled={requestRecovery.isPending}
            onClick={submitRecoveryRequest}
          >
            {requestRecovery.isPending
              ? t("جارٍ الإرسال…")
              : recoveryRequested
                ? t("إعادة طلب رمز الاستعادة")
                : t("اطلب رمز الاستعادة")}
          </button>
          {recoveryRequested && (
            <>
              <Notice kind="success">
                {t("إذا كان هذا الرقم مسجلاً لشركة، سيصلك رمز الاستعادة عبر واتساب من إدارة المنصة بعد مراجعة الطلب. أدخل الرمز هنا مع كلمة سر جديدة.")}
              </Notice>
              <Field label={t("رمز الاستعادة *")}>
                <input
                  {...FIELDS.resetPasswordWithCode.code}
                  aria-label={t("رمز الاستعادة")}
                  className={inputCls}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="123456"
                  dir="ltr"
                />
              </Field>
              <PasswordField
                label={t("كلمة السر الجديدة *")}
                value={newPassword}
                onChange={setNewPassword}
                autoComplete="new-password"
                placeholder={t("6 أحرف على الأقل")}
              />
              <PasswordField
                label={t("تأكيد كلمة السر الجديدة *")}
                value={confirmNewPassword}
                onChange={setConfirmNewPassword}
                autoComplete="new-password"
                placeholder={t("أعد كتابة كلمة السر الجديدة")}
              />
              <button
                type="button"
                className={`${primaryBtn} w-full text-lg`}
                disabled={resetPassword.isPending}
                onClick={submitRecoveryReset}
              >
                {resetPassword.isPending ? t("جارٍ الحفظ…") : t("تعيين كلمة السر والدخول")}
              </button>
            </>
          )}
          <button
            type="button"
            className={ghostBtn}
            onClick={() => {
              setShowRecovery(false);
              setError("");
            }}
          >
            {t("رجوع لتسجيل الدخول")}
          </button>
        </div>
      ) : mode === "login" ? (
        <form
          onSubmit={submitLogin}
          className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
        >
          <Field label={t("رقم الهاتف أو البريد الإلكتروني *")}>
            <input
              {...FIELDS.login.identifier}
              aria-label={t("رقم الهاتف أو البريد الإلكتروني")}
              className={inputCls}
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={t("رقم الهاتف الدولي أو name@example.com")}
            />
          </Field>
          <PasswordField
            label={t("كلمة السر *")}
            value={loginPassword}
            onChange={setLoginPassword}
            autoComplete="current-password"
            placeholder={t("كلمة سر حسابك")}
          />
          <button type="submit" className={`${primaryBtn} w-full text-lg`} disabled={login.isPending}>
            <LogIn size={20} /> {login.isPending ? t("جارٍ تسجيل الدخول…") : t("دخول الشركات")}
          </button>
          <p className="text-center text-sm font-bold text-[var(--dim)]">
            {t("ليس عندك حساب شركة بعد؟")}{" "}
            <button
              type="button"
              className="font-extrabold text-[var(--text)] underline"
              onClick={() => switchMode("register")}
            >
              {t("سجّل شركتك")}{" "}</button>
          </p>
          <p className="text-center text-sm font-bold text-[var(--dim)]">
            <button
              type="button"
              className="font-extrabold text-[var(--text)] underline"
              onClick={() => {
                setShowRecovery(true);
                setError("");
              }}
            >
              {t("نسيت كلمة المرور؟")}
            </button>
          </p>
          <p className="text-center text-xs font-semibold leading-6 text-[var(--dim)]">
            {t("تذكير: الزوار لا يحتاجون حساباً — التصفح والحجز كضيف بالاسم ورقم الهاتف فقط.")}{" "}</p>
        </form>
      ) : (
        <form
          onSubmit={submitRegister}
          className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
        >
            <div className="grid gap-3 md:grid-cols-2">
              <Field label={t("اسم الشركة *")}>
                <input
                  {...FIELDS.registerCompany.name}
                  aria-label={t("اسم الشركة")}
                  className={inputCls}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("مثال: النور لكراء السيارات")}
                />
              </Field>
              <Field label={t("اسم صاحب الشركة *")}>
                <input
                  {...FIELDS.registerCompany.ownerName}
                  aria-label={t("اسم صاحب الشركة")}
                  className={inputCls}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </Field>
              <Field label={t("البلد *")}>
                <CountrySelect
                  ariaLabel={t("بلد الشركة")}
                  value={country}
                  onChange={(code) => {
                    setCountry(code);
                    if (!currencyTouched) {
                      setCurrency(defaultCurrencyForCountry(code));
                    }
                  }}
                />
              </Field>
              <Field label={t("المدينة *")}>
                <CityField
                  ariaLabel={t("مدينة الشركة")}
                  value={city}
                  onChange={setCity}
                  suggestions={Array.from(
                    new Set(
                      state.companies
                        .filter((c) => !country || c.country === country)
                        .map((c) => c.city)
                        .filter(Boolean),
                    ),
                  ).sort()}
                  placeholder={t("اكتب مدينتك")}
                />
              </Field>
              <Field label={t("عملة الأسعار *")}>
                <CurrencySelect
                  ariaLabel={t("عملة أسعار الشركة")}
                  value={currency}
                  onChange={(code) => {
                    setCurrency(code);
                    setCurrencyTouched(true);
                  }}
                />
              </Field>
              <PhoneField
                label={t("واتساب الشركة")}
                ariaLabel={t("واتساب الشركة")}
                value={whatsapp}
                onChange={setWhatsapp}
                defaultCountry={country}
                placeholder={t("نفس رقم الهاتف إن تركته فارغاً")}
              />
            </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <PhoneField
                label={t("رقم الهاتف *")}
                ariaLabel={t("رقم الهاتف")}
                value={phone}
                onChange={setPhone}
                defaultCountry={country}
              />
            </div>
            <Field label={t("البريد الإلكتروني")}>
              <input
                {...FIELDS.registerCompany.email}
                aria-label={t("البريد الإلكتروني")}
                className={inputCls}
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
              />
            </Field>
            <PasswordField
              label={t("كلمة السر *")}
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              placeholder={t("6 أحرف على الأقل")}
            />
            <PasswordField
              label={t("تأكيد كلمة السر *")}
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              placeholder={t("أعد كتابة كلمة السر")}
            />
          </div>

          <div className="space-y-3 rounded-2xl bg-[var(--surface-alt)] p-4">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-[var(--text)]">
                <Crown size={19} /> {" "}{t("باقات الشركات")}{" "}</h2>
              <PlanComparison settings={state.settings} />
              <p className="whitespace-pre-line text-sm font-semibold leading-7 text-[var(--dim)]">
                {state.settings.paymentInstructions ||
                  t("تواصل مع إدارة المنصة لإتمام دفع الاشتراك المدفوع، ثم اكتب مرجع الدفع أدناه.")}
              </p>
              <Field label={t("مرجع دفع الاشتراك المدفوع (إن دفعت الآن)")}>
                <input
                  {...FIELDS.registerCompany.paymentReference}
                  aria-label={t("مرجع دفع الاشتراك")}
                  className={inputCls}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={t("رقم الوصل / التحويل، أو اتركه فارغاً واشترك لاحقاً من لوحة شركتك")}
                />
              </Field>
            <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
              {t("بعد إنشاء الحساب تبقى شركتك «بانتظار موافقة الإدارة» حتى تُعتمد، ويمكنك تجهيز سياراتك من الآن. الباقة المدفوعة تُفعَّل بعد التحقق من الدفع.")}{" "}</p>
          </div>

          <button type="submit" className={`${primaryBtn} w-full text-lg`} disabled={registering}>
            <UserPlus size={20} />
            {registering ? t("جارٍ إنشاء الحساب…") : t("إنشاء حساب الشركة")}
          </button>
          <p className="text-center text-sm font-bold text-[var(--dim)]">
            {t("عندك حساب شركة من قبل؟")}{" "}
            <button
              type="button"
              className="font-extrabold text-[var(--text)] underline"
              onClick={() => switchMode("login")}
            >
              {t("دخول الشركات")}{" "}</button>
          </p>
        </form>
      )}
    </div>
  );
}

function SubscribeBox({
  settings,
  company,
  creds,
  onSaved,
}: {
  settings: Settings;
  company: Dashboard["company"];
  creds: Creds;
  onSaved: () => void;
}) {
  const [reference, setReference] = useState(company.paymentReference);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      api.savePaymentReference({
        companyPhone: creds.phone,
        companyPassword: creds.password,
        sessionToken: creds.token,
        paymentReference: reference.trim(),
      }),
    onSuccess: () => {
      setSaved(true);
      onSaved();
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <section className="space-y-3 rounded-3xl border border-[var(--accent)] bg-amber-50 dark:bg-amber-950/50 p-5">
      <h2 className="flex items-center gap-2 text-xl font-black text-[var(--text)]">
        <Crown size={24} /> {" "}{t("اشترك في الباقة المدفوعة")}{" "}</h2>
      <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
        {money(settings.subscriptionFee, settings.subscriptionCurrency)} {" "}{t("لمدة")}{" "}{settings.subscriptionDays} {" "}{t("يوماً: سيارات منشورة بلا حد (المجانية حتى")}{" "}{settings.freeCarLimit}{t(")، فيديو لكل سيارة (MP4/MOV حتى")}{" "}
        {settings.videoMaxSeconds} {" "}{t("ثانية و")}{mb(settings.videoMaxBytes)}{t(")، وصور حتى")}{" "}
        {settings.paidImageMaxDimension} {" "}{t("بكسل بدل")}{" "}{settings.freeImageMaxDimension}.
      </p>
      <PlanComparison settings={settings} />
      <p className="whitespace-pre-line rounded-2xl bg-[var(--surface)] p-3 text-sm font-semibold leading-7 text-[var(--dim)]">
        {settings.paymentInstructions ||
          t("تواصل مع إدارة المنصة لمعرفة وسيلة الدفع المتاحة في بلدك.")}
      </p>
      <Field label={t("مرجع الدفع (رقم الوصل / التحويل)")}>
        <input
          {...FIELDS.savePaymentReference.paymentReference}
          aria-label={t("مرجع دفع الاشتراك")}
          className={inputCls}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder={t("اكتبه بعد الدفع لتفعّل الإدارة اشتراكك")}
        />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      {saved && (
        <Notice kind="success">
          {t("وصل مرجع الدفع إلى إدارة المنصة. ستُفعَّل باقتك المدفوعة بعد التحقق من الدفع.")}{" "}</Notice>
      )}
      <button
        type="button"
        className={`${primaryBtn} w-full text-lg`}
        disabled={save.isPending || reference.trim().length < 2}
        onClick={() => {
          setError("");
          save.mutate();
        }}
      >
        <Banknote size={20} /> {save.isPending ? t("جارٍ الإرسال…") : t("اشترك الآن — إرسال مرجع الدفع")}
      </button>
    </section>
  );
}

function CarVideoSection({
  car,
  creds,
  settings,
  plan,
  onChanged,
  onSubscribe,
}: {
  car: CarT;
  creds: Creds;
  settings: Settings;
  plan: "free" | "paid";
  onChanged: () => void;
  onSubscribe: () => void;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const auth = {
    companyPhone: creds.phone,
    companyPassword: creds.password,
    sessionToken: creds.token,
  };

  async function upload(file: File) {
    setError("");
    setNotice("");
    const mimeType =
      file.type === "video/quicktime" || file.name.toLowerCase().endsWith(".mov")
        ? "video/quicktime"
        : file.type === "video/mp4" || file.name.toLowerCase().endsWith(".mp4")
          ? "video/mp4"
          : "";
    if (!mimeType) return setError(t("الفيديو يجب أن يكون بصيغة MP4 أو MOV"));
    if (file.size > settings.videoMaxBytes) {
      return setError(t("حجم الفيديو أكبر من الحد المسموح ({0})", mb(settings.videoMaxBytes)));
    }
    setBusy(true);
    setProgress(0);
    let uploadId = "";
    try {
      const meta = await videoMeta(file);
      if (meta.duration > settings.videoMaxSeconds) {
        throw new Error(
          t("مدة الفيديو {0} ثانية، والحد المسموح {1} ثانية", Math.round(meta.duration), settings.videoMaxSeconds),
        );
      }
      const chunkBytes = 2 * 1024 * 1024;
      const totalChunks = Math.ceil(file.size / chunkBytes);
      const started = await api.startVideoUpload({
        ...auth,
        carId: car.id,
        mimeType,
        sizeBytes: file.size,
        durationSeconds: meta.duration,
        totalChunks,
      });
      uploadId = started.uploadId;
      for (let i = 0; i < totalChunks; i++) {
        const slice = file.slice(i * chunkBytes, (i + 1) * chunkBytes);
        const buffer = await slice.arrayBuffer();
        await api.uploadVideoChunk({
          ...auth,
          uploadId,
          chunkIndex: i,
          dataBase64: bytesToBase64(new Uint8Array(buffer)),
        });
        setProgress(Math.round(((i + 1) / totalChunks) * 100));
      }
      const poster = meta.poster ? await fileToBase64(meta.poster) : null;
      await api.finishVideoUpload({
        ...auth,
        uploadId,
        poster: poster ? { dataBase64: poster.dataBase64, mimeType: poster.mimeType } : null,
      });
      setNotice(t("رُفع فيديو السيارة وسيظهر للزبائن في صفحة السيارة"));
      onChanged();
    } catch (e) {
      if (uploadId) {
        api.cancelVideoUpload({ ...auth, uploadId }).catch(() => {});
      }
      setError(errMsg(e));
    } finally {
      setBusy(false);
      setProgress(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeVideo() {
    setBusy(true);
    setError("");
    try {
      await api.deleteCarVideo({ ...auth, carId: car.id });
      setConfirmDelete(false);
      setNotice(t("حُذف فيديو السيارة"));
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (plan !== "paid") {
    return (
      <div className="space-y-2 rounded-2xl bg-[var(--surface-alt)] p-3">
        {car.hasVideo && (
          <p className="text-sm font-bold leading-6 text-[var(--dim)]">
            {t("فيديو هذه السيارة محفوظ لكنه مخفي عن الزبائن حتى تجدد اشتراكك المدفوع.")}{" "}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={ghostBtn}
            aria-label={t("إضافة فيديو لسيارة {0} — مقفل في الباقة المجانية", car.name)}
            onClick={onSubscribe}
          >
            <Lock size={16} /> {" "}{t("إضافة فيديو")}{" "}</button>
          <button type="button" className={primaryBtn} onClick={onSubscribe}>
            <Crown size={17} /> {" "}{t("اشترك الآن")}{" "}</button>
        </div>
        <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
          {t("الفيديو متاح في الباقة المدفوعة (")}{money(settings.subscriptionFee, settings.subscriptionCurrency)} /{" "}
          {settings.subscriptionDays} {" "}{t("يوماً).")}{" "}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl bg-[var(--surface-alt)] p-3">
      {car.video ? (
        <video
          controls
          playsInline
          preload="metadata"
          src={car.video}
          poster={car.videoPoster ?? car.image ?? undefined}
          aria-label={t("فيديو سيارة {0}", car.name)}
          className="aspect-video w-full rounded-xl bg-black object-contain"
        />
      ) : (
        <p className="flex items-center gap-2 text-sm font-bold text-[var(--dim)]">
          <Video size={17} /> {" "}{t("لا فيديو لهذه السيارة بعد. أضف فيديو قصيراً يعرضها للزبائن.")}{" "}</p>
      )}
      {progress !== null && (
        <div>
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("تقدم رفع الفيديو")}
            className="h-3 overflow-hidden rounded-full bg-[var(--border)]"
          >
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-1 text-center text-sm font-extrabold text-[var(--text)]">
            {t("جارٍ رفع الفيديو…")}{" "}{progress}%
          </p>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/quicktime,.mp4,.mov"
        aria-label={t("رفع فيديو سيارة {0}", car.name)}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryBtn}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <Video size={17} /> {car.hasVideo ? t("استبدال الفيديو") : t("إضافة فيديو")}
        </button>
        {car.hasVideo &&
          (confirmDelete ? (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                disabled={busy}
                onClick={() => void removeVideo()}
              >
                {t("تأكيد حذف الفيديو")}{" "}</button>
              <button type="button" className={ghostBtn} onClick={() => setConfirmDelete(false)}>
                {t("تراجع")}{" "}</button>
            </>
          ) : (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} /> {" "}{t("حذف الفيديو")}{" "}</button>
          ))}
      </div>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("فيديو واحد لكل سيارة: MP4 أو MOV، حتى")}{" "}{settings.videoMaxSeconds} {" "}{t("ثانية و")}{" "}{mb(settings.videoMaxBytes)}.
      </p>
    </div>
  );
}

function CompanyDashboardView({
  creds,
  settings,
  citySuggestions,
  onLogout,
}: {
  creds: Creds;
  settings: Settings;
  citySuggestions: string[];
  onLogout: () => void;
}) {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<"cars" | "bookings" | "profile">("cars");
  const [editingCar, setEditingCar] = useState<CarT | "new" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteCarId, setDeleteCarId] = useState<number | null>(null);
  const [showSubscribe, setShowSubscribe] = useState(false);
  const subscribeRef = useRef<HTMLDivElement>(null);
  const openSubscribe = () => {
    setShowSubscribe(true);
    setTimeout(() => subscribeRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const dash = useQuery({
    queryKey: ["dashboard", creds.token],
    queryFn: () =>
      api.companyDashboard({ phone: creds.phone, password: "", sessionToken: creds.token }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["state"] });
  };

  const bookingAction = useMutation({
    mutationFn: async (args: { bookingId: number; status?: BookingT["status"]; del?: boolean }) => {
      if (args.del) {
        return api.deleteBooking({
          companyPhone: creds.phone,
          companyPassword: creds.password,
          sessionToken: creds.token,
          bookingId: args.bookingId,
        });
      }
      return api.updateBookingStatus({
        companyPhone: creds.phone,
        companyPassword: creds.password,
        sessionToken: creds.token,
        bookingId: args.bookingId,
        status: args.status ?? "pending",
      });
    },
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث الحجز")); },
    onError: (e) => setError(errMsg(e)),
  });

  const deleteCar = useMutation({
    mutationFn: (carId: number) =>
      api.deleteCar({ companyPhone: creds.phone, companyPassword: creds.password, sessionToken: creds.token, carId }),
    onSuccess: () => { invalidate(); setDeleteCarId(null); setNotice(t("حُذفت السيارة")); },
    onError: (e) => setError(errMsg(e)),
  });

  if (dash.isPending) {
    return <p className="px-4 pt-10 text-center text-base font-bold text-[var(--dim)]">{t("جارٍ تحميل لوحة شركتك…")}</p>;
  }
  if (dash.error || !dash.data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-8">
        <Notice kind="error">{dash.error ? errMsg(dash.error) : t("تعذر تحميل لوحة الشركة")}</Notice>
        <button type="button" className={primaryBtn} onClick={onLogout}>
          {t("الرجوع لتسجيل الدخول")}{" "}</button>
      </div>
    );
  }

  const { company, cars, bookings } = dash.data;
  const expired =
    company.status === "approved" &&
    company.subscriptionExpiresAt !== null &&
    new Date(company.subscriptionExpiresAt).getTime() < Date.now();
  const pendingBookings = bookings.filter((b) => b.status === "pending").length;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[var(--text)]">{company.name}</h1>
          <p className="text-sm font-semibold text-[var(--dim)]">
            {t("حساب شركة ·")}{" "}{locationLabel(company.city, company.country)} · {company.phone}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <PlanBadge plan={company.plan} />
            <Badge>
              {company.plan === "paid"
                ? t("{0} سيارة منشورة (بلا حد)", company.publishedCarCount)
                : t("{0} من {1} سيارات منشورة", company.publishedCarCount, settings.freeCarLimit)}
            </Badge>
          </div>
        </div>
        <button type="button" className={ghostBtn} onClick={onLogout}>
          <LogOut size={16} /> {" "}{t("تسجيل الخروج")}{" "}</button>
      </div>

      {company.status === "pending" && (
        <Notice kind="info">
          {t("شركتك بانتظار موافقة إدارة المنصة")}{" "}{company.paymentReference
            ? t(" (مرجع دفع الاشتراك المدفوع: {0})", company.paymentReference)
            : ""}
          {t(". يمكنك تجهيز سياراتك من الآن، وستظهر للزبائن فور اعتماد شركتك.")}{" "}</Notice>
      )}
      {company.plan === "paid" && (
        <Notice kind="success">
          {t("باقتك المدفوعة مفعّلة: سيارات بلا حد وفيديو لكل سيارة")}{" "}{company.subscriptionExpiresAt
            ? t("، حتى {0}", fmtDateTime(company.subscriptionExpiresAt))
            : ""}
          .
        </Notice>
      )}
      {company.status === "approved" && company.plan === "free" && !expired && (
        <Notice kind="info">
          {t("أنت على الباقة المجانية: حتى")}{" "}{settings.freeCarLimit} {" "}{t("سيارات منشورة وصور حتى")}{" "}
          {settings.freeImageMaxDimension} {" "}{t("بكسل، وبدون فيديو. اشترك في الباقة المدفوعة (")}{" "}{money(settings.subscriptionFee, settings.subscriptionCurrency)} / {settings.subscriptionDays} {" "}{t("يوماً) لسيارات بلا حد وفيديو لكل سيارة.")}{" "}</Notice>
      )}
      {expired && (
        <Notice kind="error">
          {t("انتهى اشتراكك المدفوع في")}{" "}
          {company.subscriptionExpiresAt ? fmtDateTime(company.subscriptionExpiresAt) : ""} {" "}{t("ورجعت إلى الباقة المجانية. سياراتك باقية منشورة كما هي، وفيديوهاتها مخفية عن الزبائن حتى التجديد، ولا يمكنك نشر سيارات جديدة فوق حد")}{" "}{settings.freeCarLimit} {" "}{t("سيارات.")}{" "}</Notice>
      )}
      {company.plan === "free" && (
        <div ref={subscribeRef}>
          {showSubscribe ? (
            <SubscribeBox
              settings={settings}
              company={company}
              creds={creds}
              onSaved={invalidate}
            />
          ) : (
            <button type="button" className={`${primaryBtn} w-full text-lg`} onClick={openSubscribe}>
              <Crown size={20} /> {" "}{t("اشترك الآن في الباقة المدفوعة —")}{" "}{money(settings.subscriptionFee, settings.subscriptionCurrency)}{" "}
              / {settings.subscriptionDays} {" "}{t("يوماً")}{" "}</button>
          )}
        </div>
      )}
      {(company.status === "rejected" || company.status === "suspended") && (
        <Notice kind="error">
          {t("حساب شركتك")}{" "}{company.status === "rejected" ? t("مرفوض") : t("موقوف")} {" "}{t("— تواصل مع إدارة المنصة.")}{" "}</Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <div className="text-2xl font-black text-[var(--text)]">{cars.length}</div>
          <div className="text-xs font-bold text-[var(--dim)]">{t("سيارة في أسطولك")}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <div className="text-2xl font-black text-[var(--text)]">{pendingBookings}</div>
          <div className="text-xs font-bold text-[var(--dim)]">{t("طلب حجز جديد")}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <div className="text-2xl font-black text-[var(--text)]">{company.completedBookings}</div>
          <div className="text-xs font-bold text-[var(--dim)]">{t("حجز مكتمل")}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <div className="flex items-center justify-center gap-1.5 text-2xl font-black text-[var(--text)]">
            <Star size={20} className="fill-current text-[var(--accent)]" />
            {company.ratingCount > 0 ? avgLabel(company.ratingAverage) : "—"}
          </div>
          <div className="text-xs font-bold text-[var(--dim)]">
            {company.ratingCount > 0
              ? `${t("تقييم شركتك")} (${ratingsCountLabel(company.ratingCount)})`
              : t("لا تقييمات بعد")}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5">
        {(
          [
            ["cars", t("سياراتي")],
            ["bookings", t("الحجوزات{0}", pendingBookings ? ` (${pendingBookings})` : "")],
            ["profile", t("ملف الشركة")],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={section === v}
            onClick={() => setSection(v)}
            className={`rounded-xl py-2.5 text-sm font-extrabold ${section === v ? "bg-[var(--navy)] text-[var(--on-navy)]" : "text-[var(--dim)]"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {section === "cars" && (
        <div className="space-y-4">
          {company.plan === "free" && company.publishedCarCount >= settings.freeCarLimit && (
            <div className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 p-4">
              <p className="text-sm font-extrabold leading-7 text-amber-900 dark:text-amber-100">
                {t("وصلت إلى حد الباقة المجانية:")}{" "}{company.publishedCarCount} {" "}{t("من")}{" "}
                {settings.freeCarLimit} {" "}{t("سيارات منشورة. سياراتك الحالية باقية منشورة، ولنشر سيارات إضافية اشترك في الباقة المدفوعة.")}{" "}</p>
              <button type="button" className={primaryBtn} onClick={openSubscribe}>
                <Crown size={18} /> {" "}{t("اشترك الآن")}{" "}</button>
            </div>
          )}
          {editingCar === null && (
            <button type="button" className={`${primaryBtn} w-full`} onClick={() => setEditingCar("new")}>
              <Plus size={19} /> {" "}{t("إضافة سيارة بأسعارك")}{" "}{company.plan === "free"
                ? t(" ({0} من {1} منشورة)", company.publishedCarCount, settings.freeCarLimit)
                : ""}
            </button>
          )}
          {editingCar !== null && (
            <CarForm
              initial={editingCar === "new" ? null : editingCar}
              creds={creds}
              settings={settings}
              plan={company.plan}
              company={company}
              citySuggestions={citySuggestions}
              onDone={() => { setEditingCar(null); setNotice(t("حُفظت السيارة")); }}
              onCancel={() => setEditingCar(null)}
            />
          )}
          {cars.length === 0 && editingCar === null ? (
            <div className="space-y-3 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <Car size={52} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
              <h2 className="text-lg font-extrabold text-[var(--text)]">{t("أسطولك فارغ")}</h2>
              <p className="text-sm font-semibold text-[var(--dim)]">
                {t("أضف أول سيارة بسعرها ومواصفاتها وصورتها لتبدأ استقبال الحجوزات بعد اعتماد شركتك.")}{" "}</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {cars.map((car) => (
                <article key={car.id} className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
                  {car.image ? (
                    <img src={car.image} alt={car.name} className="h-40 w-full object-cover" />
                  ) : (
                    <div className="flex h-40 w-full items-center justify-center bg-[var(--navy)] text-[var(--accent)]">
                      <Car size={60} strokeWidth={1.2} />
                    </div>
                  )}
                  <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-extrabold text-[var(--text)]">{car.name}</h3>
                      <div className="text-end">
                        <span className="text-xl font-black text-[var(--text)]">{money(car.dailyPrice, car.companyCurrency)}</span>
                        <span className="text-xs font-bold text-[var(--dim)]"> {" "}{t("/ يوم")}</span>
                      </div>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <RatingSummary rating={car} label={t("تقييم السيارة:")} />
                      {car.completedBookings > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--green)]">
                          <CheckCircle2 size={14} />
                          {t("{0} حجز مكتمل لهذه السيارة", car.completedBookings)}
                        </span>
                      )}
                    </p>
                    <CarSpecs car={car} />
                    <div className="flex flex-wrap gap-2">
                      <Badge tone="amber">{t(CATEGORIES[car.category] ?? car.category)}</Badge>
                      {car.available ? <Badge tone="green">{t("متاحة")}</Badge> : <Badge tone="red">{t("غير متاحة")}</Badge>}
                      {car.insuranceIncluded && <Badge tone="green">{t("تأمين مشمول")}</Badge>}
                      {car.freeDelivery && <Badge tone="green">{t("توصيل مجاني")}</Badge>}
                    </div>
                    <CarVideoSection
                      car={car}
                      creds={creds}
                      settings={settings}
                      plan={company.plan}
                      onChanged={invalidate}
                      onSubscribe={openSubscribe}
                    />
                    <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                      <button type="button" className={ghostBtn} onClick={() => setEditingCar(car)}>
                        <Pencil size={16} /> {" "}{t("تعديل")}{" "}</button>
                      {deleteCarId === car.id ? (
                        <>
                          <button
                            type="button"
                            className="inline-flex items-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                            disabled={deleteCar.isPending}
                            onClick={() => deleteCar.mutate(car.id)}
                          >
                            {t("تأكيد حذف السيارة")}{" "}</button>
                          <button type="button" className={ghostBtn} onClick={() => setDeleteCarId(null)}>
                            {t("تراجع")}{" "}</button>
                        </>
                      ) : (
                        <button type="button" className={ghostBtn} onClick={() => setDeleteCarId(car.id)}>
                          <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {section === "bookings" && (
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <ClipboardList size={52} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
              <h2 className="text-lg font-extrabold text-[var(--text)]">{t("لا حجوزات بعد")}</h2>
              <p className="text-sm font-semibold text-[var(--dim)]">
                {t("طلبات حجز الزبائن لسياراتك ستظهر هنا لتأكيدها أو إلغائها.")}{" "}</p>
            </div>
          ) : (
            bookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                canManage
                busy={bookingAction.isPending}
                onStatus={(status) => bookingAction.mutate({ bookingId: b.id, status })}
                onDelete={() => bookingAction.mutate({ bookingId: b.id, del: true })}
              />
            ))
          )}
        </div>
      )}

      {section === "profile" && (
        <CompanyProfileForm
          key={company.id}
          company={company}
          creds={creds}
          citySuggestions={citySuggestions}
          onSaved={() => { invalidate(); setNotice(t("حُفظ ملف الشركة")); }}
        />
      )}
    </div>
  );
}

function CompanyProfileForm({
  company,
  creds,
  citySuggestions,
  onSaved,
}: {
  company: Dashboard["company"];
  creds: Creds;
  citySuggestions: string[];
  onSaved: () => void;
}) {
  const [name, setName] = useState(company.name);
  const [ownerName, setOwnerName] = useState(company.ownerName);
  const [country, setCountry] = useState(company.country);
  const [city, setCity] = useState(company.city);
  const [currency, setCurrency] = useState(company.currency);
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [whatsapp, setWhatsapp] = useState(company.whatsapp);
  const [email, setEmail] = useState(company.email);
  const [deliveryFee, setDeliveryFee] = useState(String(company.deliveryFee));
  const [depositAmount, setDepositAmount] = useState(String(company.depositAmount));
  const [includedKm, setIncludedKm] = useState(String(company.includedKmPerDay));
  const [cancellation, setCancellation] = useState(company.cancellationPolicy);
  const [insuranceNote, setInsuranceNote] = useState(company.insuranceNote);
  const [paymentReference, setPaymentReference] = useState(company.paymentReference);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.saveCompanyProfile({
        companyPhone: creds.phone,
        companyPassword: creds.password,
        sessionToken: creds.token,
        name: name.trim(),
        ownerName: ownerName.trim(),
        country,
        city: city.trim(),
        currency,
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        deliveryFee: Number(deliveryFee) || 0,
        depositAmount: Number(depositAmount) || 0,
        includedKmPerDay: Number(includedKm) || 0,
        cancellationPolicy: cancellation.trim(),
        insuranceNote: insuranceNote.trim(),
        paymentReference: paymentReference.trim(),
      }),
    onSuccess: onSaved,
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) return setError(t("اكتب اسم الشركة"));
        if (!country) return setError(t("اختر بلد الشركة"));
        if (city.trim().length < 2) return setError(t("اكتب المدينة"));
        if (!currency) return setError(t("اختر عملة أسعار شركتك"));
        if (depositAmount.trim() === "" || Number(depositAmount) < 0 || Number.isNaN(Number(depositAmount)))
          return setError(t("اكتب مبلغ الوديعة (0 إذا لا توجد وديعة)"));
        if (includedKm.trim() === "" || Number(includedKm) < 0 || Number.isNaN(Number(includedKm)))
          return setError(t("اكتب الكيلومترات المشمولة يومياً (0 إذا غير محدودة)"));
        if (cancellation.trim().length < 3) return setError(t("اكتب سياسة الإلغاء"));
        if (insuranceNote.trim().length < 3) return setError(t("اكتب ملاحظة التأمين"));
        setError("");
        save.mutate();
      }}
      className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
    >
      <h2 className="text-lg font-extrabold text-[var(--text)]">{t("ملف الشركة وشروط الكراء")}</h2>
      {!company.termsCompleted && (
        <Notice kind="info">
          {t("أكمل شروط شركتك الإلزامية (الوديعة، الكيلومترات المشمولة، سياسة الإلغاء، ملاحظة التأمين) حتى تظهر قيم حقيقية في بطاقات سياراتك بدل «اسأل الشركة».")}
        </Notice>
      )}
      {(!company.country || !company.currency) && (
        <Notice kind="info">
          {t("حدّد بلد شركتك وعملة أسعارك حتى تظهر سياراتك للزبائن في بلدك وبعملتك الصحيحة.")}
        </Notice>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("اسم الشركة *")}>
          <input {...FIELDS.saveCompanyProfile.name} aria-label={t("اسم الشركة")} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("اسم صاحب الشركة")}>
          <input {...FIELDS.saveCompanyProfile.ownerName} aria-label={t("اسم صاحب الشركة")} className={inputCls} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
        </Field>
        <Field label={t("البلد *")}>
          <CountrySelect
            ariaLabel={t("بلد الشركة")}
            value={country}
            onChange={(code) => {
              setCountry(code);
              if (!currencyTouched && !currency) {
                setCurrency(defaultCurrencyForCountry(code));
              }
            }}
          />
        </Field>
        <Field label={t("المدينة *")}>
          <CityField
            ariaLabel={t("مدينة الشركة")}
            value={city}
            onChange={setCity}
            suggestions={citySuggestions}
            placeholder={t("اكتب مدينتك")}
          />
        </Field>
        <Field label={t("عملة الأسعار *")}>
          <CurrencySelect
            ariaLabel={t("عملة أسعار الشركة")}
            value={currency}
            onChange={(code) => {
              setCurrency(code);
              setCurrencyTouched(true);
            }}
          />
        </Field>
        <PhoneField
          label={t("واتساب")}
          ariaLabel={t("واتساب الشركة")}
          value={whatsapp}
          onChange={setWhatsapp}
          defaultCountry={country}
        />
        <Field label={t("البريد الإلكتروني")}>
          <input {...FIELDS.saveCompanyProfile.email} aria-label={t("البريد الإلكتروني للشركة")} className={inputCls} inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" />
        </Field>
        <Field label={t("مرجع دفع الاشتراك")}>
          <input {...FIELDS.saveCompanyProfile.paymentReference} aria-label={t("مرجع دفع الاشتراك")} className={inputCls} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder={t("رقم الوصل / التحويل")} />
        </Field>
        <Field label={t("رسوم التوصيل ({0})", currency || t("عملة شركتك"))}>
          <input {...FIELDS.saveCompanyProfile.deliveryFee} aria-label={t("رسوم التوصيل")} className={inputCls} inputMode="numeric" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} />
        </Field>
        <Field label={t("مبلغ الوديعة ({0}) *", currency || t("عملة شركتك"))}>
          <input {...FIELDS.saveCompanyProfile.depositAmount} aria-label={t("مبلغ الوديعة")} className={inputCls} inputMode="numeric" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} placeholder={t("0 = بدون وديعة")} />
        </Field>
        <Field label={t("كيلومترات مشمولة يومياً *")}>
          <input {...FIELDS.saveCompanyProfile.includedKmPerDay} aria-label={t("كيلومترات مشمولة يومياً")} className={inputCls} inputMode="numeric" value={includedKm} onChange={(e) => setIncludedKm(e.target.value)} placeholder={t("0 = كيلومترات غير محدودة")} />
        </Field>
      </div>
      <Field label={t("سياسة الإلغاء *")}>
        <textarea {...FIELDS.saveCompanyProfile.cancellationPolicy} aria-label={t("سياسة الإلغاء")} className={inputCls} rows={2} value={cancellation} onChange={(e) => setCancellation(e.target.value)} placeholder={t("مثال: إلغاء مجاني قبل 24 ساعة من الاستلام")} />
      </Field>
      <Field label={t("ملاحظة التأمين *")}>
        <textarea {...FIELDS.saveCompanyProfile.insuranceNote} aria-label={t("ملاحظة التأمين")} className={inputCls} rows={2} value={insuranceNote} onChange={(e) => setInsuranceNote(e.target.value)} placeholder={t("مثال: تأمين شامل مع تحمل قدره…")} />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="submit" className={`${primaryBtn} w-full`} disabled={save.isPending}>
        {save.isPending ? t("جارٍ الحفظ…") : t("حفظ ملف الشركة")}
      </button>
    </form>
  );
}

function AdminView({ state }: { state: State }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteCompanyId, setDeleteCompanyId] = useState<number | null>(null);
  const [section, setSection] = useState<"companies" | "bookings" | "cars" | "reviews" | "recoveries" | "settings">("companies");
  const [issuedCodes, setIssuedCodes] = useState<Record<number, { code: string; expiresAt: string }>>({});

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const companyAction = useMutation({
    mutationFn: (args: { companyId: number; action: "approve" | "reject" | "suspend" | "extend" | "expire" }) =>
      api.adminSetCompanyStatus(args),
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث حالة الشركة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const deleteCompany = useMutation({
    mutationFn: (companyId: number) => api.adminDeleteCompany({ companyId }),
    onSuccess: () => { invalidate(); setDeleteCompanyId(null); setNotice(t("حُذفت الشركة وسياراتها وحجوزاتها")); },
    onError: (e) => setError(errMsg(e)),
  });
  const bookingAction = useMutation({
    mutationFn: async (args: { bookingId: number; status?: BookingT["status"]; del?: boolean }) => {
      if (args.del) {
        return api.deleteBooking({ companyPhone: "", companyPassword: "", bookingId: args.bookingId });
      }
      return api.updateBookingStatus({
        companyPhone: "",
        companyPassword: "",
        bookingId: args.bookingId,
        status: args.status ?? "pending",
      });
    },
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث الحجز")); },
    onError: (e) => setError(errMsg(e)),
  });
  const deleteCar = useMutation({
    mutationFn: (car: CarT) =>
      api.deleteCar({ companyPhone: "", companyPassword: "", companyId: car.companyId, carId: car.id }),
    onSuccess: () => { invalidate(); setNotice(t("حُذفت السيارة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const issueRecovery = useMutation({
    mutationFn: (recoveryId: number) => api.adminIssueRecoveryCode({ recoveryId }),
    onSuccess: (res, recoveryId) => {
      setIssuedCodes((prev) => ({
        ...prev,
        [recoveryId]: { code: res.code, expiresAt: res.expiresAt },
      }));
      invalidate();
      setNotice(t("أُصدر رمز الاستعادة — أرسله الآن عبر واتساب، صلاحيته 15 دقيقة."));
    },
    onError: (e) => setError(errMsg(e)),
  });
  const dismissRecovery = useMutation({
    mutationFn: (recoveryId: number) => api.adminDismissRecovery({ recoveryId }),
    onSuccess: () => { invalidate(); setNotice(t("أُلغي طلب الاستعادة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const moderateReview = useMutation({
    mutationFn: (args: { reviewId: number; action: "hide" | "show" | "delete" }) =>
      api.adminModerateReview(args),
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث التقييم")); },
    onError: (e) => setError(errMsg(e)),
  });

  const pending = state.adminCompanies.filter((c) => c.status === "pending");
  const approved = state.adminCompanies.filter((c) => c.status === "approved");
  const pendingBookings = state.adminBookings.filter((b) => b.status === "pending").length;
  const revenueByCurrency = new Map<string, number>();
  for (const b of state.adminBookings) {
    if (b.status === "confirmed" || b.status === "completed") {
      revenueByCurrency.set(b.currency, (revenueByCurrency.get(b.currency) ?? 0) + b.total);
    }
  }
  const revenueLabel =
    revenueByCurrency.size === 0
      ? money(0, state.settings.subscriptionCurrency)
      : Array.from(revenueByCurrency.entries())
          .map(([currency, total]) => money(total, currency))
          .join(" · ");

  const renderCompany = (c: AdminCompanyT) => {
              const st = COMPANY_STATUS[c.status] ?? COMPANY_STATUS.pending!;
              const expired =
                c.status === "approved" &&
                c.subscriptionExpiresAt !== null &&
                new Date(c.subscriptionExpiresAt).getTime() < Date.now();
              return (
                <article key={c.id} className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[var(--text)]">{c.name}</h2>
                      <p className="text-sm font-semibold text-[var(--dim)]">
                        {c.ownerName} · {locationLabel(c.city, c.country)} {" "}{t("· سجلت")}{" "}{fmtDateTime(c.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${expired ? "bg-red-100 text-red-700" : st.cls}`}>
                        {expired ? t("اشتراك مدفوع منتهٍ (مجاني الآن)") : t(st.label)}
                      </span>
                      <PlanBadge plan={c.plan} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm font-semibold text-[var(--dim)]">
                    <span>{t("الهاتف:")}{" "}{c.phone}</span>
                    <span>{t("السيارات:")}{" "}{c.publishedCarCount} {" "}{t("منشورة /")}{" "}{c.carCount} {" "}{t("كلها")}</span>
                    <span>{t("حجوزات مكتملة:")}{" "}{c.completedBookings}</span>
                    <span>
                      {t("الاشتراك حتى:")}{" "}
                      {c.subscriptionExpiresAt ? fmtDateTime(c.subscriptionExpiresAt) : t("غير مفعّل")}
                    </span>
                    {c.email && <span>{t("البريد:")}{" "}{c.email}</span>}
                    <span className={c.paymentReference ? "text-[var(--green)]" : ""}>
                      {t("مرجع الدفع:")}{" "}{c.paymentReference || t("لم يُدخل بعد")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a className={ghostBtn} href={`tel:${c.phone}`} aria-label={t("الاتصال بـ{0}", c.name)}>
                      <Phone size={16} /> {" "}{t("اتصال")}{" "}</a>
                    <a
                      className={ghostBtn}
                      href={waLink(c.whatsapp || c.phone, t("مرحباً {0}، بخصوص اشتراككم في منصة تأجير السيارات", c.name))}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("مراسلة {0} واتساب", c.name)}
                    >
                      <MessageCircle size={16} /> {" "}{t("واتساب")}{" "}</a>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                    {c.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className={primaryBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "approve" })}
                        >
                          <CheckCircle2 size={18} /> {" "}{t("اعتماد بالباقة المجانية")}{" "}</button>
                        <button
                          type="button"
                          className={navyBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "extend" })}
                        >
                          <Crown size={18} /> {" "}{t("اعتماد + تفعيل المدفوعة")}{" "}{state.settings.subscriptionDays} {" "}{t("يوماً")}{" "}</button>
                        <button
                          type="button"
                          className={ghostBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "reject" })}
                        >
                          <XCircle size={16} /> {" "}{t("رفض")}{" "}</button>
                      </>
                    )}
                    {c.status === "approved" && (
                      <>
                        <button
                          type="button"
                          className={primaryBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "extend" })}
                        >
                          <Banknote size={18} />{" "}
                          {c.plan === "paid"
                            ? t("تمديد المدفوعة {0} يوماً", state.settings.subscriptionDays)
                            : t("تفعيل المدفوعة {0} يوماً", state.settings.subscriptionDays)}
                        </button>
                        {c.plan === "paid" && (
                          <button
                            type="button"
                            className={ghostBtn}
                            disabled={companyAction.isPending}
                            onClick={() => companyAction.mutate({ companyId: c.id, action: "expire" })}
                          >
                            {t("إنهاء المدفوعة (رجوع للمجانية)")}{" "}</button>
                        )}
                        <button
                          type="button"
                          className={ghostBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "suspend" })}
                        >
                          {t("إيقاف")}{" "}</button>
                      </>
                    )}
                    {(c.status === "suspended" || c.status === "rejected") && (
                      <button
                        type="button"
                        className={primaryBtn}
                        disabled={companyAction.isPending}
                        onClick={() => companyAction.mutate({ companyId: c.id, action: "approve" })}
                      >
                        <CheckCircle2 size={18} /> {" "}{t("إعادة تفعيل بالباقة المجانية")}{" "}</button>
                    )}
                    {deleteCompanyId === c.id ? (
                      <>
                        <button
                          type="button"
                          className="inline-flex items-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                          disabled={deleteCompany.isPending}
                          onClick={() => deleteCompany.mutate(c.id)}
                        >
                          {t("تأكيد حذف الشركة نهائياً")}{" "}</button>
                        <button type="button" className={ghostBtn} onClick={() => setDeleteCompanyId(null)}>
                          {t("تراجع")}{" "}</button>
                      </>
                    ) : (
                      <button type="button" className={ghostBtn} onClick={() => setDeleteCompanyId(c.id)}>
                        <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
                    )}
                  </div>
                </article>
              );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
      <h1 className="flex items-center gap-2 text-2xl font-black text-[var(--text)]">
        <LayoutDashboard size={26} /> {" "}{t("إدارة المنصة")}{" "}</h1>
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}
      <section
        aria-label={t("طلبات بانتظار الموافقة")}
        className={`space-y-3 rounded-3xl border-2 p-4 ${
          pending.length > 0
            ? "border-[var(--accent)] bg-amber-50 dark:bg-amber-950/50"
            : "border-[var(--border)] bg-[var(--surface)]"
        }`}
      >
        <h2 className="flex flex-wrap items-center gap-2 text-xl font-black text-[var(--text)]">
          <ClipboardList size={24} />
          {t("طلبات بانتظار الموافقة")}
          <span
            aria-label={t("{0} طلب بانتظار الموافقة", pending.length)}
            className={`rounded-full px-3 py-0.5 text-base font-black ${
              pending.length > 0
                ? "bg-[var(--red)] text-white"
                : "bg-[var(--surface-alt)] text-[var(--dim)]"
            }`}
          >
            {num(pending.length)}
          </span>
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm font-bold text-[var(--dim)]">
            {t("لا طلبات شركات بانتظار الموافقة الآن. طلبات الشركات الجديدة ستظهر هنا فور تسجيلها.")}
          </p>
        ) : (
          <>
            <p className="text-sm font-bold leading-7 text-[var(--dim)]">
              {t("اعتمد كل شركة بالباقة المجانية، أو تحقق من مرجع الدفع وفعّل باقتها المدفوعة، أو ارفض الطلب.")}
            </p>
            {pending.map(renderCompany)}
          </>
        )}
        <p className="border-t border-[var(--border)] pt-3 text-sm font-semibold leading-7 text-[var(--dim)]">
          {t("الزوار لا يحتاجون حساباً ولا موافقة: يتصفحون ويحجزون كضيوف بالاسم ورقم الهاتف. الموافقة للشركات فقط.")}
        </p>
      </section>
      <div className="grid grid-cols-2 gap-2 text-center md:grid-cols-5">
        {[
          [num(state.adminCompanies.length), t("شركة مسجلة")],
          [num(approved.length), t("شركة معتمدة")],
          [num(state.adminCars.length), t("سيارة")],
          [num(pendingBookings), t("طلب حجز جديد")],
          [revenueLabel, t("قيمة حجوزات مؤكدة")],
        ].map(([v, l]) => (
          <div key={l} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
            <div className="text-xl font-black text-[var(--text)]">{v}</div>
            <div className="text-xs font-bold text-[var(--dim)]">{l}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 sm:grid-cols-6">
        {(
          [
            ["companies", t("الشركات")],
            ["bookings", t("الحجوزات")],
            ["cars", t("السيارات")],
            ["reviews", t("التقييمات")],
            ["recoveries", t("استعادة الحساب")],
            ["settings", t("الإعدادات")],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={section === v}
            onClick={() => setSection(v)}
            className={`rounded-xl px-1 py-2.5 text-sm font-extrabold ${section === v ? "bg-[var(--navy)] text-[var(--on-navy)]" : "text-[var(--dim)]"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {section === "companies" && (
        <div className="space-y-4">
          {state.adminCompanies.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <Store size={52} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
              <h2 className="text-lg font-extrabold text-[var(--text)]">{t("لا شركات مسجلة بعد")}</h2>
              <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
                {t("شارك رابط المنصة مع شركات الكراء لينشئوا حساب شركة من زر «سجّل شركتك» (مجاني حتى")}{" "}{state.settings.freeCarLimit} {" "}{t("سيارات، أو مدفوع")}{" "}
                {money(state.settings.subscriptionFee, state.settings.subscriptionCurrency)} / {state.settings.subscriptionDays} {" "}{t("يوماً)، وستظهر طلباتهم هنا للاعتماد وتفعيل الاشتراك بعد التحقق من الدفع.")}{" "}</p>
            </div>
          ) : (
            state.adminCompanies
              .filter((c) => c.status !== "pending")
              .map(renderCompany)          )}
        </div>
      )}

      {section === "bookings" && (
        <div className="space-y-4">
          {state.adminBookings.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا حجوزات على المنصة بعد.")}{" "}</p>
          ) : (
            state.adminBookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                canManage
                busy={bookingAction.isPending}
                onStatus={(status) => bookingAction.mutate({ bookingId: b.id, status })}
                onDelete={() => bookingAction.mutate({ bookingId: b.id, del: true })}
              />
            ))
          )}
        </div>
      )}

      {section === "cars" && (
        <div className="space-y-3">
          {state.adminCars.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا سيارات على المنصة بعد.")}{" "}</p>
          ) : (
            state.adminCars.map((car) => (
              <article key={car.id} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                {car.image ? (
                  <img src={car.image} alt={car.name} className="h-16 w-24 shrink-0 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--accent)]">
                    <Car size={30} />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-extrabold text-[var(--text)]">{car.name}</h3>
                  <p className="text-sm font-semibold text-[var(--dim)]">
                    {car.companyName} · {locationLabel(car.city, car.companyCountry)} · {money(car.dailyPrice, car.companyCurrency)}{t("/يوم ·")}{" "}
                    {car.available ? t("متاحة") : t("غير متاحة")}
                  </p>
                </div>
                <button
                  type="button"
                  className={ghostBtn}
                  aria-label={t("حذف سيارة {0}", car.name)}
                  disabled={deleteCar.isPending}
                  onClick={() => deleteCar.mutate(car)}
                >
                  <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
              </article>
            ))
          )}
        </div>
      )}

      {section === "reviews" && (
        <div className="space-y-3">
          {state.adminReviews.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا تقييمات على المنصة بعد. تظهر هنا تقييمات الزبائن بعد إتمام حجوزاتهم، ويمكنك إخفاء أو حذف أي تقييم مسيء.")}{" "}
            </p>
          ) : (
            state.adminReviews.map((r) => (
              <article
                key={r.id}
                className={`space-y-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm ${r.hidden ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-[var(--text)]">{r.customerName}</span>
                  <Stars value={r.stars} size={14} />
                  {r.hidden && <Badge tone="red">{t("مخفي")}</Badge>}
                  <span className="text-xs font-semibold text-[var(--dim)]">
                    {r.companyName} · {r.carName} · {t("حجز #{0}", r.bookingId)} ·{" "}
                    {fmtDateTime(r.createdAt)}
                  </span>
                </div>
                {r.comment && (
                  <p className="text-sm font-semibold leading-6 text-[var(--dim)]">{r.comment}</p>
                )}
                <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                  {r.hidden ? (
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={moderateReview.isPending}
                      onClick={() => moderateReview.mutate({ reviewId: r.id, action: "show" })}
                    >
                      <Eye size={16} /> {t("إظهار التقييم")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={moderateReview.isPending}
                      onClick={() => moderateReview.mutate({ reviewId: r.id, action: "hide" })}
                    >
                      <EyeOff size={16} /> {t("إخفاء التقييم")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={ghostBtn}
                    disabled={moderateReview.isPending}
                    onClick={() => moderateReview.mutate({ reviewId: r.id, action: "delete" })}
                  >
                    <Trash2 size={16} /> {t("حذف التقييم")}
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {section === "recoveries" && (
        <div className="space-y-3">
          <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
            {t("طلبات استعادة حساب الشركات برقم الهاتف. لا توجد رسائل SMS تلقائية: أصدر الرمز هنا ثم أرسله إلى الشركة عبر واتساب. الرمز صالح 15 دقيقة ولا يظهر لطالب الاستعادة على الشاشة.")}
          </p>
          {state.adminRecoveries.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا طلبات استعادة حساب معلقة.")}
            </p>
          ) : (
            state.adminRecoveries.map((r) => {
              const issued = issuedCodes[r.id];
              return (
                <article
                  key={r.id}
                  className="space-y-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[var(--text)]">{r.companyName}</span>
                    <span className="text-sm font-semibold text-[var(--dim)]" dir="ltr">{r.phone}</span>
                    <span className="text-xs font-semibold text-[var(--dim)]">
                      {fmtDateTime(r.createdAt)}
                      {r.issued
                        ? ` · ${t("أُصدر رمز، ينتهي {0}", r.expiresAt ? fmtDateTime(r.expiresAt) : "")}`
                        : ` · ${t("بانتظار إصدار الرمز")}`}
                    </span>
                  </div>
                  {issued && (
                    <p className="rounded-2xl bg-[var(--surface-alt)] px-3 py-2 text-sm font-extrabold text-[var(--text)]">
                      {t("رمز الاستعادة:")} <span dir="ltr">{issued.code}</span>
                      {" · "}
                      {t("ينتهي {0}", fmtDateTime(issued.expiresAt))}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={issueRecovery.isPending}
                      onClick={() => issueRecovery.mutate(r.id)}
                    >
                      {r.issued ? t("إصدار رمز جديد") : t("إصدار رمز الاستعادة")}
                    </button>
                    {issued && (
                      <a
                        className={navyBtn}
                        href={waLink(
                          r.whatsapp || r.phone,
                          t(
                            "مرحباً {0}، رمز استعادة حساب شركتكم في منصة كراء كار هو {1}. صالح 15 دقيقة. أدخلوه في شاشة «نسيت كلمة المرور؟» مع كلمة سر جديدة، ولا تشاركوه مع أي شخص.",
                            r.companyName,
                            issued.code,
                          ),
                        )}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t("إرسال رمز الاستعادة إلى {0} عبر واتساب", r.companyName)}
                      >
                        <MessageCircle size={16} /> {t("إرسال الرمز عبر واتساب")}
                      </a>
                    )}
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={dismissRecovery.isPending}
                      onClick={() => dismissRecovery.mutate(r.id)}
                    >
                      {t("إلغاء الطلب")}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {section === "settings" && (
        <AdminSettingsForm
          key={JSON.stringify(state.settings)}
          state={state}
          onSaved={() => { invalidate(); setNotice(t("حُفظت إعدادات المنصة")); }}
        />
      )}
    </div>
  );
}

function AdminSettingsForm({ state, onSaved }: { state: State; onSaved: () => void }) {
  const [fee, setFee] = useState(String(state.settings.subscriptionFee));
  const [feeCurrency, setFeeCurrency] = useState(state.settings.subscriptionCurrency);
  const [days, setDays] = useState(String(state.settings.subscriptionDays));
  const [instructions, setInstructions] = useState(state.settings.paymentInstructions);
  const [discount, setDiscount] = useState(String(state.settings.firstBookingDiscountPercent));
  const [freeCarLimit, setFreeCarLimit] = useState(String(state.settings.freeCarLimit));
  const [freeImageDim, setFreeImageDim] = useState(String(state.settings.freeImageMaxDimension));
  const [freeImageMb, setFreeImageMb] = useState(String(state.settings.freeImageMaxBytes / 1024 / 1024));
  const [paidImageDim, setPaidImageDim] = useState(String(state.settings.paidImageMaxDimension));
  const [paidImageMb, setPaidImageMb] = useState(String(state.settings.paidImageMaxBytes / 1024 / 1024));
  const [brandName, setBrandName] = useState(state.settings.brandName);
  const [brandLatin, setBrandLatin] = useState(state.settings.brandLatin);
  const [supportWhatsapp, setSupportWhatsapp] = useState(state.settings.supportWhatsapp);
  const [statsMinCompanies, setStatsMinCompanies] = useState(String(state.settings.statsMinCompanies));
  const [statsMinCars, setStatsMinCars] = useState(String(state.settings.statsMinCars));
  const [statsMinCities, setStatsMinCities] = useState(String(state.settings.statsMinCities));
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      MAJOR_CURRENCIES.map((code) => [code, String(state.settings.exchangeRates[code] ?? "")]),
    ),
  );
  const [videoSeconds, setVideoSeconds] = useState(String(state.settings.videoMaxSeconds));
  const [videoMb, setVideoMb] = useState(String(state.settings.videoMaxBytes / 1024 / 1024));
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveSettings({
        brandName: brandName.trim(),
        brandLatin: brandLatin.trim(),
        supportWhatsapp: supportWhatsapp.trim(),
        statsMinCompanies: Number(statsMinCompanies) || 0,
        statsMinCars: Number(statsMinCars) || 0,
        statsMinCities: Number(statsMinCities) || 0,
        exchangeRates: Object.fromEntries(
          Object.entries(rates)
            .map(([code, value]) => [code, Number(value)] as const)
            .filter(([, value]) => Number.isFinite(value) && value > 0),
        ),
        subscriptionFee: Number(fee) || 0,
        subscriptionCurrency: feeCurrency,
        subscriptionDays: Number(days) || 30,
        paymentInstructions: instructions.trim(),
        firstBookingDiscountPercent: Number(discount) || 0,
        freeCarLimit: Number(freeCarLimit) || 0,
        freeImageMaxDimension: Number(freeImageDim) || 1280,
        freeImageMaxBytes: Math.round((Number(freeImageMb) || 1) * 1024 * 1024),
        paidImageMaxDimension: Number(paidImageDim) || 2560,
        paidImageMaxBytes: Math.round((Number(paidImageMb) || 5) * 1024 * 1024),
        videoMaxSeconds: Number(videoSeconds) || 60,
        videoMaxBytes: Math.round((Number(videoMb) || 100) * 1024 * 1024),
      }),
    onSuccess: onSaved,
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (brandName.trim().length < 1) return setError(t("اكتب اسم المنصة"));
        if (!feeCurrency) return setError(t("اختر عملة الاشتراك — يجب أن يظهر السعر دائماً بعملته"));
        if (!Number(days) || Number(days) < 1) return setError(t("اكتب مدة الاشتراك بالأيام"));
        setError("");
        save.mutate();
      }}
      className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
    >
      <h2 className="text-lg font-extrabold text-[var(--text)]">{t("إعدادات الاشتراك والباقات والدفع")}</h2>
      <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
        {t("كل حدود الباقتين المجانية والمدفوعة من مكان واحد هنا، وتُفرض على الخادم. عدّل سعر الاشتراك الرمزي وعملته ومدته وتعليمات الدفع وحدود السيارات والصور والفيديو كما يناسبك.")}{" "}</p>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("هوية المنصة والدعم")}</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("اسم المنصة")}>
          <input {...FIELDS.adminSaveSettings.brandName} aria-label={t("اسم المنصة")} className={inputCls} value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="كراء كار" />
        </Field>
        <Field label={t("الاسم بالأحرف اللاتينية")}>
          <input {...FIELDS.adminSaveSettings.brandLatin} aria-label={t("اسم المنصة بالأحرف اللاتينية")} className={inputCls} dir="ltr" value={brandLatin} onChange={(e) => setBrandLatin(e.target.value)} placeholder="KRAA CAR" />
        </Field>
      </div>
      <PhoneField
        label={t("واتساب دعم المنصة (اتركه فارغاً لإخفاء زر الدعم)")}
        ariaLabel={t("رقم واتساب دعم المنصة")}
        value={supportWhatsapp}
        onChange={setSupportWhatsapp}
      />
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("إظهار أرقام الصفحة الرئيسية")}</h3>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("تبقى عدّادات الشركات والسيارات والمدن مخفية حتى تصل إلى هذه الحدود، حتى لا تظهر أرقام صغيرة أو صفرية للزوار. حدّ المدن يسري أيضاً على عدّاد البلدان.")}
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t("أقل عدد شركات للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCompanies} aria-label={t("أقل عدد شركات لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCompanies} onChange={(e) => setStatsMinCompanies(e.target.value)} />
        </Field>
        <Field label={t("أقل عدد سيارات للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCars} aria-label={t("أقل عدد سيارات لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCars} onChange={(e) => setStatsMinCars(e.target.value)} />
        </Field>
        <Field label={t("أقل عدد مدن للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCities} aria-label={t("أقل عدد مدن لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCities} onChange={(e) => setStatsMinCities(e.target.value)} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("أسعار صرف العملات (تقريبية)")}</h3>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("تُستخدم لعرض أسعار الشركات محوّلة تقريبياً بعملة الزبون (علامة ≈)، والسعر الأصلي بعملة الشركة هو المعتمد دائماً. اكتب كم وحدة من كل عملة تساوي 1 دولار أمريكي، وحدّثها بنفسك — ليست أسعاراً لحظية.")}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {MAJOR_CURRENCIES.filter((code) => code !== "USD").map((code) => (
          <Field key={code} label={`${code} — ${currencyName(code)}`}>
            <input
              aria-label={t("سعر صرف {0} مقابل الدولار", code)}
              className={inputCls}
              inputMode="decimal"
              dir="ltr"
              value={rates[code] ?? ""}
              onChange={(e) => setRates({ ...rates, [code]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("رسم الاشتراك ({0})", feeCurrency || t("اختر العملة"))}>
          <input {...FIELDS.adminSaveSettings.subscriptionFee} aria-label={t("رسم الاشتراك")} className={inputCls} inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
        </Field>
        <Field label={t("عملة الاشتراك")}>
          <CurrencySelect
            ariaLabel={t("عملة رسم الاشتراك")}
            value={feeCurrency}
            onChange={setFeeCurrency}
          />
        </Field>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("مدة الاشتراك (يوم)")}>
          <input {...FIELDS.adminSaveSettings.subscriptionDays} aria-label={t("مدة الاشتراك بالأيام")} className={inputCls} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label={t("خصم أول حجز للزبون (%)")}>
          <input {...FIELDS.adminSaveSettings.firstBookingDiscountPercent} aria-label={t("نسبة خصم أول حجز")} className={inputCls} inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder={t("0 = بلا خصم")} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("حدود الباقة المجانية")}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t("أقصى سيارات منشورة (مجاني)")}>
          <input {...FIELDS.adminSaveSettings.freeCarLimit} aria-label={t("أقصى سيارات منشورة في الباقة المجانية")} className={inputCls} inputMode="numeric" value={freeCarLimit} onChange={(e) => setFreeCarLimit(e.target.value)} />
        </Field>
        <Field label={t("أقصى بُعد للصورة (بكسل، مجاني)")}>
          <input {...FIELDS.adminSaveSettings.freeImageMaxDimension} aria-label={t("أقصى بُعد لصورة الباقة المجانية بالبكسل")} className={inputCls} inputMode="numeric" value={freeImageDim} onChange={(e) => setFreeImageDim(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للصورة (ميغابايت، مجاني)")}>
          <input aria-label={t("أقصى حجم لصورة الباقة المجانية بالميغابايت")} className={inputCls} inputMode="decimal" value={freeImageMb} onChange={(e) => setFreeImageMb(e.target.value)} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("حدود الباقة المدفوعة والفيديو")}</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("أقصى بُعد للصورة (بكسل، مدفوع)")}>
          <input {...FIELDS.adminSaveSettings.paidImageMaxDimension} aria-label={t("أقصى بُعد لصورة الباقة المدفوعة بالبكسل")} className={inputCls} inputMode="numeric" value={paidImageDim} onChange={(e) => setPaidImageDim(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للصورة (ميغابايت، مدفوع)")}>
          <input aria-label={t("أقصى حجم لصورة الباقة المدفوعة بالميغابايت")} className={inputCls} inputMode="decimal" value={paidImageMb} onChange={(e) => setPaidImageMb(e.target.value)} />
        </Field>
        <Field label={t("أقصى مدة للفيديو (ثانية)")}>
          <input {...FIELDS.adminSaveSettings.videoMaxSeconds} aria-label={t("أقصى مدة لفيديو السيارة بالثواني")} className={inputCls} inputMode="numeric" value={videoSeconds} onChange={(e) => setVideoSeconds(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للفيديو (ميغابايت)")}>
          <input aria-label={t("أقصى حجم لفيديو السيارة بالميغابايت")} className={inputCls} inputMode="decimal" value={videoMb} onChange={(e) => setVideoMb(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("الباقة المدفوعة: سيارات منشورة بلا حد وفيديو واحد لكل سيارة (MP4/MOV). عند انتهاء الاشتراك لا يُحذف شيء: تبقى السيارات منشورة، تُخفى الفيديوهات، ويُمنع النشر فوق حد الباقة المجانية حتى التجديد.")}{" "}</p>
      <Field label={t("تعليمات دفع الاشتراك")}>
        <textarea
          {...FIELDS.adminSaveSettings.paymentInstructions}
          aria-label={t("تعليمات دفع الاشتراك")}
          className={inputCls}
          rows={5}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={t("مثال: حوّل مبلغ الاشتراك إلى الحساب البنكي رقم … باسم … أو عبر وسيلة الدفع المتاحة في بلدك، ثم اكتب مرجع التحويل عند التسجيل.")}
        />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="submit" className={`${primaryBtn} w-full`} disabled={save.isPending}>
        {save.isPending ? t("جارٍ الحفظ…") : t("حفظ الإعدادات")}
      </button>
    </form>
  );
}

export function App() {
  const [lang, setLangState] = useState<Lang>(() => detectLang());
  // t()/money()/dates read the module-level language; setting it during
  // render keeps every child in sync when the switcher changes it.
  setCurrentLang(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl() ? "rtl" : "ltr";
    document.title = "كراء كار | KRAA CAR";
    try {
      localStorage.setItem("platformLang", lang);
    } catch {
      /* storage unavailable */
    }
  }, [lang]);
  const [tab, setTab] = useState<Tab>("home");
  const [search, setSearch] = useState<SearchParams>({
    pickupType: "city",
    country: "",
    city: "",
    location: "",
    date: todayPlus(1),
    time: "10:00",
    returnDate: todayPlus(4),
    returnTime: "10:00",
    returnLocation: "",
    days: 3,
  });
  const [companyFilter, setCompanyFilter] = useState<number | null>(null);
  const [displayCurrency, setDisplayCurrencyState] = useState<string>(() => {
    try {
      return localStorage.getItem("displayCurrency") ?? "DZD";
    } catch {
      return "DZD";
    }
  });
  const setDisplayCurrency = (code: string) => {
    setDisplayCurrencyState(code);
    try {
      localStorage.setItem("displayCurrency", code);
    } catch {
      /* storage unavailable */
    }
  };
  const [selectedCarId, setSelectedCarId] = useState<number | null>(null);
  const [confirmation, setConfirmation] = useState<BookingT | null>(null);
  const [authScreen, setAuthScreen] = useState<{ mode: "login" | "register" } | null>(null);
  const [session, setSession] = useState<Session | null>(() => {
    try {
      const raw = localStorage.getItem("platformSession");
      const parsed = raw ? (JSON.parse(raw) as Session) : null;
      // Legacy customer sessions are dropped: only companies log in now.
      return parsed && parsed.accountType === "company" ? parsed : null;
    } catch {
      return null;
    }
  });

  const stateQuery = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const state = stateQuery.data;
  const brandName = state?.settings.brandName ?? "كراء كار";
  const brandLatin = state?.settings.brandLatin ?? "KRAA CAR";
  useEffect(() => {
    document.title = brandLatin ? `${brandName} | ${brandLatin}` : brandName;
  }, [brandName, brandLatin]);

  // Validate the persisted session; drop it if it expired server-side.
  const meQuery = useQuery({
    queryKey: ["me", session?.token],
    queryFn: () => api.me({ sessionToken: session?.token ?? "" }),
    enabled: session !== null,
  });
  const meAccount = meQuery.data?.account;
  const sessionValid = session !== null && !(meQuery.isSuccess && meAccount === null);
  const activeSession = sessionValid ? session : null;

  function handleLogin(next: Session) {
    setSession(next);
    try {
      localStorage.setItem("platformSession", JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    setAuthScreen(null);
    setSelectedCarId(null);
    setTab("company");
    window.scrollTo({ top: 0 });
  }

  function handleLogout() {
    if (session) api.logout({ sessionToken: session.token }).catch(() => {});
    setSession(null);
    try {
      localStorage.removeItem("platformSession");
    } catch {
      /* ignore */
    }
    setAuthScreen(null);
    setSelectedCarId(null);
    setConfirmation(null);
    setTab("home");
    window.scrollTo({ top: 0 });
  }

  function goAuth(mode: "login" | "register") {
    setAuthScreen({ mode });
    setConfirmation(null);
    setTab("company");
    window.scrollTo({ top: 0 });
  }

  const selectedCar = state?.cars.find((c) => c.id === selectedCarId) ?? null;
  const pendingApprovals = state?.isAdmin
    ? state.adminCompanies.filter((c) => c.status === "pending").length
    : 0;
  const accountLabel = activeSession ? t("شركتي") : t("للشركات");

  const navItems: { value: Tab; label: string; icon: ReactNode; badge?: number }[] = [
    { value: "home", label: t("الرئيسية"), icon: <Home size={22} /> },
    { value: "companies", label: t("الشركات"), icon: <Store size={22} /> },
    {
      value: "company",
      label: accountLabel,
      icon: <Store size={22} />,
    },
    ...(state?.isAdmin
      ? [
          {
            value: "admin" as Tab,
            label: t("الإدارة"),
            icon: <LayoutDashboard size={22} />,
            badge: pendingApprovals,
          },
        ]
      : []),
  ];

  const showAuth = authScreen !== null || (tab === "company" && !activeSession);

  return (
    <div dir={isRtl() ? "rtl" : "ltr"} lang={lang} className="min-h-screen bg-[var(--bg)] pb-28">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)] pt-safe shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-1.5 px-3 py-2.5 sm:gap-2 sm:px-4">
          {activeSession ? (
            <>
              <button
                type="button"
                className="flex min-w-0 items-center gap-2 text-start"
                aria-label={t("حسابي: {0}", activeSession.name)}
                onClick={() => {
                  setAuthScreen(null);
                  setSelectedCarId(null);
                  setConfirmation(null);
                  setTab("company");
                  window.scrollTo({ top: 0 });
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--navy)] text-[var(--on-navy)]">
                  <Store size={20} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-extrabold text-[var(--text)]">
                    {meAccount?.name ?? activeSession.name}
                  </span>
                  <span className="block text-xs font-bold text-[var(--dim)]">
                    {t(
                      "حساب شركة{0}",
                      meAccount?.plan === "paid"
                        ? ` · ${t("الباقة المدفوعة")}`
                        : meAccount?.plan === "free"
                          ? ` · ${t("الباقة المجانية")}`
                          : "",
                    )}
                  </span>
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <LanguageSwitcher lang={lang} onChange={setLangState} />
                <button
                  type="button"
                  className={ghostBtn}
                  aria-label={t("تسجيل الخروج")}
                  onClick={handleLogout}
                >
                  <LogOut size={16} />
                  <span className="hidden sm:inline">{t("تسجيل الخروج")}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="flex shrink-0 items-center gap-2 text-start"
                aria-label={brandName}
                onClick={() => {
                  setAuthScreen(null);
                  setSelectedCarId(null);
                  setConfirmation(null);
                  setTab("home");
                  window.scrollTo({ top: 0 });
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--accent)]">
                  <Car size={20} />
                </span>
                <span className="shrink-0 whitespace-nowrap leading-tight">
                  <span className="block whitespace-nowrap text-base font-black text-[var(--text)]">
                    {brandName}
                  </span>
                  <span className="hidden whitespace-nowrap text-[11px] font-bold tracking-widest text-[var(--dim)] min-[420px]:block" dir="ltr">
                    {brandLatin}
                  </span>
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <LanguageSwitcher lang={lang} onChange={setLangState} />
                <button
                  type="button"
                  aria-label={t("دخول الشركات")}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2.5 text-[13px] font-bold text-[var(--dim)] underline-offset-4 hover:underline sm:px-3 sm:text-sm"
                  onClick={() => goAuth("login")}
                >
                  <LogIn size={17} />
                  <span className="hidden min-[560px]:inline">{t("دخول الشركات")}</span>
                </button>
                <button
                  type="button"
                  aria-label={t("سجّل شركتك")}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent)] px-2.5 py-2.5 text-[13px] font-extrabold text-[var(--on-accent)] sm:px-4 sm:text-sm"
                  onClick={() => goAuth("register")}
                >
                  <Store size={17} />
                  <span className="hidden min-[560px]:inline">{t("سجّل شركتك")}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <InstallBanner />

      {stateQuery.isPending && (
        <p className="px-4 pt-16 text-center text-base font-bold text-[var(--dim)]">
          {t("جارٍ تحميل المنصة…")}{" "}</p>
      )}
      {stateQuery.error && (
        <div className="mx-auto max-w-2xl space-y-4 px-4 pt-10">
          <Notice kind="error">{t("تعذر تحميل المنصة:")}{" "}{errMsg(stateQuery.error)}</Notice>
          <button type="button" className={primaryBtn} onClick={() => stateQuery.refetch()}>
            {t("إعادة المحاولة")}{" "}</button>
        </div>
      )}
      {state && showAuth && (
        <AuthView
          key={authScreen?.mode ?? "login"}
          state={state}
          initialMode={authScreen?.mode ?? "login"}
          onLogin={handleLogin}
          onBack={
            selectedCar
              ? () => {
                  setAuthScreen(null);
                  setTab("home");
                }
              : undefined
          }
        />
      )}
      {state && !showAuth && confirmation && (
        <Confirmation
          state={state}
          booking={confirmation}
          onHome={() => {
            setConfirmation(null);
            setSelectedCarId(null);
            setTab("home");
          }}
        />
      )}
      {state && !showAuth && !confirmation && selectedCar && (
        <CarDetail
          key={selectedCar.id}
          state={state}
          car={selectedCar}
          search={search}
          displayCurrency={displayCurrency}
          setDisplayCurrency={setDisplayCurrency}
          onBack={() => setSelectedCarId(null)}
          onBooked={(booking) => setConfirmation(booking)}
        />
      )}
      {state && !showAuth && !confirmation && !selectedCar && tab === "home" && (
        <HomeView
          state={state}
          search={search}
          setSearch={setSearch}
          companyFilter={companyFilter}
          setCompanyFilter={setCompanyFilter}
          displayCurrency={displayCurrency}
          setDisplayCurrency={setDisplayCurrency}
          onOpenCar={(car) => setSelectedCarId(car.id)}
          goRegister={() => goAuth("register")}
        />
      )}
      {state && !showAuth && !confirmation && !selectedCar && tab === "companies" && (
        <CompaniesView
          state={state}
          displayCurrency={displayCurrency}
          setDisplayCurrency={setDisplayCurrency}
          onShowCars={(id) => {
            setCompanyFilter(id);
            setTab("home");
          }}
          goRegister={() => goAuth("register")}
        />
      )}
      {state && !showAuth && !confirmation && !selectedCar && tab === "company" && activeSession && (
          <CompanyDashboardView
            creds={{ phone: activeSession.phone, password: "", token: activeSession.token }}
            settings={state.settings}
            citySuggestions={Array.from(
              new Set(
                [
                  ...state.companies.map((c) => c.city),
                  ...state.cars.map((car) => car.city),
                ].filter(Boolean),
              ),
            ).sort()}
            onLogout={handleLogout}
          />
      )}
      {state && !showAuth && !confirmation && !selectedCar && tab === "admin" && state.isAdmin && (
        <AdminView state={state} />
      )}

      {state && (
        <SiteFooter
          settings={state.settings}
          onSection={(id) => {
            setAuthScreen(null);
            setSelectedCarId(null);
            setConfirmation(null);
            setTab("home");
            window.setTimeout(() => {
              document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
            }, 60);
          }}
        />
      )}

      <nav
        aria-label={t("التنقل الرئيسي")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe shadow-[0_-4px_20px_rgba(11,31,58,0.08)]"
      >
        <div className="mx-auto grid max-w-2xl" style={{ gridTemplateColumns: `repeat(${navItems.length}, 1fr)` }}>
          {navItems.map((item) => {
            const active =
              item.value === "company"
                ? showAuth || (tab === "company" && !selectedCar && !confirmation)
                : tab === item.value && !selectedCar && !confirmation && !showAuth;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (item.value === "company" && !activeSession) {
                    goAuth("login");
                    return;
                  }
                  setAuthScreen(null);
                  setTab(item.value);
                  setSelectedCarId(null);
                  setConfirmation(null);
                  window.scrollTo({ top: 0 });
                }}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-extrabold ${
                  active ? "text-[var(--text)]" : "text-[var(--dim)]"
                }`}
              >
                <span
                  className={`relative ${active ? "rounded-full bg-amber-100 px-4 py-1 text-[var(--text)] dark:bg-amber-900" : "px-4 py-1"}`}
                >
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      aria-label={t("{0} طلب بانتظار الموافقة", item.badge)}
                      className="absolute -top-1.5 end-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[var(--red)] px-1 text-[11px] font-black leading-none text-white"
                    >
                      {num(item.badge)}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1">
                  {item.label}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-[var(--red)] px-1.5 py-px text-[10px] font-black leading-tight text-white">
                      {num(item.badge)}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
