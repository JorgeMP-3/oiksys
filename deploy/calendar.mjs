// The days and the hours of the invented companies. Their work is counted from the day the example starts, whichever it is:
// without this, a delivery falls on a Sunday, the vet sees a cat on New Year's Day and a client writes at three in the morning.
const ZONE = "Europe/Madrid", MINUTE = 60_000;
// The national holidays that always fall on the same date.
const HOLIDAYS = new Set(["01-01", "01-06", "05-01", "08-15", "10-12", "11-01", "12-06", "12-08", "12-25"]);
const plus = (day, days) => new Date(Date.parse(day + "T12:00:00Z") + days * 1440 * MINUTE).toISOString().slice(0, 10);

/**
 * Whether nobody works that day: Sundays, holidays and Saturdays, or only their afternoons for who opens in the morning.
 * @param {string} day  YYYY-MM-DD
 * @param {{ saturdays?: boolean, time?: string }} [o]  time: HH:MM
 */
export function closed(day, { saturdays = false, time = "" } = {}) {
  const week = new Date(day + "T12:00:00Z").getUTCDay();
  return week === 0 || HOLIDAYS.has(day.slice(5)) || (week === 6 && (!saturdays || time >= "14"));
}

/**
 * The day of work closest to the one that is `offset` days from today, on the same side of today. Today is always one: the
 * example has to have something to show on the day it is opened.
 */
export function workday(today, offset, options) {
  const from = plus(today, offset), move = (day, step) => { while (closed(day, options)) day = plus(day, step); return day; };
  if (!offset) return today;
  const before = move(from, -1);
  return offset < 0 || before > today ? before : move(from, 1);
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** The same instant when somebody was working: the night, from six to nine, is folded into the hour after six, in the same order. */
export function atWork(time) {
  const [hour, minute] = clock.format(time).split(":").map(Number), since = (hour >= 18 ? hour - 18 : hour + 6) * 60 + minute;
  return hour >= 9 && hour < 18 ? time : time - (since - since / 15) * MINUTE;
}

const date = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE });
/**
 * The clock of who did something `days` ago, for a store of the portal: that day or the day of work before it, at an hour of
 * work. With the clock of now, a company that has been working for weeks says that everything in it was made a minute ago.
 */
export const daysAgo = (days) => () => {
  const now = atWork(Date.now()), today = date.format(now);
  return now - (Date.parse(today) - Date.parse(workday(today, -days)));
};
