// Rental dates and times are local wall-clock values at the pickup location.
// Half-open intervals permit immediate handoff at the exact return time.
export type RentalPeriod = {
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
};

export function dateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function clockTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}
export function rentalRange(period: RentalPeriod): { start: string; end: string; days: number } | null {
  if (!dateOnly(period.pickupDate) || !dateOnly(period.returnDate) ||
      !clockTime(period.pickupTime) || !clockTime(period.returnTime)) return null;
  const days = (Date.parse(period.returnDate + "T00:00:00Z") - Date.parse(period.pickupDate + "T00:00:00Z")) / 86400000;
  if (days < 1 || days > 90) return null;
  return { start: period.pickupDate + "T" + period.pickupTime, end: period.returnDate + "T" + period.returnTime, days };
}
export function bookingBounds(period: RentalPeriod) {
  // Historical rows may have an empty return_time; this was defined as the
  // pickup time. Treat unknown legacy times conservatively as whole days.
  const start = period.pickupDate + "T" + (clockTime(period.pickupTime) ? period.pickupTime : "00:00");
  const end = period.returnDate + "T" + (clockTime(period.returnTime) ? period.returnTime
    : !period.returnTime && clockTime(period.pickupTime) ? period.pickupTime : "23:59");
  return { start, end };
}
export function intersects(a: { start: string; end: string }, b: { start: string; end: string }): boolean {
  return a.start < b.end && b.start < a.end;
}
