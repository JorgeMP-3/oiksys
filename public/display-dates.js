// The texts are in Spanish. The date of a piece is a day, not a local instant.
import T from "./es.js";
export function displayDate(value, {timeZone} = {}) {
  if(typeof value !== 'string' || !value)return '';
  const day=/^\d{4}-\d{2}-\d{2}$/.test(value);
  const date=new Date(day?value+'T12:00:00Z':value);
  if(Number.isNaN(date.getTime()) || day && date.toISOString().slice(0,10)!==value)return '';
  return new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric',
    ...(day?{timeZone:'UTC'}:{...(timeZone?{timeZone}:{}),hour:'2-digit',minute:'2-digit'})}).format(date);
}

// It compares calendar days: «ayer» is still yesterday when summer time changes.
export function dayGroup(value, {now = new Date(), timeZone} = {}) {
  if (!displayDate(value, {timeZone})) return T.dates.none;
  const format = new Intl.DateTimeFormat('sv-SE', {year:'numeric',month:'2-digit',day:'2-digit',...(timeZone?{timeZone}:{})});
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : format.format(new Date(value));
  const today = format.format(now), yesterday = new Date(Date.parse(today) - 86400_000).toISOString().slice(0,10);
  return day === today ? T.dates.today : day === yesterday ? T.dates.yesterday : day < today ? T.dates.earlier : T.dates.soon;
}

export function displayRelativeDate(value, options = {}) {
  const group = dayGroup(value, options);
  if (![T.dates.today,T.dates.yesterday].includes(group)) return displayDate(value, options);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return group;
  return `${group}, ${new Intl.DateTimeFormat('es-ES', {hour:'2-digit',minute:'2-digit',...(options.timeZone?{timeZone:options.timeZone}:{})}).format(new Date(value))}`;
}
