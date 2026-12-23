// Money in the whole shell (#421): a single format. Always with its currency, and euros if the data does not say; two
// decimals below 1,000 and none from 1,000: «13,55 €», «172,00 €», «8.400 €», «12.600 €»; the dot of the thousands also
// with four figures. With no data, the text asked for by whoever calls («—» if they say nothing).
const formatos = new Map();
function formato(moneda, decimales) {
  const clave = `${moneda}|${decimales}`;
  if (!formatos.has(clave)) formatos.set(clave, new Intl.NumberFormat("es-ES", { style: "currency", currency: moneda, useGrouping: "always", minimumFractionDigits: decimales, maximumFractionDigits: decimales }));
  return formatos.get(clave);
}

export function dinero(valor, moneda, vacio = "—") {
  if (valor == null || valor === "") return vacio;
  const n = Number(valor);
  if (!Number.isFinite(n)) return vacio;
  const iso = /^[A-Z]{3}$/.test(moneda ?? "") ? moneda : "EUR";
  return formato(iso, Math.abs(n) >= 1000 ? 0 : 2).format(n);
}
