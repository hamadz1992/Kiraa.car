import { test } from "node:test";
import assert from "node:assert/strict";
import { rentalRange, bookingBounds, intersects, dateOnly, clockTime } from "../server/src/booking-time.ts";

test("validates real dates, times and 1–90 day rental range", () => {
  assert.equal(dateOnly("2027-02-29"), false);
  assert.equal(dateOnly("2028-02-29"), true);
  assert.equal(clockTime("25:00"), false);
  assert.equal(clockTime("12:60"), false);
  assert.equal(rentalRange({pickupDate:"2027-01-01",pickupTime:"09:00",returnDate:"2027-01-01",returnTime:"10:00"}), null);
  assert.equal(rentalRange({pickupDate:"2027-01-01",pickupTime:"09:00",returnDate:"2027-04-02",returnTime:"10:00"}), null);
});
test("blocks same-day overlap until actual return time; exact handoff permitted", () => {
  const first = bookingBounds({pickupDate:"2027-01-01",pickupTime:"10:00",returnDate:"2027-01-03",returnTime:"18:00"});
  const next = (time) => rentalRange({pickupDate:"2027-01-03",pickupTime:time,returnDate:"2027-01-05",returnTime:"10:00"});
  assert.equal(intersects(first,next("10:00")),true);
  assert.equal(intersects(first,next("18:00")),false);
  assert.equal(intersects(first,next("18:01")),false);
});
test("legacy return time defaults to pickup time", () => {
  assert.equal(bookingBounds({pickupDate:"2027-01-01",pickupTime:"13:00",returnDate:"2027-01-02",returnTime:""}).end,"2027-01-02T13:00");
});
