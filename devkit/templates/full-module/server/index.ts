import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { ApiError, clientScope, createRouter, dailyRetention, firstRows, migrate, postgresDatabase, readJson, scopeKey, visibleClients } from '../oiksys/server/index.mjs';

const ROWS = 1000; // in one answer of GET /notes/all

const textOf = (value) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000) throw new ApiError(400, 'invalid_request');
  return value.trim();
};

/** What the page read: it is compared as it comes, and never stored. */
const readAs = (value) => {
  if (typeof value !== 'string') throw new ApiError(400, 'invalid_request');
  return value;
};

// The server of the module. The simulator and OikSys give it a database, the key of the identity and the address that
// answers which clients the person sees. `devkit comprobar` tries the isolation through GET /notes, which answers
// { notes: [{ id, text }] }, and POST /notes, which takes { text } and answers { id, text }: keep both routes, also when
// the module does something else. PUT /notes/<id> changes one, { text, before }, only if it still says `before`, so that
// nobody undoes what another has just changed. DELETE takes it away, { before }, on the same condition. src/records.ts uses all
// of them.
export async function start({ db, manifest, identity, meUrl, port = 0, host = '127.0.0.1' }) {
  const directory = fileURLToPath(new URL('../migrations/', import.meta.url));
  await migrate(db, directory);
  const retention = dailyRetention(() => db.query('DELETE FROM notes WHERE created_at < now() - ($1 * interval \'1 day\')', [manifest.datos_propios.retencion_dias]));
  const server = createRouter({ name: manifest.nombre, identity, handle: async ({ req, url, claims, route }) => {
    const scope = manifest.datos_propios.alcance;
    // The rows of all the clients of whoever asks, together, in the order in which they were written. `clients` says which
    // ones it has looked in, and `next` from where to ask for the rest: null when there is no more.
    if (route === '/notes/all' && req.method === 'GET' && scope === 'cliente') {
      const [, at, last] = /^(\d{1,18})_([0-9a-f-]{36})$/.exec(url.searchParams.get('after') ?? `0_${'0'.repeat(36)}`) ?? [];
      if (!at) throw new ApiError(400, 'invalid_request');
      const clients = await visibleClients({ meUrl, token: req.headers['x-oiksys-identity'], claims });
      const { rows } = await db.query(`SELECT id, owner AS client, text, at::text FROM (SELECT id, owner, text, (extract(epoch FROM created_at) * 1000000)::bigint AS at FROM notes
        WHERE owner = ANY(string_to_array($1, ','))) AS seen WHERE (at, id) > ($2::text::bigint, $3) ORDER BY seen.at, id LIMIT ${ROWS + 1}`, [clients.join(','), at, last]);
      const page = firstRows(rows, ROWS), end = page.at(-1);
      return { body: { clients, notes: page.map(({ id, client, text }) => ({ id, client, text })), next: page.length < rows.length ? `${end.at}_${end.id}` : null } };
    }
    const clientId = url.searchParams.get('cliente');
    const clientOwner = scope === 'cliente' || clientId !== null ? await clientScope({ meUrl, token: req.headers['x-oiksys-identity'], claims, clientId }) : null;
    const owner = scope === 'cliente' ? clientOwner : scopeKey(scope, claims);
    if (route === '/notes' && req.method === 'GET') return { body: { notes: (await db.query('SELECT id, text FROM notes WHERE owner = $1 ORDER BY created_at, id', [owner])).rows } };
    if (route === '/notes' && req.method === 'POST') {
      const note = { id: randomUUID(), text: textOf((await readJson(req))?.text) };
      await db.query('INSERT INTO notes (id, owner, text) VALUES ($1, $2, $3)', [note.id, owner, note.text]);
      return { status: 201, body: note };
    }
    const match = route.match(/^\/notes\/([0-9a-f-]{36})$/);
    if (match && ['PUT', 'DELETE'].includes(req.method)) {
      const asked = await readJson(req), before = readAs(asked?.before), here = [owner, match[1], before];
      const { rows } = req.method === 'PUT' ? await db.query('UPDATE notes SET text = $4 WHERE owner = $1 AND id = $2 AND text = $3 RETURNING id, text', [...here, textOf(asked.text)])
        : await db.query('DELETE FROM notes WHERE owner = $1 AND id = $2 AND text = $3 RETURNING id', here);
      if (rows.length) return { body: req.method === 'PUT' ? rows[0] : { ok: true } };
      const there = await db.query('SELECT id FROM notes WHERE owner = $1 AND id = $2', here.slice(0, 2));
      throw there.rows.length ? new ApiError(409, 'changed_meanwhile') : new ApiError(404, 'not_found');
    }
    throw new ApiError(404, 'not_found');
  } });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
  return { port: server.address().port, retention, close: () => { retention.stop(); return new Promise((resolve) => server.close(resolve)); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = JSON.parse(await readFile(new URL('../oiksys-modulo.json', import.meta.url), 'utf8'));
  const db = await postgresDatabase(process.env.DATABASE_URL);
  await start({ db, manifest, identity: { jwk: JSON.parse(process.env.OIKSYS_PUBLIC_JWK), issuer: process.env.OIKSYS_IDENTITY_ISSUER, toolId: process.env.OIKSYS_TOOL_ID }, meUrl: process.env.OIKSYS_ME_URL, port: Number(process.env.PORT || 3000), host: process.env.HOST || '0.0.0.0' });
}
