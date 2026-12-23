// Cifras de las métricas nativas en español: «1174 €», «108.008», «2,11 %». El dato llega como cadena
// decimal o entero; null es «Sin lectura», nunca cero. Lo que no es un número se enseña tal cual.
// El dinero sale del formateador único del shell (dinero.js): siempre con moneda.
import { dinero } from "./dinero.js";
const decimal = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });

export function metricValue(key, raw, currency) {
  if (raw == null || raw === "") return "Sin lectura";
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw);
  if (key === "spend" || key === "cpl") return dinero(n, currency);
  if (key === "ctr") return `${decimal.format(n)} %`;
  return whole.format(n);
}
