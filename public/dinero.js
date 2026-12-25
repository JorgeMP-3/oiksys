// Money in the whole shell (#421): a single format. Always with its currency, and euros if the data does not say; two
// decimals below 1,000 and none from 1,000: «13,55 €», «172,00 €», «8.400 €», «12.600 €»; the dot of the thousands also
// with four figures. With no data, the text asked for by whoever calls («—» if they say nothing).
const formats = new Map();
function formatFor(currency, decimals) {
  const key = `${currency}|${decimals}`;
  if (!formats.has(key)) formats.set(key, new Intl.NumberFormat("es-ES", { style: "currency", currency, useGrouping: "always", minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  return formats.get(key);
}

export function dinero(value, currency, empty = "—") {
  if (value == null || value === "") return empty;
  const n = Number(value);
  if (!Number.isFinite(n)) return empty;
  const iso = /^[A-Z]{3}$/.test(currency ?? "") ? currency : "EUR";
  return formatFor(iso, Math.abs(n) >= 1000 ? 0 : 2).format(n);
}
