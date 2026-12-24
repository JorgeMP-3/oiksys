import { connect } from './db.mjs';
import { loadDatabaseConfig } from './config.mjs';
import { seedMembership } from './membership.mjs';

if (process.argv.length !== 3 || process.argv[2] !== '--apply') {
  console.error('Usage: node src/seed-membership.mjs --apply');
  process.exitCode = 2;
} else {
  let db;
  try {
    db = connect(await loadDatabaseConfig());
    console.log(JSON.stringify(await seedMembership(db)));
  } catch {
    console.error('Membership seed failed; no changes committed.');
    process.exitCode = 1;
  } finally { if (db) await db.close(); }
}
