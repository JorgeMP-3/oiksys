// What the summary of a client's results paints, taken only from the result of `get_analysis_dealer_results`: the
// orders of this month and the previous one, with their source, and Meta's leads, spend and CPL by account. It
// calculates no figure: it puts them side by side as they arrive. A missing figure is «—», never a zero. It paints no
// UUID or email: accounts come out as «Cuenta 1», «Cuenta 2» and free text goes through `visible`.
import { visible } from './datos.js';

const NIVELES = [['account', 'cuenta'], ['campaign', 'campañas'], ['ad', 'anuncios']];
const METRICAS = [['leads', 'Leads'], ['spend', 'Gasto'], ['cpl', 'CPL']];
const MES = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MONEDA = /^[A-Z]{3}$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const MAX_CUENTAS = 10;
const CONCILIACION = { incomplete: 'incompleta', mismatch: 'con diferencias', unmatched: 'con diferencias' };

export function mes(valor, month = 'long') {
  const partes = typeof valor === 'string' ? MES.exec(valor) : null;
  if (!partes) return '';
  const fecha = new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, 1));
  return new Intl.DateTimeFormat('es-ES', { month, year: 'numeric', timeZone: 'UTC' }).format(fecha);
}

function dia(valor) {
  if (typeof valor !== 'string') return '';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(fecha);
}

function entero(valor) {
  return Number.isInteger(valor) && valor >= 0 ? new Intl.NumberFormat('es-ES').format(valor) : '—';
}

function importe(valor, moneda) {
  const texto = typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : valor;
  if (typeof texto !== 'string' || !DECIMAL.test(texto)) return '—';
  const numero = Number(texto);
  if (!MONEDA.test(moneda ?? '')) return new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numero);
  try {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: moneda }).format(numero);
  } catch {
    return `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numero)} ${moneda}`;
  }
}

function pedidos(periodo) {
  const orders = periodo?.orders;
  if (!orders || typeof orders !== 'object') return { valor: '—', fuente: '' };
  return {
    valor: entero(orders.pedidos),
    fuente: [visible(orders.source), dia(orders.observed_at)].filter(Boolean).join(' · '),
  };
}

// Complete coverage follows the server's rule: the days asked for are the days consulted, and none is missing.
function incompleta(cobertura) {
  if (cobertura === undefined || cobertura === null) return false;
  if (typeof cobertura === 'string') return cobertura !== 'complete';
  if (typeof cobertura !== 'object') return true;
  if ('query' in cobertura || 'delivery' in cobertura) return true;
  if (cobertura.status !== undefined) return cobertura.status !== 'complete';
  return !(cobertura.requested_days != null && cobertura.requested_days === cobertura.queried_days
    && !cobertura.failed_days && !cobertura.partial_days && !cobertura.retained_rows);
}

// Compact: the group points at `contexts[i]`. With detail=true it brings its native fields inside.
function contexto(grupo, resultado) {
  const contextos = Array.isArray(resultado?.contexts) ? resultado.contexts : [];
  const propio = Number.isInteger(grupo.context) ? contextos[grupo.context] : grupo;
  return propio && typeof propio === 'object' ? propio : {};
}

// The same account in both months: same account, currency, origin and definition; the window is the only thing that
// changes.
function clave(ctx, resultado) {
  const definiciones = Array.isArray(resultado?.definitions) ? resultado.definitions : [];
  const definicion = Number.isInteger(ctx.definition) ? definiciones[ctx.definition] : ctx.definition;
  return JSON.stringify([ctx.account_id ?? null, ctx.currency ?? null, ctx.data_origin ?? null, definicion ?? null]);
}

function grupos(periodo) {
  if (Array.isArray(periodo?.groups)) return periodo.groups;
  return Array.isArray(periodo?.metrics?.groups) ? periodo.metrics.groups : [];
}

