// What the table of pieces paints, taken only from the tool's result. It shows no UUID or email: if Plane did not
// expand the state or the assignee, it stays as «—» or «Sin asignar».
const MAX = 50;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const TONOS = { started: 'learn', completed: 'good' };
// An email is any word with an at sign in the middle; a UUID, with or without hyphens, also stuck to another character
// (`id_<uuid>`, `x<uuid>y`): without `\b`, which treats `_` and letters as part of the word.
const CORREO = /[^\s@]+@[^\s@]+/g;
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi;
// The connector cuts long names with «…» (the compact Analysis projection, at 48 characters): what is left of a UUID
// cut there is a run of eight or more hexadecimal characters or hyphens just before that final «…».
const UUID_CORTADO = /[0-9a-f-]{8,}…$/i;
const OCULTO = '…';

// The only place that turns free text from Plane into visible text. It changes each email or UUID for «…» and, if
// nothing readable is left, returns '' so that the caller puts its neutral text or leaves the value out.
export function visible(valor) {
  if (typeof valor !== 'string') return '';
  const limpio = valor.replace(UUID, OCULTO).replace(UUID_CORTADO, OCULTO).replace(CORREO, OCULTO).replace(/\s+/g, ' ').trim().slice(0, 300);
  return /[\p{L}\p{N}]/u.test(limpio.replaceAll(OCULTO, '')) ? limpio : '';
}

function persona(valor) {
  if (!valor || typeof valor !== 'object') return '';
  return visible(valor.display_name) || visible([valor.first_name, valor.last_name].filter(v => typeof v === 'string').join(' '));
}

function referencia(fila) {
  const numero = Number.isInteger(fila.sequence_id) ? fila.sequence_id : null;
  if (numero === null) return '';
  const proyecto = typeof fila.project__identifier === 'string' ? fila.project__identifier.trim() : '';
  return /^[A-Za-z0-9_]{1,12}$/.test(proyecto) ? `${proyecto}-${numero}` : `#${numero}`;
}

function estado(valor) {
  if (!valor || typeof valor !== 'object') return null;
  const nombre = visible(valor.name);
  if (!nombre) return null;
  return { nombre, color: COLOR.test(valor.color) ? valor.color : null, tono: TONOS[valor.group] ?? 'neutral' };
}

export function piezas(resultado) {
  const filas = Array.isArray(resultado?.results) ? resultado.results : [];
  return {
    filas: filas.slice(0, MAX).filter(fila => fila && typeof fila === 'object').map((fila, posicion) => ({
      clave: posicion,
      referencia: referencia(fila),
      nombre: visible(fila.name) || 'Sin título',
      estado: estado(fila.state),
      responsables: (Array.isArray(fila.assignees) ? fila.assignees : []).map(persona).filter(Boolean),
    })),
    hayMas: typeof resultado?.next_cursor === 'string' && resultado.next_cursor !== '',
  };
}
