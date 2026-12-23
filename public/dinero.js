// El dinero en todo el shell (#421): un solo formato. Siempre con su moneda, y euros si el dato no la trae
// (las cuentas del equipo son en euros); dos decimales por debajo de 1.000 y ninguno desde 1.000:
// «13,55 €», «172,00 €», «8.400 €», «12.600 €»; el punto de los miles también con cuatro cifras. Sin dato, el texto que pida quien llama («—» si no dice nada).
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
