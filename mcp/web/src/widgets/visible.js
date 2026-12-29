// An email is any word with an at sign in the middle; a UUID, with or without hyphens, also stuck to another character
// (`id_<uuid>`, `x<uuid>y`): without `\b`, which treats `_` and letters as part of the word.
const EMAIL = /[^\s@]+@[^\s@]+/g;
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi;
// The connector cuts long names with «…» (the compact ad projection, at 48 characters): what is left of a UUID
// cut there is a run of eight or more hexadecimal characters or hyphens just before that final «…».
const TRUNCATED_UUID = /[0-9a-f-]{8,}…$/i;
const HIDDEN = '…';

// The only place that turns free text into visible text. It changes each email or UUID for «…» and, if
// nothing readable is left, returns '' so that the caller puts its neutral text or leaves the value out.
export function visible(value) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(UUID, HIDDEN).replace(TRUNCATED_UUID, HIDDEN).replace(EMAIL, HIDDEN).replace(/\s+/g, ' ').trim().slice(0, 300);
  return /[\p{L}\p{N}]/u.test(clean.replaceAll(HIDDEN, '')) ? clean : '';
}
