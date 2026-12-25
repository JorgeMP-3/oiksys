// What the table of pieces paints, taken only from the tool's result. It shows no UUID or email: if Plane did not
// expand the state or the assignee, it stays as «—» or «Sin asignar».
const MAX = 50;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const TONES = { started: 'learn', completed: 'good' };
// An email is any word with an at sign in the middle; a UUID, with or without hyphens, also stuck to another character
// (`id_<uuid>`, `x<uuid>y`): without `\b`, which treats `_` and letters as part of the word.
const EMAIL = /[^\s@]+@[^\s@]+/g;
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi;
// The connector cuts long names with «…» (the compact ad projection, at 48 characters): what is left of a UUID
// cut there is a run of eight or more hexadecimal characters or hyphens just before that final «…».
const TRUNCATED_UUID = /[0-9a-f-]{8,}…$/i;
const HIDDEN = '…';

// The only place that turns free text from Plane into visible text. It changes each email or UUID for «…» and, if
// nothing readable is left, returns '' so that the caller puts its neutral text or leaves the value out.
export function visible(value) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(UUID, HIDDEN).replace(TRUNCATED_UUID, HIDDEN).replace(EMAIL, HIDDEN).replace(/\s+/g, ' ').trim().slice(0, 300);
  return /[\p{L}\p{N}]/u.test(clean.replaceAll(HIDDEN, '')) ? clean : '';
}

function person(value) {
  if (!value || typeof value !== 'object') return '';
  return visible(value.display_name) || visible([value.first_name, value.last_name].filter(v => typeof v === 'string').join(' '));
}

function reference(row) {
  const number = Number.isInteger(row.sequence_id) ? row.sequence_id : null;
  if (number === null) return '';
  const project = typeof row.project__identifier === 'string' ? row.project__identifier.trim() : '';
  return /^[A-Za-z0-9_]{1,12}$/.test(project) ? `${project}-${number}` : `#${number}`;
}

function state(value) {
  if (!value || typeof value !== 'object') return null;
  const name = visible(value.name);
  if (!name) return null;
  return { name, color: COLOR.test(value.color) ? value.color : null, tone: TONES[value.group] ?? 'neutral' };
}

export function workItems(result) {
  const rows = Array.isArray(result?.results) ? result.results : [];
  return {
    rows: rows.slice(0, MAX).filter(row => row && typeof row === 'object').map((row, index) => ({
      key: index,
      reference: reference(row),
      name: visible(row.name) || 'Sin título',
      state: state(row.state),
      assignees: (Array.isArray(row.assignees) ? row.assignees : []).map(person).filter(Boolean),
    })),
    hasMore: typeof result?.next_cursor === 'string' && result.next_cursor !== '',
  };
}
