// First installation only. IAM retains the same subject if the delivery response is lost.
import { randomUUID } from 'node:crypto';
import text from './es.json' with { type: 'json' };
import { loadConfig } from './src/config.mjs';
import { connect, migrate, MigrationHistoryError } from './src/db.mjs';
import { IdentityMap } from './src/auth-oidc/identity-map.mjs';
import { MATRIX } from './src/installation-roles.mjs';
import { PermisosStore } from './src/permisos.mjs';
import { SessionStore } from './src/session-store.mjs';

async function recover(db, config, issuer, owner) {
  const email = process.env.RECOVERY_ACCOUNT;
  const map = new IdentityMap({ db });
  // Match a stored invitation or the original owner. Never attach a new address to an account.
  const person = await map.tx(async tx => {
    const matches = await tx.query(`SELECT i.user_id, i.subject FROM oiksys_identities i
      JOIN oiksys_users u ON i.user_id=u.id WHERE i.issuer=$1 AND u.status='active'
      AND ((i.user_id=$2 AND $3::text=$4) OR EXISTS
        (SELECT 1 FROM invitations v WHERE v.user_id=i.user_id AND v.subject=i.subject AND v.email=$3))
      FOR UPDATE OF u, i`, [issuer, owner, email, process.env.FIRST_ADMIN]);
    if (matches.length !== 1) throw Object.assign(new Error(), {code: 'active_account_not_found'});
    const [target] = matches;
    await map.audit(tx, 'host', 'recovery_requested', target.user_id, issuer, target.subject);
    return target;
  });
  const result = await config.puertaAltas.orden('recover', {
    subject: person.subject, email, solicitud: randomUUID(),
  });
  if (result?.ok !== true) throw new Error();
  await map.tx(async tx => {
    // User IDs are in the encrypted session payload, never indexed in clear text.
    const store = new SessionStore({ db: tx, key: config.key });
    for (const { id, tokens } of await tx.query('SELECT id, tokens FROM sessions WHERE expires>$1', [Date.now()])) {
      if (store.decrypt(tokens, id).user?.id === person.user_id) await store.remove(id);
    }
    await map.audit(tx, 'host', 'recovery_sent', person.user_id, issuer, person.subject);
  });
  console.log('Recovery sent to the registered address. Previous sessions closed.');
}

// Administering grants no client. Without a first permission nobody would see the first client, not even whoever
// registers it, and it could not be given to anybody. The team starts by seeing the clients, and Administración changes it.
async function startPermissions(db) {
  const store = new PermisosStore(db, MATRIX, null);
  const changes = store.editable.map(({ id }) => ({ kind: 'rol', role: id, app: 'clientes', action: 'leer', clients: '*' }));
  const { status } = await store.update({ id: 'host', can_manage_roles: true }, { version: await store.version(), changes },
    async () => ({ is_owner: true }));
  if (status !== 200) throw new Error('Expected the first permissions');
}

let db;
try {
  const config = await loadConfig();
  db = connect(config.database);
  await migrate(db);
  const [id] = config.ownerIds;
  const issuer = config.oidc.client.issuer;
  const [existing] = await db.query('SELECT subject FROM oiksys_identities WHERE user_id=$1 AND issuer=$2', [id, issuer]);
  if (process.argv[2] === 'recover') {
    await recover(db, config, issuer, id);
  } else if (process.argv[2] === 'resend' && existing) {
    await config.puertaAltas.orden('reenviar', { subject: existing.subject, solicitud: randomUUID() });
  } else if (!existing) {
    if (!process.env.FIRST_ADMIN || (await db.query('SELECT 1 FROM oiksys_users LIMIT 1')).length)
      throw new Error('Expected the original owner link');
    await startPermissions(db);
    const { subject } = await config.puertaAltas.orden('invitar', {
      solicitud: id, correo: process.env.FIRST_ADMIN, nombre: process.env.OWNER_NAME || text.owner, admin: true,
    });
    await new IdentityMap({ db }).firstOwner(issuer, subject, id);
  }
} catch (error) {
  console.error('Portal setup failed:', error instanceof MigrationHistoryError ? error.message : error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await db?.close();
}
