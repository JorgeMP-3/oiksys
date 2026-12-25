// First installation only. IAM retains the same subject if the delivery response is lost.
import { randomUUID } from 'node:crypto';
import text from './es.json' with { type: 'json' };
import { loadConfig } from './src/config.mjs';
import { connect, migrate } from './src/db.mjs';
import { IdentityMap } from './src/auth-oidc/identity-map.mjs';
import { seedMembership } from './src/membership.mjs';

const config = await loadConfig();
const db = connect(config.database);
try {
  await migrate(db);
  const [id] = config.ownerIds;
  const issuer = config.oidc.client.issuer;
  const [existing] = await db.query('SELECT subject FROM oiksys_identities WHERE user_id=$1 AND issuer=$2', [id, issuer]);
  if (process.argv[2] === 'resend' && existing) {
    await config.puertaAltas.orden('reenviar', { subject: existing.subject, solicitud: randomUUID() });
  } else if (!existing) {
    if (!process.env.FIRST_ADMIN || (await db.query('SELECT 1 FROM oiksys_users LIMIT 1')).length)
      throw new Error('Expected the original owner link');
    const { subject } = await config.puertaAltas.orden('invitar', {
      solicitud: id, correo: process.env.FIRST_ADMIN, nombre: text.owner, admin: true,
    });
    await db.tx(async tx => {
      const map = new IdentityMap({ db: tx });
      await tx.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1,'active',$2)", [id, Date.now()]);
      await map.audit(tx, id, 'user_created', id);
      await map.bind(tx, issuer, subject, id, id);
      await tx.run('INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,false)', [id, text.owner]);
      await seedMembership(tx);
    });
  }
} catch (error) {
  console.error('Portal setup failed:', error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await db.close();
}
