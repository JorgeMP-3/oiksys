// One company, from an earlier release to the one of this checkout and back. Only on a disposable --lab host.
//
//   node deploy/server/test/earlier-release.mjs company   fills a lab just installed from the earlier release, and stops it
//   node deploy/server/test/earlier-release.mjs trial     updates it to this commit, goes back, updates again, copies and restores
//   node deploy/server/test/earlier-release.mjs look      takes the pictures again, of the company as it is now
//   node deploy/server/test/earlier-release.mjs night     the unattended check from a fresh earlier installation
//
// What each person finds is read before the first change and compared after every step. accounts.mjs --applications
// updates an installation to a copy of itself; this one crosses two real releases. How to run it: earlier-release.md.
// The passwords and the keys of the phones are random, of invented people, and stay in a private folder of this host.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import https from "node:https";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, devices } from "playwright-core";
import { png } from "../../../test-support/problems-cases.mjs";

const REPO = fileURLToPath(new URL("../../../", import.meta.url)), STATE = "/var/lib/oiksys", KEPT = "/var/lib/oiksys-trial";
const NEW = REPO + "deploy/server/oiksys", INSTALLED = STATE + "/release/deploy/server/oiksys", APPOINTMENTS = REPO + "deploy/appointments";
const PICTURES = "test-results/earlier-release/", APP = "appointments";
const settings = JSON.parse(readFileSync(STATE + "/settings.json", "utf8"));
assert.equal(settings.LAB, "1", "Only on a lab");
const origin = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const run = (file, ...args) => execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 2 ** 28 }).trim();
const revision = () => readFileSync(STATE + "/release/revision", "utf8").trim();
const sha = (value) => createHash("sha256").update(value).digest("hex");
const day = (n) => new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date())) + n * 86400_000).toISOString().slice(0, 10);

const PEOPLE = {
  owner: { email: settings.FIRST_ADMIN, role: "admin", owner: true },
  sol: { email: "sol@workshop.test", name: "Sol Taller", role: "member" },
  mar: { email: "mar@workshop.test", name: "Mar Taller", role: "member" },
  luz: { email: "luz@workshop.test", name: "Luz Visita", role: "client" },
};
const LATER = { email: "nube@workshop.test", name: "Nube Taller", role: "member" };

let step = "start", made = day(0); // The day of the company: the trial can be another one.
const said = [], tell = (line) => { said.push(line); console.log("RESULT " + line); };
const failures = [], fails = (line) => { failures.push(line); tell("FAILS: " + line); };
let slowest = { ms: 0 }; // Of what the accounts service answers to these browsers, and in which step.
const at = (label) => { step = label; console.log(new Date().toISOString().slice(11, 19), label); };

// ---- The browser, the mail and the phone of each person

const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${settings.PORTAL} 127.0.0.1, MAP ${settings.LOGIN} 127.0.0.1`] });
const opened = [], external = new Set();
async function newPage() {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "es-ES", viewport: { width: 1440, height: 960 } });
  await context.route(/^https?:/, (route) => {
    const target = new URL(route.request().url()).origin;
    if ([origin, login].includes(target)) return route.continue();
    external.add(target);
    return route.abort();
  });
  const page = await context.newPage();
  opened.push(page);
  page.on("requestfinished", (request) => {
    const ms = Math.round(request.timing().responseStart), url = new URL(request.url());
    if (url.origin === login && ms > slowest.ms) slowest = { ms, path: url.pathname, step };
  });
  page.on("requestfailed", (request) => { if (/NETWORK_CHANGED/.test(request.failure()?.errorText)) dropped.get(page)?.push(new URL(request.url()).pathname); });
  page.setDefaultTimeout(60_000); // A busy machine has taken 20 seconds to answer a password.
  return page;
}
// The network changes under the browser in each operation: read again what got no answer, never a write.
async function again(read) {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); } catch (error) { if (!/net::ERR_|Failed to fetch|interrupted by another/.test(error.message) || attempt > 8) throw error; await wait(1000); }
  }
}
/**
 * This browser is on the server. When Docker changes the networks, Chromium drops what it was loading (ERR_NETWORK_CHANGED), and a
 * page that loses its script stays empty and says nothing. People are on another machine: load it again, and count it.
 */
const dropped = new WeakMap();
let reloaded = 0;
async function go(page, path, ready = "main") {
  for (let attempt = 0; ; attempt++) {
    dropped.set(page, []);
    const answer = await again(() => page.goto(origin + path, { waitUntil: "load" }));
    if (!dropped.get(page).length || attempt > 5) { await page.locator(ready).first().waitFor(); return answer; }
    reloaded++;
    console.log("Loaded again, the network of the server changed:", path, dropped.get(page).join(" "));
    await wait(1000);
  }
}
const evaluate = (page, path, method, body) => page.evaluate(async ({ path, method, body }) => {
  const headers = method === "GET" ? {} : { "content-type": "application/json", "x-csrf-token": (await (await fetch("/auth/session")).json()).csrf_token };
  const answer = await fetch(path, { method, headers, ...(body && { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json().catch(() => null) };
}, { path, method, body });
const get = (page, path) => again(() => evaluate(page, path, "GET"));
async function send(page, path, body, expected, method = "POST") {
  const answer = await evaluate(page, path, method, body);
  assert.equal(answer.status, expected, `${method} ${path}: ${JSON.stringify(answer.data)}`);
  return answer.data;
}

async function invitation(email) {
  const host = run("docker", "inspect", "-f", "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}", "oiksys-mailbox-1");
  const api = async (path) => (await fetch(`http://${host}:8025/api/v1/${path}`, { headers: { connection: "close" } })).json();
  for (let attempt = 0; attempt < 60; attempt++) {
    const latest = (await api("messages")).messages.find(({ To }) => To.some(({ Address }) => Address === email));
    if (latest) return (await api("message/" + latest.ID)).Text.match(/https:\/\/\S+/)[0];
    await wait(500);
  }
  throw Error("No invitation");
}
/** RFC 6238. A code works once and the service takes the next one too: wait only when both are used. */
const used = new Map();
async function nextCode(seed) {
  const turn = Math.max(Math.floor((Date.now() + 5000) / 30000), (used.get(seed) ?? 0) + 1), counter = Buffer.alloc(8);
  used.set(seed, turn);
  await wait(Math.max(0, (turn - 1) * 30000 - Date.now()));
  const bits = [...seed.replace(/=+$/, "")].map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  counter.writeBigUInt64BE(BigInt(turn));
  const mac = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)))).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}
