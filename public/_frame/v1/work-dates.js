// Dates as a person says them: today, tomorrow, a day of this week, or a date. No screen here.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const local = (date) => new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const distance = (day, now) => Math.round((Date.parse(day + "T12:00:00Z") - Date.parse(local(now) + "T12:00:00Z")) / 86400_000);
const format = (day, options) => new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", ...options }).format(new Date(day + "T12:00:00Z")).replace(/[.,]/g, "");

/** «hoy», «mañana», «ayer», «dom», «12 nov», and with the year when it is another one. */
export function shortDay(day, now = new Date()) {
  if (!DAY.test(day ?? "")) return "";
  const days = distance(day, now);
  if (days >= -1 && days <= 1) return ["ayer", "hoy", "mañana"][days + 1];
  if (days > 1 && days < 7) return format(day, { weekday: "short" });
  return format(day, { day: "numeric", month: "short", ...(day.slice(0, 4) === local(now).slice(0, 4) ? {} : { year: "numeric" }) });
}
/** The same, whole: «hoy, viernes 25 de diciembre». */
export function longDay(day, now = new Date()) {
  if (!DAY.test(day ?? "")) return "";
  const days = distance(day, now), whole = format(day, { weekday: "long", day: "numeric", month: "long" });
  return days >= -1 && days <= 1 ? `${["ayer", "hoy", "mañana"][days + 1]}, ${whole}` : `el ${whole}`;
}
/** The day of the week and the date, to choose between days: «sáb 26 dic». */
export const datedDay = (day) => (DAY.test(day ?? "") ? format(day, { weekday: "short", day: "numeric", month: "short" }) : "");
/** The day something comes back, inside a sentence: «mañana», «el lunes 28», «el 12 de enero». */
export function namedDay(day, now = new Date()) {
  if (!DAY.test(day ?? "")) return "";
  const days = distance(day, now);
  return days >= 0 && days <= 1 ? ["hoy", "mañana"][days] : "el " + format(day, days < 7 ? { weekday: "long", day: "numeric" } : { day: "numeric", month: "long" });
}
/** When something arrived: the hour if it was today, and otherwise the day. */
export function shortMoment(iso, now = new Date()) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return "";
  const day = local(at);
  return day === local(now) ? new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(at) : shortDay(day, now);
}
export function longMoment(iso, now = new Date()) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return "";
  const day = local(at), days = distance(day, now);
  return `${days === 0 ? "hoy" : days === -1 ? "ayer" : longDay(day, now)}, ${new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(at)}`;
}
