// `oiksys company`: changes in the portal the same thing as its page (Administración, «Empresa»), with the portal open. Its
// input is what changes: { name?, logo?: "<svg …>", clientNoun? }. The pages are written once here before saving, and it
// ends when the portal already serves them (docs/contracts/oiksys-company-v1.md). It ends with 1 if nothing has changed, 3 if it
// is saved and the portal does not show it yet, and 2 if it was cut while saving and nobody knows.
import { randomUUID } from "node:crypto";
import { text } from "node:stream/consumers";
import { setTimeout as wait } from "node:timers/promises";
import { writePages } from "../../src/company-pages.mjs";
import { CompanyError, CompanyStore, folderCompany, SERVER } from "../../src/company-store.mjs";
import { loadConfig } from "../../src/config.mjs";
import { connect } from "../../src/db.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";

const PATIENCE = 30_000, open = { actor: SERVER, authorized: async () => true, catalogue: async () => ({ roles: [] }) };
let db, code = 1;
try {
  const change = JSON.parse(await text(process.stdin));
  db = connect((await loadConfig()).database);
  const store = new CompanyStore(db, folderCompany(MATRIX));
  const { id, company } = await store.current();
  const sent = { revision: id, request_id: randomUUID(), company: { ...company, ...(change.name ? { name: change.name } : {}),
    ...(change.logo ? { logo: { svg: change.logo } } : {}), ...(change.clientNoun ? { noun: change.clientNoun } : {}) } };
  const { next } = await store.perform("check", sent, open), pages = await writePages(next);
  await pages.remove();
  code = 2;
  const { revision } = await store.perform("put", sent, open), until = Date.now() + PATIENCE;
  code = 3;
  for (;;) {
    const seen = await fetch("http://127.0.0.1:8080/healthz").then(answer => answer.json()).catch(() => ({}));
    if (seen.company >= revision) break;
    if (Date.now() > until) throw new Error("the portal does not show it yet");
    await wait(300);
  }
} catch (error) {
  // Nothing of the request, only which part is wrong.
  if (error instanceof CompanyError) code = 1;
  console.error(["The company was not changed:", "Nobody knows whether the company was changed:", "The change is saved:"][code - 1], error instanceof CompanyError ? [error.error.code, error.error.part, error.error.problem].filter(Boolean).join(" ") : error.message);
  process.exitCode = code;
} finally { await db?.close().catch(() => {}); }