const submit = (page) => page.locator('button[type="submit"]:visible').last().click();
const passwords = (page) => page.locator('input[type="password"]:visible');
async function signIn(page, person) {
  const name = page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible, input[autocomplete="username"]:visible').first();
  await name.waitFor();
  await name.fill(person.email);
  await passwords(page).first().fill(person.password);
  await submit(page);
  const code = page.locator("#validation-code-input");
  await code.waitFor();
  await code.fill(await nextCode(person.seed));
  await submit(page);
  await page.waitForURL((url) => url.origin === origin && !url.pathname.startsWith("/auth/"));
  await page.waitForTimeout(750);
}
async function comeBack(person) {
  const page = await newPage();
  await again(() => page.goto(origin + "/auth/oidc/login"));
  await signIn(page, person);
  return page;
}
/** From the link of the mail to the portal. `person` keeps the password and the key of the phone. */
async function enroll(person, link, photo = async () => {}) {
  const page = await newPage();
  let seed;
  page.on("response", async (answer) => {
    if (!answer.url().startsWith(login) || !answer.url().includes("/executor/")) return;
    const { config_url } = (await answer.json().catch(() => null)) ?? {};
    if (config_url) seed = new URL(config_url).searchParams.get("secret");
  });
  person.password = randomBytes(24).toString("base64url");
  await page.goto(link);
  await page.locator('button[type="submit"]:visible').last().waitFor();
  await photo(page, "1-opened");
  // The enrolment starts with the face, except in releases before that one. This is the other way.
  const codes = page.locator('a[href*="way=codes"]');
  if (await codes.count()) {
    await codes.click();
    await page.waitForURL(/way=codes/);
  }
  await submit(page);
  await passwords(page).nth(1).waitFor();
  await photo(page, "2-password");
  await passwords(page).first().fill(person.password);
  await passwords(page).nth(1).fill(person.password);
  await submit(page);
  const code = page.locator('input[autocomplete="one-time-code"]:visible, input[name="code"]:visible').first();
  await code.waitFor();
  for (let n = 0; !seed && n < 20; n++) await wait(100);
  person.seed = seed;
  await code.fill(await nextCode(seed));
  await submit(page);
  // The last code leaves them in the portal. Releases before that one asked them to sign in.
  const form = page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible').first();
  await Promise.any([form.waitFor(), page.waitForURL((url) => url.origin === origin && !url.pathname.startsWith("/auth/"))]);
  if (await form.count()) await signIn(page, person);
  return page;
}

// ---- What each person finds

