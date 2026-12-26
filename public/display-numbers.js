// Figures of the native metrics in Spanish: «1174 €», «108.008», «2,11 %». The data arrives as a decimal string or an
// integer; null is «Sin lectura», never zero. What is not a number is shown as it is. The money comes from the shell's
// single formatter (dinero.js): always with its currency.
import T from "./es.js";
import { formatMoney } from "./dinero.js";
const decimal = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });

export function metricValue(key, raw, currency) {
  if (raw == null || raw === "") return T.numbers.noReading;
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw);
  if (key === "spend" || key === "cpl") return formatMoney(n, currency);
  if (key === "ctr") return `${decimal.format(n)} %`;
  return whole.format(n);
}