function nivel(grupo) {
  const totales = grupo?.totals && typeof grupo.totals === 'object' ? grupo.totals : {};
  for (const [clave, nombre] of NIVELES) {
    const valor = totales[clave];
    if (valor && typeof valor === 'object') {
      // Compact: `coverage` only exists if something is missing. With detail=true, the query's and the delivery's.
      const falta = [valor.coverage, grupo.coverage?.[clave], valor.delivery_coverage].some(incompleta);
      return { clave, nombre, valores: valor, incompleta: falta };
    }
  }
  return null;
}

function conciliacion(grupo) {
  const estado = grupo?.reconciliation?.status;
  if (estado === undefined || estado === null || estado === 'matched') return '';
  return CONCILIACION[estado] || visible(estado) || 'sin cuadrar';
}

export function resultados(resultado) {
  const datos = resultado && typeof resultado === 'object' ? resultado : {};
  const periodos = { actual: datos.current ?? {}, anterior: datos.previous ?? {} };
  const cuentas = new Map();
  for (const [lado, periodo] of Object.entries(periodos)) {
    for (const grupo of grupos(periodo)) {
      if (!grupo || typeof grupo !== 'object') continue;
      const ctx = contexto(grupo, datos);
      const id = clave(ctx, datos);
      if (!cuentas.has(id)) {
        if (cuentas.size >= MAX_CUENTAS) continue;
        cuentas.set(id, {
          clave: cuentas.size,
          nombre: `Cuenta ${cuentas.size + 1}`,
          moneda: MONEDA.test(ctx.currency ?? '') ? ctx.currency : '',
          prueba: typeof ctx.data_origin === 'string' && ctx.data_origin !== 'real',
          actual: null, anterior: null,
        });
      }
      const cuenta = cuentas.get(id);
      if (!cuenta[lado]) cuenta[lado] = { nivel: nivel(grupo), conciliacion: conciliacion(grupo) };
    }
  }
  const presentes = METRICAS.filter(([clave]) => [...cuentas.values()].some(c =>
    ['actual', 'anterior'].some(lado => c[lado]?.nivel && clave in c[lado].nivel.valores)));
  const lista = [...cuentas.values()].map(cuenta => {
    const niveles = [...new Set(['actual', 'anterior'].map(l => cuenta[l]?.nivel?.nombre).filter(Boolean))];
    const valor = (lado, metrica) => {
      const v = cuenta[lado]?.nivel?.valores?.[metrica];
      return metrica === 'leads' ? entero(v) : importe(v, cuenta.moneda);
    };
    const avisos = [];
    for (const [lado, texto] of [['actual', mes(periodos.actual.month)], ['anterior', mes(periodos.anterior.month)]]) {
      const de = texto ? ` en ${texto}` : '';
      if (cuenta[lado]?.nivel?.incompleta) avisos.push(`Cobertura incompleta${de}.`);
      if (cuenta[lado]?.conciliacion) avisos.push(`Anuncios y campañas: conciliación ${cuenta[lado].conciliacion}${de}.`);
    }
    return {
      clave: cuenta.clave, nombre: cuenta.nombre, moneda: cuenta.moneda, prueba: cuenta.prueba,
      nivel: niveles.join(' / '),
      filas: presentes.map(([clave, etiqueta]) => ({ clave, etiqueta, actual: valor('actual', clave), anterior: valor('anterior', clave) })),
      avisos,
    };
  });
  const sinConsultar = ['actual', 'anterior'].map(lado => {
    const lista = periodos[lado].unqueried_accounts ?? periodos[lado].metrics?.unqueried_accounts;
    return Array.isArray(lista) ? lista.length : 0;
  });
  const conector = datos.connector ?? periodos.actual.connector ?? periodos.actual.metrics?.connector;
  return {
    cliente: visible(datos.project_name),
    actual: { mes: mes(periodos.actual.month), corto: mes(periodos.actual.month, 'short'), pedidos: pedidos(periodos.actual) },
    anterior: { mes: mes(periodos.anterior.month), corto: mes(periodos.anterior.month, 'short'), pedidos: pedidos(periodos.anterior) },
    cuentas: lista,
    sinConsultar: Math.max(...sinConsultar),
    sinConector: conector && typeof conector === 'object' && conector.configured === false,
  };
}