const rows = (list, ...keys) => list.map((one) => Object.fromEntries(keys.map((key) => [key, one[key] ?? null]))).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
async function finds(who, page) {
  const { user } = (await get(page, "/auth/session")).data ?? {}, found = { session: { owner: user?.is_owner, role: user?.role, guest: user?.is_guest, name: user?.display_name } };
  found.profile = (await get(page, "/api/profile")).data?.profile ?? null;
  const visits = await get(page, `/api/citas/v1/lista?desde=${made}&dias=31`);
  found.appointments = visits.status === 200 ? rows(visits.data.items, "id", "client", "date", "time", "reason", "arrived") : visits.status;
  if (who === "luz") return found;
  // On screen, not in an answer: it is what this person reads. Since the page with logos a row begins with the
  // initials of the client, so the name is read where each release draws it: the two of them are compared here.
  await go(page, "/next/clientes/", ".ok-client, .ok-none");
  found.clients = (await page.locator(".ok-client .ok-row-main > b, .ok-client .ok-directory-name b").allInnerTexts()).map((text) => text.trim()).sort();
  if (who !== "owner") return found;
  found.registry = rows((await get(page, "/api/admin/client-registry")).data.clients, "id", "name", "state", "version");
  found.people = rows((await get(page, "/api/admin/identities")).data.identities, "id", "name", "status", "role");
  found.invitations = rows((await get(page, "/api/admin/invitations")).data.invitations, "email", "name", "role", "state");
  const { templates, exceptions } = (await get(page, "/api/admin/permisos")).data;
  Object.assign(found, { templates, exceptions });
  return found;
}
/** What each one reads in Ayuda, with its pictures. An earlier release may not have it: apart from what is compared in both. */
const problems = async (pages) => Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([who, page]) => {
  const { status, data } = await get(page, "/api/problems/v1");
  if (status !== 200) return [who, status];
  return [who, await Promise.all(data.items.map(async ({ id }) => {
    const { item } = (await get(page, "/api/problems/v1/" + id)).data;
    const pictures = await Promise.all(item.messages.filter(({ picture }) => picture).map(({ picture }) => again(() => page.evaluate(async (src) => {
      const answer = await fetch(src), sum = await crypto.subtle.digest("SHA-256", await answer.arrayBuffer());
      return [answer.status, new Uint8Array(sum).toHex()];
    }, picture.src))));
    return { item, pictures };
  }))];
})));
const everybody = async (pages) => Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([who, page]) => [who, await finds(who, page)])));
const logos = async () => (await Promise.all([[settings.PORTAL, "/brand/logo.svg"], [settings.LOGIN, "/static/brand/logo.svg"]].map(([host, path]) => ask(host, path)))).map(({ status, body }) => (status === 200 ? sha(body).slice(0, 12) : status));
const ask = (host, path) => new Promise((done) => {
  https.get({ host: "127.0.0.1", servername: host, headers: { host }, path, rejectUnauthorized: false, agent: false, timeout: 5000 }, (answer) => {
    const chunks = []; answer.on("data", (chunk) => chunks.push(chunk)); answer.on("end", () => done({ status: answer.statusCode, body: Buffer.concat(chunks) }));
  }).on("timeout", function () { this.destroy(); }).on("error", (error) => done({ status: error.code, body: "" }));
});

// What the accounts service writes by itself while it works, and what is written again, with new names, in each start: the
// sign-in rules, by the installer, and the permissions of its own user, by the accounts service. Of these last ones,
// `RULES` and `PERMISSIONS` compare what they say.
const MOVES = new Set(["tasks_schedules_schedule", "tasks_task", "tasks_tasklog", "tasks_workerstatus", "events_event", "providers_oauth2_accesstoken", "policies_reputation_reputation",
  "policies_policybinding", "policies_policybindingmodel", "flows_flowstagebinding"].map((name) => "authentik public.authentik_" + name)
  .concat("authentik public.django_postgres_cache_cacheentry", "authentik public.django_channels_postgres_groupchannel",
    "authentik public.guardian_rolemodelpermission", "authentik public.guardian_roleobjectpermission"));
const RULES = `SELECT f.slug, s.name, fb."order", fb.evaluate_on_plan, fb.re_evaluate_policies, p.name AS policy, b."order" AS turn, b.enabled, b.negate, b.failure_result, b.timeout
  FROM authentik_flows_flowstagebinding fb JOIN authentik_flows_flow f ON f.flow_uuid=fb.target_id JOIN authentik_flows_stage s ON s.stage_uuid=fb.stage_id
  LEFT JOIN authentik_policies_policybinding b ON b.target_id=fb.policybindingmodel_ptr_id LEFT JOIN authentik_policies_policy p ON p.policy_uuid=b.policy_id`;
const PERMISSIONS = ["model", "object"].map((kind) => `SELECT r.name, c.app_label, c.model, p.codename, ${kind === "object" ? "g.object_pk" : "''"} AS object
  FROM guardian_role${kind}permission g JOIN authentik_rbac_role r ON r.uuid=g.role_id JOIN auth_permission p ON p.id=g.permission_id JOIN django_content_type c ON c.id=p.content_type_id`).join(" UNION ALL ");
