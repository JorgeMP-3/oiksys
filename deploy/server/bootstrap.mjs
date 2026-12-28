// The first invitation is only for an empty directory. A missing link needs explicit host recovery.
import { randomUUID } from 'node:crypto';
import text from './es.json' with { type: 'json' };
import { loadConfig } from './src/config.mjs';
import { connect, migrate, MigrationHistoryError } from './src/db.mjs';
import { IdentityMap } from './src/auth-oidc/identity-map.mjs';
import { recover } from './src/auth-oidc/recovery.mjs';
import { endAllAgents } from './src/agents-generation.mjs';

let db;
try {
  const action = process.argv[2];
  const config = await loadConfig();
  db = connect(config.database);
  if (action !== 'status') await migrate(db);
  const [id] = config.ownerIds;
  const issuer = config.oidc.client.issuer;
  const [owner] = await db.query(`SELECT u.status, i.subject FROM oiksys_users u
    LEFT JOIN oiksys_identities i ON i.user_id=u.id AND i.issuer=$2 WHERE u.id=$1`, [id, issuer]);
  if (action === 'restored') {
    // An agent holds the generation its person had when it connected. After this none of those made until now is valid,
    // and the connector does not have to be running to know it (oiksys.agent-connections.v1).
    await endAllAgents(db);
  } else if (!owner && (action === 'resend' || action === 'status') &&
      !(await db.query('SELECT 1 FROM oiksys_users LIMIT 1')).length) {
    console.warn(text.continueInstall);
    if (action === 'resend') process.exitCode = 1;
  } else if (action === 'recover') {
    await recover(db, config, process.env.FIRST_ADMIN, process.env.RECOVERY_ACCOUNT);
    console.log(text.recoverySent);
  } else if (action === 'resend') {
    if (!owner?.subject || owner.status !== 'active') {
      console.error(text.ownerUnavailable);
      process.exitCode = 1;
    } else await config.accountsGateway.send('reenviar', { subject: owner.subject, solicitud: randomUUID() });
  } else if (!owner && !action) {
    if (!process.env.FIRST_ADMIN || (await db.query('SELECT 1 FROM oiksys_users LIMIT 1')).length)
      throw new Error('Expected the original owner');
    const { subject } = await config.accountsGateway.send('invitar', {
      solicitud: id, correo: process.env.FIRST_ADMIN, nombre: process.env.OWNER_NAME || text.owner, admin: true,
    });
    await new IdentityMap({ db }).firstOwner(issuer, subject, id);
  } else {
    if (!owner?.subject || owner.status !== 'active') console.warn(text.ownerUnavailable);
    for (const row of await db.query('SELECT user_id FROM pending_recoveries ORDER BY requested_at'))
      console.warn(text.pendingRecovery.replace('{id}', row.user_id));
  }
} catch (error) {
  console.error('Portal setup failed:', error instanceof MigrationHistoryError ? error.message : error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await db?.close();
}
