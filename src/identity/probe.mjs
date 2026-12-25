// A probe session only counts inside forward_auth and for its two read paths.
import { randomUUID } from 'node:crypto';
import { CLIENT_ID } from '../clientes.mjs';
import { SessionStore } from '../session-store.mjs';
import { TOOL_NAME, RESERVED_NAMES } from '../tools.mjs';

const MODULES = new Set(['anuncios', 'tableros']);
export function probePaths(module, client, file) {
  if (module === 'herramienta') {
    if (!CLIENT_ID.test(client ?? '') || !TOOL_NAME.test(file ?? '') || RESERVED_NAMES.has(file)) throw new Error('invalid probe');
    return [`/m/${file}/`, '/api/herramientas/v1'];
  }
  if (!MODULES.has(module) || !CLIENT_ID.test(client ?? '')) throw new Error('invalid probe');
  if (module === 'anuncios') return [`/api/anuncios/v1/clients/${client}/series`, '/api/anuncios/v1/clients'];
  if (typeof file !== 'string' || !/^[A-Za-z0-9._-]{1,200}$/.test(file) || file === '.' || file === '..') throw new Error('invalid file');
  return [`/tableros/creatividades/${file}`, '/tableros/datos/anuncios.json'];
}
export async function probePerson(db, session, now = Date.now()) {
  const token = session?.tokens;
  if (token?.provider !== 'sonda' || !(MODULES.has(token.module) || token.module === 'herramienta') || !Array.isArray(token.paths)
    || token.paths.length !== 2 || session.expires <= now) return null;
  const [row] = await db.query('SELECT p.cliente, p.expires FROM sonda_principales p JOIN sonda_sesiones s ON s.principal=p.id WHERE p.id=$1 AND s.id=$2', [token.user?.id, session.id]);
  if (!row || row.expires <= now || session.expires > row.expires) return null;
  let expected;
  try { expected = probePaths(token.module, row.cliente, token.file); } catch { return null; }
  if (JSON.stringify(expected) !== JSON.stringify(token.paths)) return null;
  return { id: token.user.id, is_guest: false, plane_role: null, projects: [], can_manage_roles: false };
}
export async function startProbe({ db, key, module, client, file, registry, now = Date.now }) {
  const paths = probePaths(module, client, file), ids = [randomUUID(), randomUUID()], expiry = now() + 130_000;
  const tool = module === 'herramienta' ? await registry?.active(file) : null;
  return db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    const expired = await tx.query('SELECT id FROM sonda_principales WHERE expires <= $1', [now()]);
    for (const row of expired) await removePrincipal(tx, row.id, now(), 'probe_expired');
    const [valid] = await tx.query("SELECT id FROM oiksys_clients WHERE id=$1 AND state='active'", [client]);
    if (!valid) throw new Error('the client of the probe does not exist or is not active');
    if (module === 'herramienta') {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.tool_registry'))");
      const matches = await tx.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", [file]);
      if (!tool || tool.manifest.publicacion.nivel !== 'general' || matches.length !== 1 || matches[0].id !== tool.manifest.id) throw new Error('tool unavailable');
    }
    for (const [index, id] of ids.entries()) {
      if ((await tx.query('SELECT 1 FROM oiksys_users WHERE id=$1 UNION ALL SELECT 1 FROM identities WHERE user_id=$1', [id])).length) throw new Error('the identifier is taken');
      await tx.run('INSERT INTO sonda_principales VALUES ($1,$2,$3,$4)', [id, client, index === 0, expiry]);
      if (index === 0 && module !== 'herramienta') for (const app of ['anuncios', 'tableros']) {
        await tx.run('INSERT INTO permisos_persona VALUES ($1,$2,\'leer\',$3,\'sonda\',$4)', [id, app, JSON.stringify([client]), now()]);
        await tx.run("INSERT INTO permisos_audit (actor_id,scope,target_id,app,action,new_clients,changed_at) VALUES ('sonda','persona',$1,$2,'leer',$3,$4)", [id, app, JSON.stringify([client]), now()]);
      }
      if (index === 0 && tool) {
        await tx.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,'sonda',$3)", [id, tool.manifest.id, now()]);
        await tx.run("INSERT INTO permisos_audit (actor_id,scope,target_id,app,action,new_clients,changed_at) VALUES ('sonda','persona',$1,$2,'usar','true',$3)", [id, 'herramientas:' + tool.manifest.id, now()]);
      }
      await tx.run("INSERT INTO oiksys_identity_audit (at,actor,action,user_id) VALUES ($1,'sonda','probe_created',$2)", [now(), id]);
    }
    const store = new SessionStore({ db: tx, key, now, ttl: 120_000 });
    const created = [];
    for (const id of ids) {
      const session = await store.create({ provider: 'sonda', user: { id }, module, paths, file: file ?? null, toolId: tool?.manifest.id ?? null });
      await tx.run('INSERT INTO sonda_sesiones VALUES ($1,$2)', [session.id, id]);
      created.push(session);
    }
    return { ids, sessions: created, paths };
  });
}
async function removePrincipal(tx, id, at, action) {
  const [exists] = await tx.query('SELECT 1 FROM sonda_principales WHERE id=$1', [id]);
  if (!exists) return;
  // The identity snapshots do not hang from sessions with a cascade: they are withdrawn before their sessions.
  await tx.run('DELETE FROM identity_snapshots WHERE session_id IN (SELECT id FROM sonda_sesiones WHERE principal=$1)', [id]);
  await tx.run('DELETE FROM sessions WHERE id IN (SELECT id FROM sonda_sesiones WHERE principal=$1)', [id]);
  const rows = await tx.query('DELETE FROM permisos_persona WHERE user_id=$1 RETURNING app,action,clients', [id]);
  for (const row of rows) await tx.run("INSERT INTO permisos_audit (actor_id,scope,target_id,app,action,previous_clients,changed_at) VALUES ('sonda','persona',$1,$2,$3,$4,$5)", [id, row.app, row.action, row.clients, at]);
  const grants = await tx.query('DELETE FROM permisos_herramientas_persona WHERE user_id=$1 RETURNING herramienta,permitido', [id]);
  for (const grant of grants) await tx.run("INSERT INTO permisos_audit (actor_id,scope,target_id,app,action,previous_clients,changed_at) VALUES ('sonda','persona',$1,$2,'usar',$3,$4)", [id, 'herramientas:' + grant.herramienta, JSON.stringify(grant.permitido), at]);
  await tx.run('DELETE FROM sonda_principales WHERE id=$1', [id]);
  await tx.run("INSERT INTO oiksys_identity_audit (at,actor,action,user_id) VALUES ($1,'sonda',$2,$3)", [at, action, id]);
}
export async function endProbe({ db, probe, now = Date.now }) {
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    for (const id of probe.ids) await removePrincipal(tx, id, now(), 'probe_revoked');
  });
}
export async function removeAllProbes({ db, key, now = Date.now }) {
  const store = new SessionStore({ db, key, now });
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    for (const row of await tx.query('SELECT id FROM sonda_principales')) await removePrincipal(tx, row.id, now(), 'probe_revoked');
    // Earlier versions could enqueue a synthetic session after its principal's session was deleted.
    // Decrypt under row locks and delete only verified probe payloads, preserving real OAuth revocations.
    for (const row of await tx.query('SELECT id, tokens FROM revocations FOR UPDATE')) {
      if (store.decrypt(row.tokens, row.id)?.provider === 'sonda')
        await tx.run('DELETE FROM revocations WHERE id=$1', [row.id]);
    }
  });
}

export function filteredCorrectly(module, client, first, second) {
  if (module === 'herramienta') return Array.isArray(first?.herramientas) && Array.isArray(second?.herramientas)
    && first.herramientas.length === 1 && first.herramientas[0].nombre === client && second.herramientas.length === 0;
  if (module === 'anuncios') return Array.isArray(first?.clients) && Array.isArray(second?.clients)
    && first.clients.some(item => item.oiksys_id === client)
    && first.clients.every(item => item.oiksys_id === client) && second.clients.length === 0;
  if (module === 'tableros') return first?.permisos === 'panel' && second?.permisos === 'panel'
    && Array.isArray(first.anuncios) && Array.isArray(second.anuncios)
    && first.anuncios.some(item => item.cliente === client)
    && first.anuncios.every(item => item.cliente === client) && second.anuncios.length === 0;
  return false;
}