const sql = (database, text) => run("docker", "exec", "oiksys-postgres-1", "psql", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-tAc", text);
// Restoring gives everybody a new one, so that no agent of before is valid (oiksys-agent-connections-v1.md). `generations`
// asks that it did; the rest of each person has to be as it was.
const whole = (table) => (table === "public.oiksys_users" ? "(to_jsonb(t) - 'agents_generation')" : "t");
const generations = () => new Map(sql("bff", "SELECT id, agents_generation FROM oiksys_users").split("\n").map((line) => line.split("|")));
/** What is stored, table by table, without a browser: how many rows and what they say. */
function inside() {
  const read = (database) => sql(database, "SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1").split("\n");
  const sums = (database) => sql(database, read(database).map((table) => `SELECT '${database} ${table} ' || count(*) || ' ' || md5(coalesce(string_agg(${whole(table)}::text, '|' ORDER BY ${whole(table)}::text), '')) FROM ${table} t`).join(" UNION ALL "));
  const says = [["sign-in rules", RULES], ["role permissions", PERMISSIONS]].map(([name, text]) => sql("authentik", `SELECT '${name} ' || count(*) || ' ' || md5(string_agg(t::text, '|' ORDER BY t::text)) FROM (${text}) t`));
  const book = run("docker", "exec", `oiksys-app-${APP}-1`, "node", "-e", `const { DatabaseSync } = require("node:sqlite"); const db = new DatabaseSync("/data/appointments.db", { readOnly: true });
    for (const table of ["visits", "cancelled"]) { const all = db.prepare("SELECT * FROM " + table + " ORDER BY id").all(); console.log("citas " + table + " " + all.length + " " + require("node:crypto").createHash("md5").update(JSON.stringify(all)).digest("hex")); }`);
  const files = run("sh", "-c", `cd ${STATE} && find site secrets applications/*/server applications/*/credential release/revision previous/revision -type f | sort | xargs sha256sum`).split("\n").map((line) => { const [sum, name] = line.split(/\s+/); return `file ${name} 1 ${sum}`; });
  return Object.fromEntries([...sums("bff").split("\n"), ...sums("authentik").split("\n"), ...says, ...book.split("\n"), ...files].map((line) => { const parts = line.split(" "); return [parts.slice(0, 2).join(" "), parts.slice(2).join(" ")]; }));
}
const count = (all, name) => Number(all[name]?.split(" ")[0]);

/** What only a person can judge (earlier-release.md), on a computer and on an iPhone. */
const SIGN_IN = "/auth/oidc/login", LOOK = {
  nobody: { entrada: "/", cuentas: SIGN_IN },
  owner: { inicio: "/next/", clientes: "/next/clientes/", citas: "/citas/", ayuda: "/next/guias/", perfil: "/next/perfil/", administracion: "/equipo/#altas", permisos: "/equipo/?ver=puestos&abre=member" },
  sol: { inicio: "/next/", clientes: "/next/clientes/", citas: "/citas/", ayuda: "/next/guias/", perfil: "/next/perfil/" },
  luz: { inicio: "/", citas: "/citas/" },
};
async function look(label, pages) {
  at("pictures: " + label);
  mkdirSync(PICTURES, { recursive: true });
  const nobody = await newPage();
  await Promise.all(Object.entries(LOOK).map(async ([who, places]) => {
    const page = pages[who] ?? nobody;
    for (const [name, path] of Object.entries(places)) for (const [size, viewport] of [["computer", { width: 1440, height: 960 }], ["iphone", devices["iPhone 13"].viewport]]) {
      await page.setViewportSize(viewport);
      await page.goto("about:blank"); // Until the release of its new page, Administración reads which tab it is only when it loads.
      if (path === SIGN_IN) { await again(() => page.goto(origin + path)); await passwords(page).first().waitFor(); } else await go(page, path);
      // The panels of Administración arrive after the page, and until then it says nothing.
      if (path.startsWith("/equipo/")) {
        const from = Date.now();
        await page.locator("select:visible, .adm-row:visible, #ok-permits:visible").first().waitFor({ timeout: 20_000 }).then(() => console.log(`The panel ${name} ${size} took ${Date.now() - from} ms`), () => fails(`${label}: ${path} stays empty (${size})`));
      }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${PICTURES}${label}-${who}-${name}-${size}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 960 });
  }));
  await nobody.context().close();
}

// ---- The company

