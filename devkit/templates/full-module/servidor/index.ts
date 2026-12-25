import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { ApiError, clientScope, createRouter, dailyRetention, migrate, postgresDatabase, readJson, scopeKey } from '../oiksys/servidor/index.mjs';

// The server of the module. The simulator and OikSys give it a database, the key of the identity and the address that
// answers which clients the person sees. `devkit comprobar` tries the isolation through GET /notas, which answers
// { notas: [{ id, text }] }, and POST /notas, which takes { texto } and answers { id, text }: keep both routes, also when
// the module does something else.
export async function start({ db, manifest, identity, meUrl, port = 0, host = '127.0.0.1' }) {
  const directory = fileURLToPath(new URL('../migraciones/', import.meta.url));
  await migrate(db, directory);
  const retention = dailyRetention(() => db.query('DELETE FROM notes WHERE created_at < now() - ($1 * interval \'1 day\')', [manifest.datos_propios.retencion_dias]));
  const server = createRouter({ name: manifest.nombre, identity, handle: async ({ req, url, claims, route }) => {
    const scope = manifest.datos_propios.alcance;
    const clientId = url.searchParams.get('cliente');
    const clientOwner = scope === 'cliente' || clientId !== null ? await clientScope({ meUrl, token: req.headers['x-oiksys-identity'], claims, clientId }) : null;
    const owner = scope === 'cliente' ? clientOwner : scopeKey(scope, claims);
    if (route === '/notas' && req.method === 'GET') return { body: { notas: (await db.query('SELECT id, text FROM notes WHERE owner = $1 ORDER BY created_at, id', [owner])).rows } };
    if (route === '/notas' && req.method === 'POST') {
      const data = await readJson(req);
      if (typeof data?.texto !== 'string' || !data.texto.trim() || data.texto.length > 2000) throw new ApiError(400, 'invalid_request');
      const note = { id: randomUUID(), text: data.texto.trim() };
      await db.query('INSERT INTO notes (id, owner, text) VALUES ($1, $2, $3)', [note.id, owner, note.text]);
      return { status: 201, body: note };
    }
    const match = route.match(/^\/notas\/([0-9a-f-]{36})$/);
    if (match && req.method === 'DELETE') {
      const removed = await db.query('DELETE FROM notes WHERE owner = $1 AND id = $2 RETURNING id', [owner, match[1]]);
      if (!removed.rows.length) throw new ApiError(404, 'not_found');
      return { body: { ok: true } };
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
