import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import type { BookingT, CarT } from "./App";
import { locale, money, num, t } from "./i18n";
import { bookingBounds, intersects } from "../../server/src/booking-time";

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
function monthStart(month: string) { return new Date(month + "-01T00:00:00Z"); }
function nextMonth(month: string, delta: number) {
  const d = monthStart(month);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return isoDay(d).slice(0, 7);
}
const toMinutes = (s: string) => Date.parse(s + ":00Z") / 60000;

function occupiedMinutes(bookings: BookingT[], start: string, end: string) {
  // Merge overlapping legacy reservations so they are not double counted.
  const spans = bookings.map((b) => bookingBounds(b))
    .map((r) => [Math.max(toMinutes(r.start), toMinutes(start)), Math.min(toMinutes(r.end), toMinutes(end))] as const)
    .filter(([a, b]) => b > a).sort(([a], [b]) => a - b);
  let minutes = 0, last = -Infinity;
  for (const [a, b] of spans) {
    minutes += Math.max(0, b - Math.max(a, last));
    last = Math.max(last, b);
  }
  return minutes;
}

export function CompanyPlanning({ cars, bookings }: { cars: CarT[]; bookings: BookingT[] }) {
  const now = new Date();
  const initialMonth = String(now.getFullYear()) + "-" + String(now.getMonth() + 1).padStart(2, "0");
  const [month, setMonth] = useState(initialMonth);
  const [carId, setCarId] = useState("");
  const [selectedDay, setSelectedDay] = useState("");
  const first = monthStart(month);
  const after = monthStart(nextMonth(month, 1));
  const days = Math.round((after.getTime() - first.getTime()) / 86400000);
  const start = isoDay(first) + "T00:00", end = isoDay(after) + "T00:00";
  const range = { start, end };
  const wasBooked = bookings.filter((b) => b.status === "confirmed" || b.status === "completed");
  const currentCars = carId ? cars.filter((c) => String(c.id) === carId) : cars;
  const relevant = bookings.filter((b) => (!carId || String(b.carId) === carId) && b.status !== "cancelled" && intersects(bookingBounds(b), range));
  const occupied = currentCars.reduce((sum, c) => sum + occupiedMinutes(wasBooked.filter((b) => b.carId === c.id), start, end), 0);
  const fleetMinutes = currentCars.length * days * 1440;
  const utilization = fleetMinutes ? Math.round(100 * occupied / fleetMinutes) : 0;
  const revenue: Record<string, number> = {};
  const completed = bookings.filter((b) => b.status === "completed" && b.returnDate.startsWith(month) && (!carId || String(b.carId) === carId));
  for (const booking of completed) {
    revenue[booking.currency] = (revenue[booking.currency] ?? 0) + booking.total;
  }
  const dayCells = Array.from({ length: days }, (_, i) => {
    const day = new Date(first); day.setUTCDate(i + 1);
    const next = new Date(day); next.setUTCDate(day.getUTCDate() + 1);
    const date = isoDay(day);
    const daily = relevant.filter((b) => intersects(bookingBounds(b), { start: date + "T00:00", end: isoDay(next) + "T00:00" }));
    return { date, day: i + 1, bookings: daily };
  });
  const selected = dayCells.find((cell) => cell.date === selectedDay);
  const weekdayLabels = useMemo(() => Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + i))),
  ), [locale()]);
  function changeMonth(value: string) {
    if (/^\d{4}-\d{2}$/.test(value) && value >= "2000-01" && value <= "2100-12") {
      setMonth(value); setSelectedDay("");
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="flex items-center gap-2 text-lg font-black text-[var(--text)]"><CalendarDays size={22} />{t("رزنامة الحجوزات")}</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-bold">{t("الشهر")}
          <div className="flex items-center gap-2">
            <button type="button" className="rounded-xl border border-[var(--border)] p-2" onClick={() => changeMonth(nextMonth(month, -1))} aria-label={t("الشهر السابق")}><ChevronRight size={18} /></button>
            <input className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-2" type="month" min="2000-01" max="2100-12" value={month} onChange={(e) => changeMonth(e.target.value)} />
            <button type="button" className="rounded-xl border border-[var(--border)] p-2" onClick={() => changeMonth(nextMonth(month, 1))} aria-label={t("الشهر التالي")}><ChevronLeft size={18} /></button>
          </div>
        </label>
        <label className="space-y-1 text-sm font-bold">{t("السيارة")}
          <select className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-2" value={carId} onChange={(e) => { setCarId(e.target.value); setSelectedDay(""); }}>
            <option value="">{t("كل السيارات")}</option>
            {cars.map((car) => <option key={car.id} value={car.id}>{car.name}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--dim)]"><Wallet size={18} />{t("قيمة الحجوزات المكتملة هذا الشهر")}</div>
          {Object.keys(revenue).length ? Object.entries(revenue).map(([currency, amount]) => <p key={currency} className="text-xl font-black">{money(amount, currency)}</p>) : <p className="text-xl font-black">—</p>}
          <p className="text-xs text-[var(--dim)]">{t("إجمالي قيمة الحجز، وليس المدفوعات أو الأرباح.")}</p>
        </div>
        <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
          <div className="text-sm font-bold text-[var(--dim)]">{t("نسبة الإشغال المحجوز")}</div>
          <p className="text-2xl font-black">{num(utilization)}%</p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--border)]"><div className="h-full bg-[var(--green)]" style={{ width: utilization + "%" }} /></div>
          <p className="mt-1 text-xs text-[var(--dim)]">{t("حسب ساعات الحجوزات المؤكدة والمكتملة للأسطول الحالي.")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs font-semibold text-[var(--dim)]">
        <span><span className="inline-block h-2 w-2 rounded-full bg-green-600" /> {t("مؤكد أو مكتمل")}</span>
        <span><span className="inline-block h-2 w-2 rounded-full bg-amber-500" /> {t("بانتظار التأكيد")}</span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdayLabels.map((label, i) => <div key={i} className="pb-1 text-xs font-bold text-[var(--dim)]">{label}</div>)}
        {Array.from({length:first.getUTCDay()}, (_, i) => <div key={"blank-" + i} />)}
        {dayCells.map((cell) => {
          const confirmed = cell.bookings.filter((b) => b.status !== "pending").length;
          const pending = cell.bookings.length - confirmed;
          return <button type="button" key={cell.date} aria-pressed={selectedDay === cell.date}
            aria-label={cell.date + ": " + t("{0} حجوزات", cell.bookings.length)}
            onClick={() => setSelectedDay(cell.date)}
            className={"min-h-12 rounded-lg border px-1 py-1 text-xs font-bold " + (selectedDay === cell.date ? "border-[var(--navy)] bg-[var(--surface-alt)]" : "border-[var(--border)]")}>
            <span>{num(cell.day)}</span><span className="flex justify-center gap-1">
              {confirmed > 0 && <span className="rounded bg-green-100 px-1 text-green-800">{confirmed}</span>}
              {pending > 0 && <span className="rounded bg-amber-100 px-1 text-amber-800">{pending}</span>}
            </span>
          </button>;
        })}
      </div>
      {selected && <div className="space-y-2 border-t border-[var(--border)] pt-3">
        <p className="font-bold">{selected.date}</p>
        {!selected.bookings.length && <p className="text-sm text-[var(--dim)]">{t("لا حجوزات في هذا اليوم")}</p>}
        {selected.bookings.map((b) => <div key={b.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-[var(--surface-alt)] p-2 text-sm">
          <span className="font-bold">{b.carName} · #{b.id}</span>
          <span dir="ltr">{b.pickupDate} {b.pickupTime} → {b.returnDate} {b.returnTime || b.pickupTime}</span>
          <span>{t(b.status === "pending" ? "بانتظار التأكيد" : b.status === "confirmed" ? "مؤكد" : "مكتمل")}</span>
        </div>)}
      </div>}
    </section>
  );
}
