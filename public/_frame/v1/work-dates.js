// Dates as a person says them: today, tomorrow, a day of this week, or a date. No screen here. `now` is a moment, which is
// read with the clock of this browser, or already a day (YYYY-MM-DD): the one of the company.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const two = (n) => String(n).padStart(2, "0");
const local = (date, timeZone) => (timeZone ? new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date) : `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`);
const today = (now) => (typeof now === "string" ? now : local(now));
const distance = (day, now) => Math.round((Date.parse(day + "T12:00:00Z") - Date.parse(today(now) + "T12:00:00Z")) / 86400_000);
// A formatter takes long to make and little to use, and every row of a list writes its day.
const made = new Map(), formatter = (options) => { const key = JSON.stringify(options); return made.get(key) ?? made.set(key, new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", ...options })).get(key); };
const format = (day, options) => formatter(options).format(new Date(day + "T12:00:00Z")).replace(/[.,]/g, "");

/** «hoy», «mañana», «ayer», «dom», «12 nov», and with the year when it is another one and not a few weeks away. */
export function shortDay(day, now = new Date()) {
  if (!DAY.test(day ?? "")) return "";
  const days = distance(day, now);
  if (days >= -1 && days <= 1) return ["ayer", "hoy", "mañana"][days + 1];
  if (days > 1 && days < 7) return format(day, { weekday: "short" });
  return format(day, { day: "numeric", month: "short", ...(day.slice(0, 4) === today(now).slice(0, 4) || Math.abs(days) < 60 ? {} : { year: "numeric" }) });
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
/** `timeZone`: where whoever reads it is, if it is not where this runs. */
export function longMoment(iso, now = new Date(), timeZone) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return "";
  const day = local(at, timeZone), base = timeZone ? local(now, timeZone) : now, days = distance(day, base);
  return `${days === 0 ? "hoy" : days === -1 ? "ayer" : longDay(day, base)}, ${new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone }).format(at)}`;
}
/** What something is for, after its name: «para mañana», «para el jueves 8», «era para ayer». */
export function forDay(day, now = new Date()) {
  if (!DAY.test(day ?? "")) return "";
  const days = distance(day, now);
  if (days < 0) return `era para ${days === -1 ? "ayer" : "el " + format(day, days > -7 ? { weekday: "long", day: "numeric" } : { day: "numeric", month: "long" })}`;
  return `para ${namedDay(day, now)}`;
}
/** Since when, as somebody says it: «hace 20 minutos», «hoy a las 9:05», «ayer a las 16:20», «el lunes a las 16:20», «el 12 de noviembre». `timeZone`: where whoever reads it is, if it is not where this runs. */
export function agoMoment(iso, now = new Date(), timeZone) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return "";
  const minutes = Math.floor((now - at) / 60_000), day = local(at, timeZone), base = timeZone ? local(now, timeZone) : now, days = distance(day, base), hour = new Intl.DateTimeFormat("es-ES", { hour: "numeric", minute: "2-digit", timeZone }).format(at);
  if (minutes >= 0 && minutes < 60) return minutes < 1 ? "ahora mismo" : minutes === 1 ? "hace un minuto" : `hace ${minutes} minutos`;
  if (days === 0 || days === -1) return `${days ? "ayer" : "hoy"} a las ${hour}`;
  return days < 0 && days > -7 ? `el ${format(day, { weekday: "long" })} a las ${hour}` : `el ${format(day, { day: "numeric", month: "long", ...(day.slice(0, 4) === today(base).slice(0, 4) ? {} : { year: "numeric" }) })}`;
}
/** Today, as the bar at the top says it: its date, the day of the week and the day of the month. `timeZone`: the one of the company. */
export function todayParts(now = new Date(), timeZone) {
  let date;
  try { date = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now); } catch { date = local(now); }
  const name = format(date, { weekday: "long" });
  return { date, name: name[0].toUpperCase() + name.slice(1), day: format(date, { day: "numeric", month: "long" }) };
}