async function company(nightly = false) {
  assert.ok(!existsSync(KEPT), "This company already exists");
  mkdirSync(KEPT, { mode: 0o700 });
  const people = structuredClone(PEOPLE), pages = {};
  at("the owner comes in");
  pages.owner = await enroll(people.owner, await invitation(people.owner.email));
  const { owner } = pages;
  at("invite and enrol two members and a guest");
  for (const { name, email, role } of [people.sol, people.mar, people.luz]) await send(owner, "/api/admin/invitations", { nombre: name, correo: email, role }, 202);
  await Promise.all(["sol", "mar", "luz"].map(async (who) => { pages[who] = await enroll(people[who], await invitation(people[who].email)); }));

  at("clients");
  const clients = {};
  for (const name of ["Nogal", "Óptica Faro", "Muebles Ñandú", "Clínica Roble", "Panadería Sauce"]) clients[name] = (await send(owner, "/api/admin/client-registry", { name }, 201)).id;
  const { version } = (await get(owner, "/api/admin/client-registry")).data.clients.find(({ id }) => id === clients["Panadería Sauce"]);
  await send(owner, "/api/admin/client-registry/" + clients["Panadería Sauce"], { version, state: "archived" }, 200, "PATCH");
  await send(pages.sol, "/api/profile", { status: "complete", theme: "dark" }, 200, "PUT");

  at("another logo, and Citas, which writes the pages again");
  const logo = readFileSync(new URL("./workshop.svg", import.meta.url), "utf8").replace("Taller Azul", "Taller Verde").replaceAll("#0047ff", "#0a7d3c");
  for (const name of ["logo", "favicon"]) writeFileSync(`${STATE}/site/public/brand/${name}.svg`, logo);
  // The earlier installer must see its own application manifest, even when the candidate adds permissions.
  const appointments = STATE + "/release/deploy/appointments";
  await must("add Citas", INSTALLED, "add-app", appointments, "--digest", digest(appointments, INSTALLED), "--roles", "admin", "member");

  at("permissions and appointments");
  await go(owner, "/next/");
  const { id: sol } = (await get(pages.sol, "/auth/session")).data.user;
  if (nightly) {
    // Give Sol every active client first. The ordinary grants below replace that with two.
    await permissions(owner, [{ kind: "persona", user_id: sol, app: "clientes", action: "leer", clients: "*" }]);
    assert.equal((await get(pages.sol, "/api/bff/v1/my-clients")).data.clients.length, 4);
  }
  await grants(owner, clients);
  const note = (page, client, date, time, reason) => send(page, "/api/citas/v1/lista", { id: randomUUID(), client: clients[client], date, time, reason }, 201);
  await go(pages.sol, "/next/");
  await permissions(owner, [{ kind: "persona", user_id: sol, app: APP, action: "editar", clients: [clients.Nogal] }]);
  await note(owner, "Nogal", day(0), "23:45", "Primera clase");
  await note(owner, "Óptica Faro", day(0), "23:50", "Medir la vista");
  await note(pages.sol, "Nogal", day(2), "10:30", "Segunda clase");
  await note(owner, "Muebles Ñandú", day(5), "09:00", "Elegir la madera");

  at("an invitation that nobody opens");
  await send(owner, "/api/admin/invitations", { nombre: LATER.name, correo: LATER.email, role: LATER.role }, 202);
  await invitation(LATER.email);
  const found = await everybody(pages);
  assert.deepEqual([found.owner.clients.length, found.sol.clients.length, found.mar.clients.length], [4, 2, 1], "Clients on screen");
  assert.deepEqual([found.owner.appointments.length, found.sol.appointments.length, found.mar.appointments, found.luz.appointments], [4, 3, 403, 403]);
  await park(pages);
  if (nightly) return { pages, people, found, logos: await logos() };
  writeFileSync(KEPT + "/company.json", JSON.stringify({ people, clients, found, logos: await logos(), revision: revision(), made }), { mode: 0o600 });
  await operator("stop", INSTALLED, "stop");
  tell(`the company is ready in ${revision().slice(0, 8)}: 4 people, 1 invitation not opened, 5 clients (1 archived), 4 appointments, its logo`);
}

// Keep the same four sessions through the upgrade. The manual trial below also exercises a broken release,
// app replacement and screen captures. None of those needs to delay the nightly check of grants and data.
async function night() {
  const earlier = revision(), next = run("git", "-C", REPO, "rev-parse", "HEAD");
  assert.notEqual(earlier, next);
  const { pages, people, found, logos: brand } = await company(true);
  const same = async (label, commit) => {
    at(label);
    assert.equal(revision(), commit);
    assert.deepEqual(await everybody(pages), found, label);
    assert.deepEqual(await logos(), brand);
    await park(pages);
    console.log("Night verified " + label);
  };
  await must("update", NEW, "update");
  await same("upgrade", next);
  // The browser is parked and the candidate is running. Nothing else uses the lab during the timing check.
  const checkSignIn = () => {
    console.log("Checking cancelled sign-ins");
    const { status, stdout } = spawnSync("python3", [REPO + "deploy/server/test/cancel.py", "--night"], { encoding: "utf8" });
    process.stdout.write(stdout ?? "");
    return { passed: status === 0, busy: stdout?.includes("Repeat sign-ins when idle") };
  };
  const first = process.argv.includes("--cancel") && checkSignIn();
  if (first?.passed && !first.busy) console.log("Cancelled sign-ins passed");
  const archive = KEPT + "/backup.tar.gz", before = generations();
  await must("backup", NEW, "backup", archive);
  assert.equal(statSync(archive).mode & 0o077, 0);
  await must("stop", NEW, "stop");
  // A different host has neither the stopped services nor the tagged portal image.
  const containers = () => run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=oiksys");
  run("docker", "rm", "-v", ...containers().split(/\s+/));
  assert.equal(containers(), "");
  run("docker", "image", "rm", "oiksys-local:" + next);
  renameSync(STATE, KEPT + "/original");
  assert.ok(!existsSync(STATE));
  await must("restore", NEW, "restore", archive);
  const restored = generations();
  assert.ok(before.size >= 4);
  for (const [id, generation] of before) assert.ok(restored.has(id) && restored.get(id) !== generation);
  for (const [who, page] of Object.entries(pages)) {
    if ((await get(page, "/auth/session")).status !== 200) {
      await page.context().close();
      pages[who] = await comeBack(people[who]);
    }
  }
  await same("restore", next);
  if (first && (!first.passed || first.busy)) {
    // The last idle minute on the candidate, before the earlier release replaces it.
    if (checkSignIn().passed) console.log("Cancelled sign-ins passed on retry");
    else { console.log("Cancelled sign-ins failed twice"); fails("Cancelled sign-ins"); }
  }
  await must("rollback", NEW, "rollback");
  await same("rollback", earlier);
}

