// `oiksys fill` and `oiksys invite`, with the portal open (docs/contracts/oiksys-lists-v1.md). Its input is what is asked: { action, files?: { clients?, people? },
// owner, email?, yes? }. Without `yes` nothing is kept: it says what would happen, what to ask whoever installs and, in `yes`, what has to
// come back with their answer. Its output is one JSON, { text, code, question?, answers?, yes? }. What it says of anybody goes only there: never to an error.
import { text } from "node:stream/consumers";
import { loadConfig } from "../../src/config.mjs";
import { connect } from "../../src/db.mjs";
import { Filling } from "../../src/filling.mjs";
import T from "../../src/filling.es.mjs";
import { reporter } from "../../src/filling-report.mjs";
import { SettingsStore } from "../../src/admin-settings.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { Membership } from "../../src/membership.mjs";
import { MfaSync } from "../../src/mfa-sync.mjs";
import { PermissionsStore } from "../../src/permissions.mjs";
import { RoleStore } from "../../src/roles.mjs";

// As the portal puts them together (src/server.mjs).
function fillingOf(db, config, firstAdmin) {
  const settings = new SettingsStore(db, MATRIX), roles = new RoleStore(db, MATRIX, config.ownerIds, Date.now, settings), issuer = config.oidc.client.issuer;
  roles.membership = new Membership(db, "1", undefined, config.ownerIds);
  const permissions = new PermissionsStore(db, MATRIX, roles);
  roles.permissions = permissions;
  settings.mfa = roles.mfa = new MfaSync({ db, gateway: config.accountsGateway, roles, issuer });
  return new Filling({ db, roles, permissions, gateway: config.accountsGateway, issuer, outbox: Boolean(config.eventsOutbox), firstAdmin });
}

async function fill(filling, { files, yes }) {
  const lists = Object.fromEntries(Object.entries(files).map(([list, { data }]) => [list, Buffer.from(data, "base64")]));
  const says = reporter({ roles: MATRIX.roles, files: Object.fromEntries(Object.entries(files).map(([list, { name }]) => [list, name])) });
  if (yes) {
    const { plan, saved } = await filling.load(lists, yes);
    return saved ? { text: says.done(plan, (await filling.waiting()).length), code: 0 } : { text: [says.plan(plan), plan.wrong.length ? T.movedWrong : T.moved].join("\n\n"), code: 1 };
  }
  const { plan, mark } = await filling.check(lists), counts = says.counts(plan), told = says.plan(plan);
  if (plan.wrong.length) return { text: [told, T.fix].join("\n\n"), code: 1 };
  if (!counts.some(Boolean)) return { text: [told, T.nothing].join("\n\n"), code: 0 };
  return { text: [told, T.notYet].join("\n\n"), code: 0, question: T.ask(...counts), answers: T.yes, yes: mark };
}
async function invite(filling, { email, yes }) {
  const says = reporter({ roles: MATRIX.roles, files: {} });
  if (yes) { const rows = await filling.invite(yes); return { text: says.invited(rows, yes.length), code: rows.length === yes.length && rows.every((row) => row.state === "sent") ? 0 : 1 }; }
  const rows = await filling.waiting(email);
  if (!rows.length) return { text: email ? T.invite.noneOf(email) : T.invite.none, code: email ? 1 : 0 };
  return { text: says.waiting(rows), code: 0, question: T.invite.ask(rows.length), answers: [String(rows.length)], yes: rows.map((row) => row.id) };
}

let db;
try {
  const { action, owner, ...order } = JSON.parse(await text(process.stdin)), config = await loadConfig();
  if (!config.accountsGateway) throw Object.assign(new Error(), { code: "no_accounts" });
  db = connect(config.database);
  process.stdout.write(JSON.stringify(await { fill, invite }[action](fillingOf(db, config, owner), order)));
} catch (error) {
  // Nothing of the lists: what the database or a check says can carry a name.
  console.error("The list was not read:", error.code ?? error.name);
  process.exitCode = 1;
} finally { await db?.close().catch(() => {}); }
