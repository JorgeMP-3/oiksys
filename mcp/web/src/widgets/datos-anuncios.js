// What the table of ads paints, taken only from the result of get_analysis_wall (compact or with detail=true). It shows
// no UUID or email: the name goes through `visible`, and IDs, accounts and links are not painted. The figures are the
// tool's, only formatted: different groups of metrics (currency, definition or origin) are never added up; if an ad has
// several, the cell shows one value for each group.
import { visible } from './datos.js';

const MAX = 50;
const MONEDA = /^[A-Z]{3}$/;
const NUMERO = /^-?\d+(\.\d+)?$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
// The same words Anuncios uses (`correo.py`); `unknown` means that Jev has no reading.
export const VEREDICTOS = {
  good: { nombre: 'Bien', tono: 'good' },
  warn: { nombre: 'Vigilar', tono: 'warn' },
  bad: { nombre: 'Malo', tono: 'bad' },
  insufficient: { nombre: 'Sin datos', tono: 'neutral' },
  unknown: { nombre: 'Sin lectura', tono: 'neutral' },
};

function numero(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  return typeof valor === 'string' && NUMERO.test(valor.trim()) ? Number(valor) : null;
}

function formato(valor, moneda, decimales) {
  const n = numero(valor);
  if (n === null) return null;
  const opciones = { minimumFractionDigits: decimales, maximumFractionDigits: decimales };
  return new Intl.NumberFormat('es-ES', moneda ? { ...opciones, style: 'currency', currency: moneda } : opciones).format(n);
}

function moneda(grupo, contextos) {
  const contexto = Number.isInteger(grupo.context) ? contextos[grupo.context] : null;
  const valor = grupo.currency ?? contexto?.currency;
  return typeof valor === 'string' && MONEDA.test(valor) ? valor : null;
}

// Compact: the figures are in the row (one group) or in `metrics` (several). With detail=true, in `metrics[].current`.
function grupos(fila, contextos) {
  const lista = Array.isArray(fila.metrics) && fila.metrics.length ? fila.metrics : [fila];
  return lista.filter(g => g && typeof g === 'object').map(grupo => {
    const actual = grupo.current && typeof grupo.current === 'object' ? grupo.current : grupo;
    const m = moneda(grupo, contextos);
    return { gasto: formato(actual.spend, m, 0), leads: formato(actual.leads, null, 0), cpl: formato(actual.cpl, m, 2) };
  });
}

function veredicto(fila) {
  const valor = fila.verdict ?? fila.effective_verdict;
  const clase = valor && typeof valor === 'object' ? valor.class : valor;
  return Object.hasOwn(VEREDICTOS, clase) ? VEREDICTOS[clase] : null;
}

// The window of the figures, only if the whole page shares the same dates.
function ventana(resultado) {
  const lista = Array.isArray(resultado?.windows) ? resultado.windows : [];
  const fechas = new Set(lista.filter(v => v && FECHA.test(v.from) && FECHA.test(v.to)).map(v => `${v.from}/${v.to}`));
  if (fechas.size !== 1) return '';
  const fecha = iso => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`));
  const [desde, hasta] = [...fechas][0].split('/');
  return desde === hasta ? fecha(desde) : `${fecha(desde)} – ${fecha(hasta)}`;
}

export function anuncios(resultado) {
  const filas = Array.isArray(resultado?.results) ? resultado.results : [];
  const contextos = Array.isArray(resultado?.contexts) ? resultado.contexts : [];
  return {
    filas: filas.slice(0, MAX).filter(fila => fila && typeof fila === 'object').map((fila, posicion) => ({
      clave: posicion,
      nombre: visible(fila.name) || 'Sin nombre',
      grupos: grupos(fila, contextos),
      veredicto: veredicto(fila),
    })),
    cliente: visible(resultado?.project_name),
    ventana: ventana(resultado),
    hayMas: (typeof resultado?.next_cursor === 'string' && resultado.next_cursor !== '') || resultado?.has_more === true,
  };
}
