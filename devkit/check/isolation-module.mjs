import { cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import es from './es.mjs';

process.once('disconnect', () => process.exit()); // it does not stay alone if whoever started it ends
process.once('message', async ({ dir, manifest, identity, meUrl, dataDir }) => {
  try {
    const require = createRequire(path.join(dir, 'package.json'));
    const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href);
    const pg = new PGlite(dataDir); // without a folder, in memory
    const adapt = (client) => ({ query: async (sql, params = []) => client.query(sql, params) });
    const db = { ...adapt(pg), transaction: (fn) => pg.transaction((tx) => fn(adapt(tx))), close: () => pg.close() };
    const { start } = await import(pathToFileURL(path.join(dir, 'server', 'index.ts')).href);
    const local = await start({ db, manifest, identity, meUrl });
    process.send({ port: local.port });
    process.on('message', async (message) => {
      if (message === 'state') {
        try {
          const tables = await pg.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
          const state = {};
          for (const { tablename } of tables.rows) {
            const table = tablename.replaceAll('"', '""');
            state[tablename] = (await pg.query(`SELECT to_jsonb(t)::text AS row FROM "${table}" t ORDER BY 1`)).rows;
          }
          process.send({ state });
        } catch { process.send({ error: es.stateUnreadable }); }
      }
      if (message?.copyTo) {
        // Nothing of this process runs while it copies, so the copy is whole.
        try { await pg.query('CHECKPOINT'); cpSync(dataDir, message.copyTo, { recursive: true }); process.send({ copied: true }); }
        catch (error) { process.send({ error: String(error?.message) }); }
      }
      if (message === 'close') { await local.close(); await db.close(); process.disconnect(); }
    });
  } catch (error) { process.exitCode = 1; process.send({ failed: String(error?.message) }, () => process.disconnect()); }
});
