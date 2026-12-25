// The days and hours of the invented companies: whichever day the example is opened, nobody works on a Sunday or at night.
import assert from "node:assert/strict";
import { test } from "node:test";
import { atWork, closed, daysAgo, onWorkday, workday } from "../deploy/calendar.mjs";

const days = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i, 12)).toISOString().slice(0, 10));
const hourOf = (time) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(time));

test("work is always on a day of work, on its side of today, and today is one", () => {
  for (const today of days) for (const options of [{}, { saturdays: true }, { saturdays: true, time: "17:00" }]) for (const offset of [-15, -3, -2, -1, 1, 2, 3, 7, 12]) {
    const day = workday(today, offset, options);
    assert.ok(!closed(day, options) && (offset < 0 ? day < today : day > today), `${today} ${offset} ${day}`);
    assert.equal(workday(today, 0, options), today);
  }
  // Christmas of 2026 is a Friday.
  assert.deepEqual([1, 2, 3, 7].map((offset) => workday("2026-12-25", offset)), ["2026-12-28", "2026-12-28", "2026-12-28", "2026-12-31"]);
  assert.deepEqual([1, 2, 7].map((offset) => workday("2026-12-25", offset, { saturdays: true, time: "10:15" })), ["2026-12-26", "2026-12-26", "2026-12-31"]);
});

test("what happened at night is told at the end of that day, in the same order and never later", () => {
  const start = Date.parse("2026-12-25T21:36:00Z"), hours = Array.from({ length: 24 * 14 }, (_, i) => start - i * 1_800_000), told = hours.map(atWork);
  assert.ok(told.every((time, i) => time <= hours[i] && hourOf(time) >= 9 && hourOf(time) < 19));
  assert.ok(told.every((time, i) => !i || time < told[i - 1]));
  assert.equal(atWork(Date.parse("2026-12-25T10:00:00Z")), Date.parse("2026-12-25T10:00:00Z"));
});

test("a store of the portal writes what was done weeks ago on a day and at an hour of work, in its order", (t) => {
  for (const now of ["2026-12-25T22:11:00Z", "2026-12-28T00:20:00Z", "2027-01-06T10:00:00Z"]) {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse(now) });
    const told = [1, 2, 7, 11, 26, 33, 39, 40].map((days) => daysAgo(days)());
    assert.ok(told.every((time, i) => time < Date.parse(now) && (!i || time <= told[i - 1])), now);
    for (const time of told) assert.ok(!closed(new Date(time).toISOString().slice(0, 10)) && hourOf(time) >= 9 && hourOf(time) < 19, `${now} ${new Date(time).toISOString()}`);
    // Neither the same hour every day nor the same minute for everything.
    const minutes = (time) => Math.floor(time / 60_000) % 1440, clock = daysAgo(7);
    assert.ok(new Set(told.map(minutes)).size >= 6, now);
    assert.equal(clock() + 60_000, clock());
    t.mock.timers.reset();
  }
});

test("what was done on a weekend or a holiday is told at the end of the day of work before it, in the same order", (t) => {
  for (const now of ["2026-12-25T22:11:00Z", "2026-12-28T09:20:00Z", "2027-01-07T10:00:00Z", "2027-05-03T08:00:00Z"]) {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse(now) });
    const hours = Array.from({ length: 24 * 30 }, (_, i) => Date.parse(now) - i * 1_800_000), told = hours.map(onWorkday), dayOf = (time) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(time);
    assert.ok(told.every((time, i) => time <= hours[i] && hourOf(time) >= 9 && hourOf(time) < 20), now);
    assert.ok(told.every((time, i) => !i || time < told[i - 1]), now);
    for (const time of told) assert.ok(dayOf(time) === dayOf(Date.parse(now)) || !closed(dayOf(time)), `${now} ${new Date(time).toISOString()}`);
    t.mock.timers.reset();
  }
});
