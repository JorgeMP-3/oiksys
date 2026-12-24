import { INSTALLATION } from "./installation.mjs";

// Project only fields needed by team tools; Plane's people and approval objects never leave this adapter.
export async function myPieces({ oauth, db, workspace, tokens, params }) {
  const empty = { schema_version: 'oiksys.bff-my-pieces.v1', alcance: 'estudio-piezas', vinculado: false,
    pending: [], to_review: [], next_cursor: { pending: null, to_review: null } };
  if (['oidc', 'emergency'].includes(tokens.provider)) return empty;
  const value = await oauth.section('studio', tokens, workspace, { mine: '1', ...params });
  if (value?.schema_version !== 'nexo-estudio.v2' || !Array.isArray(value.pending) || !Array.isArray(value.to_review)
      || !value.next_cursor || ['pending', 'to_review'].some(k => value.next_cursor[k] !== null && typeof value.next_cursor[k] !== 'string')) throw new Error('invalid_plane_response');
  const rows = await db.query('SELECT client_id, project_id FROM oiksys_client_plane_links WHERE valid_to IS NULL AND project_id IS NOT NULL');
  const clients = new Map(rows.map(row => [String(row.project_id), row.client_id]));
  const work = row => {
    const w = row?.work_item;
    if (!w || typeof w.id !== 'string' || typeof w.key !== 'string' || typeof w.name !== 'string'
        || typeof w.href !== 'string' || !/^\/[a-zA-Z0-9_-]+\/browse\/[a-zA-Z0-9_-]+\/$/.test(w.href)) throw new Error('invalid_plane_response');
    return { id: w.id, identifier: w.key, name: w.name, plane_url: `${INSTALLATION.plane}${w.href}` };
  };
  const pending = value.pending.map(row => {
    if (typeof row.phase !== 'string' || !row.project || typeof row.project.id !== 'string'
        || !(row.due_date === null || typeof row.due_date === 'string')) throw new Error('invalid_plane_response');
    return { ...work(row), phase: row.phase, client_id: clients.get(row.project.id) ?? null, due_date: row.due_date };
  });
  const to_review = value.to_review.map(row => {
    if (typeof row.what !== 'string' || typeof row.since !== 'string') throw new Error('invalid_plane_response');
    return { ...work(row), what: row.what, since: row.since };
  });
  return { ...empty, vinculado: true, pending, to_review, next_cursor: { pending: value.next_cursor.pending, to_review: value.next_cursor.to_review } };
}
