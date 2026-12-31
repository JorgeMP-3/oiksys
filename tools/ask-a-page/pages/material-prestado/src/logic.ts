// What the page works out of its records. Days are written as «2026-12-31», which also puts them in order.
import type { Stored } from "./records";

/** Somebody took something. `until` is null if nobody said when it comes back, and `back` until it does. */
export type Loan = { what: string; who: string; from: string; until: string | null; back: string | null };
export type Lent = Stored<Loan>;

export const dayOf = (date: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / 86400000);
export const addDays = (day: string, n: number) => new Date(at(day) + n * 86400000).toISOString().slice(0, 10);
/** «cámara» and «Cámara » are the same thing. */
export const same = (a: string, b: string) => a.trim().localeCompare(b.trim(), "es", { sensitivity: "base" }) === 0;

/** What is out: first what should be back, then what comes back sooner, and at the end what has no day. */
export function out(loans: Lent[]): Lent[] {
  return loans.filter((loan) => !loan.back).sort((a, b) => (a.until ?? "9").localeCompare(b.until ?? "9") || a.from.localeCompare(b.from));
}

/** What is at the agency: the last time that each thing came back, if it has not gone out again. */
export function inPlace(loans: Lent[]): Lent[] {
  const last: Lent[] = [];
  for (const loan of loans.filter((one) => one.back).sort((a, b) => b.back!.localeCompare(a.back!)))
    if (![...last, ...out(loans)].some((one) => same(one.what, loan.what))) last.push(loan);
  return last.sort((a, b) => a.what.localeCompare(b.what, "es"));
}