async function permissions(page, changes) {
  const { version } = (await get(page, "/api/admin/permisos")).data;
  await send(page, "/api/admin/permisos", { version, changes }, 200, "PUT");
}
/** The owner sees everything; the members, some clients; only Sol has Citas. */
async function grants(owner, clients, onlyAppointments = false) {
  const people = (await get(owner, "/api/admin/invitations")).data.invitations, id = (email) => people.find((one) => one.email === email).user_id;
  const sol = [clients.Nogal, clients["Óptica Faro"]], one = (email, app, action, list) => ({ kind: "persona", user_id: id(email), app, action, clients: list });
  await permissions(owner, [
    ...["leer", "editar", "llegada"].map((action) => ({ kind: "rol", role: "admin", app: APP, action, clients: "*" })), one(PEOPLE.sol.email, APP, "leer", sol),
    ...(onlyAppointments ? [one(PEOPLE.sol.email, APP, "editar", [clients.Nogal])] : [{ kind: "rol", role: "admin", app: "clientes", action: "leer", clients: "*" },
      one(PEOPLE.sol.email, "clientes", "leer", sol), one(PEOPLE.mar.email, "clientes", "leer", [clients["Clínica Roble"]])])]);
}

// ---- The operator

const digest = (folder, cli = NEW) => run(cli, "review-app", folder).match(/^SHA-256 ([0-9a-f]{64})$/m)[1];
const park = (pages) => Promise.all(Object.values(pages).map((page) => again(() => page.goto(origin + "/auth/metodos"))));
/** One command, how long it takes, how long the company is closed, and whether Citas answers when it says that it has ended. */
async function operator(label, file, ...args) {
  at(label);
  const start = Date.now(), seconds = (from, to = Date.now()) => Math.round((to - from) / 100) / 10;
  let over = false, output = "";
  const closedFor = async (host, path) => {
    let closed = 0, last = start;
    while (!over) { const { status } = await ask(host, path), now = Date.now(); if (status !== 200) closed += now - last; last = now; await wait(500); }
    return Math.round(closed / 1000);
  };
  const watching = Promise.all([closedFor(settings.PORTAL, "/auth/metodos"), closedFor(settings.LOGIN, "/if/flow/company-login/")]);
  const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], cwd: "/" });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { output += chunk; });
  const status = await new Promise((done) => child.on("exit", done)), ended = Date.now();
  over = true;
  const [portal, accounts] = await watching;
  if (process.argv[2] !== "night") {
    mkdirSync(PICTURES, { recursive: true });
    writeFileSync(`${PICTURES}${label.replace(/\W+/g, "-")}.log`, output);
  }
  tell(`${label}: exit ${status}, ${seconds(start, ended)} s, the portal closed for ${portal} s and the accounts for ${accounts} s`);
  if (!["stop", "remove-app"].includes(args[0]) && existsSync(`${STATE}/applications/${APP}`)) {
    const first = await ask(settings.PORTAL, "/api/citas/salud");
    for (let now = first; now.status !== 200; now = await ask(settings.PORTAL, "/api/citas/salud")) { assert.ok(Date.now() - ended < 60_000, "Citas does not answer in a minute"); await wait(200); }
    if (first.status !== 200) tell(`${label}: it said that it had ended ${seconds(ended)} s before Citas answered (${first.status})`);
  }
  return { status, output };
}
async function must(...order) { const { status, output } = await operator(...order); assert.equal(status, 0, output.slice(-1500)); return output; }

/** A copy of this commit whose last migration cannot be applied: the ones before it are. */
function broken() {
  const folder = mkdtempSync(KEPT + "/broken-");
  run("git", "clone", "-q", REPO, folder);
  const migrations = folder + "/src/migrations/", last = Math.max(...readdirSync(migrations).map((name) => parseInt(name, 10)).filter(Number.isInteger));
  writeFileSync(`${migrations}${last + 1}_cannot_finish.sql`, "SELECT 1 / 0;\n");
  run("git", "-C", folder, "add", ".");
  run("git", "-C", folder, "-c", "user.email=build@workshop.test", "-c", "user.name=Workshop", "commit", "-qm", "A migration that cannot finish");
  return folder;
}

async function trial() {
  const kept = JSON.parse(readFileSync(KEPT + "/company.json", "utf8")), { people, clients } = kept, earlier = kept.revision, next = run("git", "-C", REPO, "rev-parse", "HEAD");
  made = kept.made;
  assert.notEqual(earlier, next);
  assert.equal(revision(), earlier, "Go back to the photo of the company first");
  await must("start", INSTALLED, "start");
  const pages = {};
  at("the four sign in");
  await Promise.all(Object.keys(PEOPLE).map(async (who) => { pages[who] = await comeBack(people[who]); }));
  const { owner } = pages;
  let expected = kept.found;
  /** Nobody signs in again here: with the same browsers, each one finds what they had. */
  async function same(label, commit) {
    at("check: " + label);
    assert.equal(revision(), commit);
    assert.deepEqual(await everybody(pages), expected, label);
    assert.deepEqual(await logos(), kept.logos, "The logo");
    await park(pages);
    tell(`${label}: the four find what they had, without signing in again`);
  }
  await same("the earlier release", earlier);
  at("an appointment for the day of the trial");
  await go(owner, "/next/");
  await send(owner, "/api/citas/v1/lista", { id: randomUUID(), client: clients.Nogal, date: day(0), time: "23:55", reason: "La de hoy" }, 201);
  expected = await everybody(pages);
  // The link lasts a day, and the photo may be older.
  at("send again the invitation that nobody has opened");
  await go(owner, "/next/");
  const waiting = (await get(owner, "/api/admin/invitations")).data.invitations.find(({ email }) => email === LATER.email);
  await send(owner, `/api/admin/invitations/${waiting.id}/resend`, undefined, 202);
  const link = await invitation(LATER.email);
  await look("0-earlier", pages);
  await park(pages);

  const failed = await operator("an update that fails on purpose", broken() + "/deploy/server/oiksys", "update");
  assert.notEqual(failed.status, 0);
  await same("after the failed update", earlier);

  await must("update", NEW, "update");
  await same("updated", next);
  const manifest = (folder) => JSON.parse(readFileSync(folder + "/oiksys-modulo.json", "utf8"));
  if (digest(APPOINTMENTS) !== installedDigest()) await must("update Citas", NEW, "update-app", APP, APPOINTMENTS, "--digest", digest(APPOINTMENTS));
  console.log("Citas", manifest(`${STATE}/site/modules/${APP}`).version);
  at("what the new release adds: today's appointment in Inicio and in the client");
  await go(owner, "/next/");
  await owner.locator("main").getByText(/La de hoy/).first().waitFor();
  at("work in the new release");
  await send(owner, "/api/citas/v1/lista", { id: randomUUID(), client: clients.Nogal, date: day(3), time: "12:15", reason: "Apuntada en la nueva" }, 201);
  await send(owner, "/api/admin/client-registry", { name: "Librería Tilo" }, 201);
  const { item } = await send(pages.sol, "/api/problems/v1", { request_id: randomUUID(), kind: "problem", title: "No me deja mover una cita", text: "", page: "Citas", device: null, picture: { png: png({ width: 390, height: 844 }).toString("base64") } }, 201);
  await send(owner, `/api/problems/v1/${item.id}/messages`, { request_id: randomUUID(), revision: 1, text: "Ya se puede.", picture: null, state: "solved" }, 201);
  const told = await problems(pages);
  assert.deepEqual([told.owner.length, told.sol[0].item.unread, told.sol[0].pictures[0][0], told.mar, told.luz], [1, 1, 200, [], 403]);
  const stillTold = async (label) => { assert.deepEqual(await problems(pages), told, label); tell(`${label}: the problem, its answer and its picture are there, for the same people`); };
  expected = await everybody(pages);
  assert.deepEqual([expected.owner.appointments.length, expected.owner.clients.length], [kept.found.owner.appointments.length + 2, kept.found.owner.clients.length + 1]);
  await look("1-updated", pages);
  await park(pages);

  await must("go back", NEW, "rollback");
  await same("back in the earlier release, with what was added in the new one", earlier);
  await must("update again", NEW, "update");
  await same("updated again", next);
  await stillTold("updated again");
  at("open now the invitation sent by the earlier release");
  try {
    people.nube = { ...LATER };
    const photo = async (page, name) => {
      console.log("The invitation", name, new URL(page.url()).pathname);
      for (const [size, viewport] of [["computer", { width: 1440, height: 960 }], ["iphone", devices["iPhone 13"].viewport]]) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${PICTURES}invitation-${name}-${size}.png` });
      }
    };
    const page = await enroll(people.nube, link, photo);
    assert.equal((await get(page, "/auth/session")).data.user.role, LATER.role);
    await go(page, "/next/");
    await photo(page, "3-inside");
    tell("the invitation sent by the earlier release opens in the new one, and the person comes in");
    await page.context().close();
  } catch (error) { fails(`the invitation sent by the earlier release (${error.message.split("\n")[0].replace(/https?:\S+/g, "?")})`); }
  expected = await everybody(pages);
  await park(pages);

  const archive = `${KEPT}/copy-${Date.now()}.tar.gz`;
  const before = inside(), agents = generations();
  await must("copy", NEW, "backup", archive);
  assert.equal(statSync(archive).mode & 0o077, 0);
  await same("after the copy", next);

  await must("take Citas out", NEW, "remove-app", APP, "--keep-data");
  at("without Citas");
  for (const page of [owner, pages.sol]) assert.equal((await get(page, "/api/citas/v1/lista")).status, 404);
  await go(owner, "/next/");
  assert.equal(await owner.getByText(/La de hoy/).count(), 0);
  assert.ok(readdirSync(STATE + "/retired").some((name) => name.startsWith(APP + "-") && existsSync(`${STATE}/retired/${name}/appointments.db`)));
  await park(pages);
  await must("put Citas in again", NEW, "add-app", APPOINTMENTS, "--digest", digest(APPOINTMENTS), "--roles", "admin", "member");
  at("Citas again: empty and without permissions, as the guide says");
  await go(owner, "/next/");
  assert.equal((await get(owner, "/api/citas/v1/lista")).status, 403);
  await grants(owner, clients, true);
  assert.deepEqual((await get(owner, "/api/citas/v1/lista")).data.items, []);
  tell("Citas out and in: it comes back empty and without permissions, and the appointments of before are kept apart on the server");
  await park(pages);

  await must("stop", NEW, "stop");
  renameSync(STATE, `${KEPT}/original-${Date.now()}`);
  await must("restore in an empty place", NEW, "restore", archive);
  at("what is inside the restored copy");
  assert.equal(revision(), next);
  const after = inside(), different = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((name) => before[name] !== after[name]);
  for (const name of different) console.log("DIFFERENT", name, "rows", before[name]?.split(" ")[0], "->", after[name]?.split(" ")[0]);
  const strange = different.filter((name) => !MOVES.has(name));
  if (strange.length) fails(`not as it was in the copy: ${strange.join(", ")}`);
  tell(`inside the restored copy: ${Object.keys(before).length} tables and files as they were, but ${different.length} that the accounts service or the installer write by themselves`);
  const now = generations(), alike = [...agents].filter(([id, one]) => !now.has(id) || now.get(id) === one);
  if (!agents.size || alike.length) fails(`restoring did not end the agents of ${alike.length} of ${agents.size} people`);
  else tell(`restoring ended the agents of the ${agents.size} people`);
  tell(`inside: ${count(after, "bff public.oiksys_users")} people, ${count(after, "authentik public.authentik_stages_authenticator_totp_totpdevice")} phones, ${count(after, "citas visits")} appointments`);
  const status = (await get(owner, "/auth/session")).status;
  tell(`after the restoration the browsers ${status === 200 ? "are still signed in" : "have to sign in again"} (${status})`);
  if (status !== 200) { at("sign in again, with the same password and phone"); await Promise.all(Object.keys(PEOPLE).map(async (who) => { await pages[who].context().close(); pages[who] = await comeBack(people[who]); })); }
  await same("restored in an empty place", next);
  await stillTold("restored in an empty place");
  await look("2-restored", pages);
}
async function lookAgain() {
  const { people } = JSON.parse(readFileSync(KEPT + "/company.json", "utf8")), pages = {};
  await Promise.all(["owner", "sol", "luz"].map(async (who) => { pages[who] = await comeBack(people[who]); }));
  await look("look", pages);
  const all = inside();
  tell(`${revision().slice(0, 8)}: ${Object.keys(all).length} tables and files, ${count(all, "sign-in rules")} sign-in rules`);
}
function installedDigest() {
  // The installer keeps the manifest and the server of an application apart.
  const folder = mkdtempSync(KEPT + "/citas-");
  cpSync(`${STATE}/site/modules/${APP}/oiksys-modulo.json`, folder + "/oiksys-modulo.json");
  cpSync(`${STATE}/applications/${APP}/server`, folder + "/server", { recursive: true });
  return digest(folder);
}

try {
  const order = { company, trial, night, look: lookAgain }[process.argv[2]];
  assert.ok(order, "Say company, trial, night or look");
  await order();
  assert.equal(external.size, 0, "A page asked for something outside");
  if (reloaded) tell(`${reloaded} pages were loaded again because Docker changed the network under the browser of this server`);
  if (slowest.ms) tell(`the slowest answer of the accounts service: ${slowest.ms} ms, ${slowest.path}, in «${slowest.step}»`);
  assert.deepEqual(failures, []);
  console.log("\nALL DONE\n" + said.join("\n"));
} catch (error) {
  // Never the address: it may have the key of an invitation.
  console.error("FAILED at", step, "\n", String(error.stack).replace(/https?:\/\/[^\s)"']+/g, (url) => { try { return new URL(url).pathname; } catch { return "?"; } }).slice(0, 4000));
  mkdirSync(PICTURES, { recursive: true });
  if (process.argv[2] !== "night") for (const [n, page] of opened.entries()) if (!page.isClosed()) { console.error(new URL(page.url()).pathname, await page.title().catch(() => "")); await page.screenshot({ path: `${PICTURES}failed-${n}.png` }).catch(() => {}); }
  console.log(said.join("\n"));
  process.exitCode = 1;
} finally { await browser.close(); }
