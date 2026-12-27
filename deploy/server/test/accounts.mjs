// Run only on an isolated lab host. Never trace URLs, form values, screenshots of enrolment or mail.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, devices, webkit } from "playwright-core";
import { firstClient } from "../../../test-support/first-client.mjs";
import { rehearse } from "./recovery.mjs";
import copy from "../iam/es.json" with { type: "json" };

const settings = JSON.parse(await readFile("/var/lib/oiksys/settings.json", "utf8"));
assert.equal(settings.LAB, "1");
const origin = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const pictures = "test-results/install";
await mkdir(pictures, { recursive: true });

function mailboxOrigin() {
  // A restore or release switch recreates the private network.
  const mailbox = execFileSync("docker", ["inspect", "-f", "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    "oiksys-mailbox-1"], { encoding: "utf8" }).trim();
  return "http://" + mailbox + ":8025";
}

async function invitation(email) {
  const inbox = mailboxOrigin();
  // Synchronous operator commands can stop and restart Mailpit at the same
  // address before Node has processed the close of a pooled connection.
  const api = async path => (await fetch(inbox + "/api/v1/" + path,
    { headers: { connection: "close" } })).json();
  for (let attempt = 0; attempt < 20; attempt++) {
    const { messages } = await api("messages");
    const latest = messages.find(message => message.To.some(person => person.Address === email));
    if (latest) {
      const { Text, HTML } = await api("message/" + latest.ID);
      const url = new URL(Text.match(/https:\/\/\S+/)[0]);
      assert.ok(url.origin === login && url.pathname === "/if/flow/company-start/");
      assert.ok(HTML.includes("#0047ff") && HTML.includes(url.href));
      assert.ok(!/<img\b|\bsrc=|url\(/i.test(HTML));
      return url.href;
    }
    await wait(500);
  }
  throw Error("No invitation");
}

// RFC 6238, using only the seed supplied to this browser during enrolment.
function code(seed) {
  const bits = [...seed.replace(/=+$/, "")].map(letter =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map(s => parseInt(s, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

const sharedBrowser = process.argv.includes("--shared-browser");
const browser = sharedBrowser ? await webkit.launch() : await chromium.launch({ args: [
  "--host-resolver-rules=MAP " + settings.PORTAL + " 127.0.0.1, MAP " + settings.LOGIN + " 127.0.0.1",
] });
let step = "start";
const pages = [];
const external = new Set();
async function newPage() {
  const context = await browser.newContext({ ignoreHTTPSErrors: !new URL(origin).port, locale: "es-ES",
    ...(sharedBrowser ? devices["iPhone 13"] : { viewport: { width: 1440, height: 960 } }) });
  await context.route(/^https?:/, route => {
    const target = new URL(route.request().url()).origin;
    if (target === origin || target === login) return route.continue();
    external.add(target);
    return route.abort();
  });
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(20000);
  page.on("pageerror", e => console.warn("Browser exception", e.name));
  page.on("response", r => {
    const url = new URL(r.url());
    if (r.status() >= 400 && (url.origin === login || url.pathname.startsWith("/equipo/")))
      console.warn("Response", url.pathname, r.status());
  });
  return page;
}

const submit = async page => page.locator('button[type="submit"]:visible').last().click();
const loginField = page => page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible, input[autocomplete="username"]:visible').first();

async function enroll(email, page) {
  page ??= await newPage();
  const password = randomBytes(24).toString("base64url");
  let seed;
  page.on("response", async r => {
    const url = new URL(r.url());
    if (url.origin === login && url.pathname.includes("/executor/")) {
      const value = await r.json().catch(() => null);
      if (value?.config_url) seed = new URL(value.config_url).searchParams.get("secret");
    }
  });
  step = "open invitation";
  const link = await invitation(email);
  if (sharedBrowser) {
    // Click the actual message in this same tab, without publishing the inbox.
    const message = mailboxOrigin() + "/view/latest.html?query=to:" + email;
    await page.route(message, route => route.continue(), { times: 1 });
    await page.goto(message);
    const button = page.getByRole("link", { name: copy.button });
    assert.ok(await button.getAttribute("href") === link);
    await button.click();
  } else {
    await page.goto(link);
  }
  await submit(page);
  step = "choose password";
  const passwords = page.locator('input[type="password"]:visible');
  if (!sharedBrowser && email === settings.FIRST_ADMIN) {
    step = "reject a short password in Spanish without a reload";
    await passwords.first().fill(password.slice(0, 8));
    await passwords.nth(1).fill(password.slice(0, 8));
    await submit(page);
    await page.getByText(copy.tooShort, { exact: false }).first().waitFor();
    await passwords.first().waitFor();
    console.log("The short password was explained in Spanish and could be corrected in place");
  }
  await passwords.first().fill(password);
  await passwords.nth(1).fill(password);
  await submit(page);
  step = "enroll factor";
  const otp = page.locator('input[autocomplete="one-time-code"]:visible, input[name="code"]:visible');
  await otp.first().waitFor();
  assert.ok(seed);
  await otp.first().fill(code(seed));
  await submit(page);
  await signIn(page, email, password, seed);
  if (sharedBrowser && email === settings.FIRST_ADMIN) {
    await signOut(page);
    await signIn(page, email, password, seed);
    assert.equal((await session(page)).owner, true);
    console.log("The owner signed out and back in after ordinary activation");
    step = "reauthenticate the signed-in owner through the portal";
    await page.goto(origin + "/auth/oidc/login?reauth=1");
    await signIn(page, email, password, seed);
    console.log("The signed-in owner confirmed the password and factor for the portal");
  }
  return page;
}

async function signIn(page, email, password, seed) {
  step = "sign in";
  const username = loginField(page);
  const passwords = page.locator('input[type="password"]:visible');
  await username.waitFor();
  const { port } = new URL(origin);
  if (sharedBrowser && port) {
    const names = (await page.context().cookies(origin)).map(cookie => cookie.name);
    assert.ok(names.includes(`__Host-lab-${port}-nexo-flow`));
    assert.ok(!names.includes("__Host-nexo-flow"));
  }
  if (!sharedBrowser && email === settings.FIRST_ADMIN) {
    // The enrolment has finished. Capture only the empty login form.
    assert.ok(!(await username.inputValue()) && !(await passwords.first().inputValue()));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: pictures + "/login.png" });
    const style = await page.locator('button[type="submit"]:visible').last().evaluate(button => {
      const css = getComputedStyle(button);
      return [css.backgroundColor, css.borderRadius, css.fontFamily];
    });
    assert.equal(style[0], "rgb(0, 71, 255)");
    assert.equal(style[1], "0px");
    assert.match(style[2], /Archivo/);
  }
  await username.fill(email);
  await passwords.first().fill(password);
  // The identification page already contains an offscreen input named "code"
  // for password managers. Playwright considers it visible while the password
  // request is pending. Wait for the actual verification form.
  const verification = page.locator("#validation-code-input");
  assert.equal(await verification.count(), 0);
  await submit(page);
  step = "verify factor";
  await verification.waitFor();
  await wait(31000 - Date.now() % 30000);
  await verification.fill(code(seed));
  await submit(page);
  step = "return to portal";
  await page.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  await page.waitForTimeout(750);
  if (sharedBrowser && port) {
    const names = (await page.context().cookies(origin)).map(cookie => cookie.name);
    assert.ok(names.includes(`__Host-lab-${port}-nexo`));
    assert.ok(!names.includes("__Host-nexo"));
  }
}

const session = page => page.evaluate(async () => {
  const response = await fetch("/auth/session");
  const user = (await response.json()).user;
  return { status: response.status, owner: user?.is_owner, role: user?.role, guest: user?.is_guest };
});

// The menu under the person's own name, in the side column of a wide screen and at the top of a phone.
const account = page => page.locator("[data-ok-who] > summary:visible").click();

const cli = (...args) => execFileSync("deploy/server/oiksys", args, { stdio: "pipe", encoding: "utf8" });
const database = (sql, name = "bff") => execFileSync("docker", ["exec", "oiksys-postgres-1", "psql", "-U", "postgres",
  "-d", name, "-v", "ON_ERROR_STOP=1", "-tAc", sql], { stdio: "pipe", encoding: "utf8" }).trim();
const order = (page, body) => page.evaluate(async body => {
  const { csrf_token } = await (await fetch("/auth/session")).json();
  return (await fetch("/api/admin/identities", { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", "x-csrf-token": csrf_token } })).status;
}, body);

async function checkPasswordPolicy() {
  step = "check identical password errors and per-source limit";
  const counters = sql => execFileSync("docker", ["exec", "oiksys-postgres-1", "psql", "-U", "postgres",
    "-d", "authentik", "-v", "ON_ERROR_STOP=1", "-qtAc", sql], { stdio: "pipe", encoding: "utf8" }).trim();
  const table = "authentik_policies_reputation_reputation";
  const page = await newPage();
  const mistake = randomBytes(24).toString("base64url");
  async function submitForm(address) {
    await loginField(page).fill(address);
    await page.locator('input[type="password"]:visible').first().fill(mistake);
    const response = page.waitForResponse(r => r.request().method() === "POST"
      && new URL(r.url()).pathname === "/api/v3/flows/executor/company-login/");
    await submit(page);
    return (await response).json();
  }
  await page.goto(origin + "/auth/oidc/login");
  const known = await submitForm(settings.FIRST_ADMIN);
  const unknown = await submitForm("unused@workshop.test");
  assert.ok(known.response_errors && isDeepStrictEqual(known, unknown));
  assert.equal(counters(`SELECT score FROM ${table} WHERE identifier=''`), "2");
  // Put the lab's own counter at the limit. No repeated password guessing.
  counters(`UPDATE ${table} SET score=10, expires=now()+interval '60 seconds' WHERE identifier=''`);
  const denied = await submitForm(settings.FIRST_ADMIN);
  assert.ok(JSON.stringify(denied).includes(copy.pause));
  const status = cli("status");
  assert.ok(status.includes("Direcciones que han superado el límite: 1"));
  assert.match(status, /Accesos fallidos registrados en 24 h: [1-9]/);
  assert.ok(status.includes("Veces que se ha superado el límite en 24 h: 1"));
  assert.ok(!status.includes(settings.FIRST_ADMIN));
  // Keep the high count on another network. The owner can still sign in from here.
  counters(`UPDATE ${table} SET ip='192.0.2.1' WHERE identifier=''`);
  await page.context().close();
  console.log("The password errors matched, the open form was limited and status reported the attempts");
}

async function protectOwner(owner, admin) {
  step = "check owner protection from another administrator";
  assert.deepEqual(await session(admin), { status: 200, owner: false, role: "admin", guest: false });
  const id = await owner.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id);
  assert.match(id, /^[0-9a-f-]{36}$/);
  const { issuer, subject } = await admin.evaluate(async id =>
    (await (await fetch("/api/admin/identities")).json()).identities.find(person => person.id === id), id);
  assert.equal(await order(admin, { orden: "desactivar", user_id: id }), 403);
  assert.equal(await order(admin, { orden: "retirar", issuer, subject }), 403);
  await owner.goto(origin + "/auth/oidc/login");
  await owner.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  assert.equal((await session(owner)).owner, true);
  console.log("Both owner changes were refused and the owner signed in again");

  step = "open a single-use emergency link through the HTTPS proxy";
  const link = execFileSync("docker", ["exec", "oiksys-portal-1", "node", "src/auth-oidc/emergency.mjs", id],
    { stdio: "pipe", encoding: "utf8" }).trim();
  const emergency = await newPage();
  const exchange = emergency.waitForResponse(r => r.url() === origin + "/auth/callback" && r.request().method() === "POST");
  await emergency.goto(link);
  assert.equal((await exchange).status(), 200);
  // The fragment is cleared on the public entry page before it reloads at
  // the same address. Wait for the signed-in page, not just its URL.
  await emergency.locator("[data-ok-who]:visible").waitFor();
  assert.equal((await session(emergency)).owner, true);
  assert.equal(await emergency.evaluate(async () => (await fetch("/auth/callback")).status), 404);
  console.log("The emergency link signed the owner in through Caddy");
  return id;
}

async function interruptEnrollment(admin, target) {
  step = "disable and reactivate a person during enrolment";
  const page = await newPage();
  await page.goto(await invitation(target.email));
  await submit(page);
  const fields = page.locator('input[type="password"]:visible');
  await fields.first().waitFor();
  assert.equal(await order(admin, { orden: "desactivar", user_id: target.user_id }), 200);
  assert.equal(await order(admin, { orden: "activar", user_id: target.user_id }), 200);
  const password = randomBytes(24).toString("base64url");
  await fields.first().fill(password);
  await fields.nth(1).fill(password);
  await submit(page);
  await page.getByText(copy.expired, { exact: false }).first().waitFor();
  console.log("Reactivation did not reopen an unfinished enrolment");
}

async function source(page) {
  const release = "/var/lib/oiksys/release/";
  const hash = (await readFile(release + "revision", "utf8")).trim();
  const link = page.locator('a[href^="/source/"]');
  await link.waitFor();
  const href = await link.getAttribute("href");
  assert.equal(href, "/source/oiksys-" + hash + ".tar.gz");
  const actual = await page.evaluate(async path => {
    const response = await fetch(path);
    if (!response.ok) return response.status;
    const bytes = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
    return new Uint8Array(bytes).toHex();
  }, href);
  assert.equal(actual, createHash("sha256").update(await readFile(release + "source.tar.gz")).digest("hex"));
}

async function signOut(admin) {
  step = "sign out of both the portal and Authentik";
  // Make a slow profile session deterministic. The button must only become usable once wired.
  await admin.route(origin + "/auth/session", async route => {
    await wait(500);
    await route.continue();
  }, { times: 1 });
  await account(admin);
  const signedOut = admin.waitForResponse(r => r.url() === origin + "/auth/logout" && r.request().method() === "POST");
  await admin.locator("[data-ok-logout]:visible").click();
  assert.equal((await signedOut).status(), 200);
  await admin.locator("[data-ok-login]").waitFor();
  assert.equal((await session(admin)).status, 401);
  await admin.locator("[data-ok-login]").click();
  await loginField(admin).waitFor();
  assert.equal(new URL(admin.url()).origin, login);
  assert.ok(!(await admin.locator('input[type="password"]:visible').first().inputValue()));
  if (!sharedBrowser) await admin.screenshot({ path: pictures + "/signed-out.png" });
  console.log("Sign-in required credentials again in the same browser");
}

async function restartDelivery(...addresses) {
  step = "check unopened links after restarting delivery";
  const links = await Promise.all(addresses.map(invitation));
  execFileSync("docker", ["restart", "oiksys-invitations-1"], { stdio: "pipe" });
  cli("start");
  for (const [index, address] of addresses.entries())
    assert.ok(links[index] === await invitation(address), "A restart sent a replacement invitation");
}

async function recover(admin, guest, id) {
  step = "operator recovery";
  const reset = email => cli("recover", email);
  assert.throws(() => reset("sol@workshop.test"));
  if (process.argv.includes("--recovery")) {
    // Fail after IAM accepted delivery, exactly as if the portal transaction was cut.
    database(`CREATE FUNCTION interrupt_delivery() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'drill'; END; $$ LANGUAGE plpgsql;
      CREATE TRIGGER interrupt_delivery BEFORE INSERT ON oiksys_identity_audit
      FOR EACH ROW WHEN (NEW.action='recovery_sent') EXECUTE FUNCTION interrupt_delivery()`);
    try { assert.throws(() => reset(settings.FIRST_ADMIN)); }
    finally { database("DROP TRIGGER interrupt_delivery ON oiksys_identity_audit; DROP FUNCTION interrupt_delivery()"); }
    const status = () => {
      const result = spawnSync("deploy/server/oiksys", ["status"], { encoding: "utf8" });
      assert.equal(result.status, 0);
      return (result.stdout + result.stderr).includes(copy.pendingRecovery.replace("{id}", id));
    };
    assert.ok(status());
    const sent = await invitation(settings.FIRST_ADMIN);
    step = "restart during pending recovery";
    cli("stop");
    cli("start");
    assert.ok(status());
    reset(settings.FIRST_ADMIN);
    assert.ok(!status());
    step = "read the replacement invitation after restart";
    assert.ok(sent !== await invitation(settings.FIRST_ADMIN));
  } else reset(settings.FIRST_ADMIN);
  step = "check sessions after operator recovery";
  assert.equal((await session(admin)).status, 401);
  assert.equal((await session(guest)).status, 200);
  await admin.goto(origin + "/auth/oidc/login");
  await loginField(admin).waitFor();
  let again = await enroll(settings.FIRST_ADMIN);
  assert.equal((await session(again)).owner, true);
  if (process.argv.includes("--recovery")) {
    console.log("Interrupted recovery sent a fresh invitation after restart and restored the original owner link");
    step = "restore the disabled owner after restart";
    database(`UPDATE oiksys_users SET status='disabled' WHERE id='${id}'`);
    cli("stop");
    cli("start");
    reset(settings.FIRST_ADMIN);
    assert.equal((await session(again)).status, 401);
    again = await enroll(settings.FIRST_ADMIN);
    assert.equal((await session(again)).owner, true);
    console.log("The disabled owner returned after restart");
  }
  reset("luz@workshop.test");
  await restartDelivery("luz@workshop.test");
  assert.equal((await session(guest)).status, 401);
  const returning = await enroll("luz@workshop.test");
  assert.deepEqual(await session(returning), { status: 200, owner: false, role: "client", guest: true });
  await source(returning);
  assert.equal((await session(again)).owner, true);
  const audited = execFileSync("docker", ["exec", "oiksys-postgres-1", "psql", "-U", "postgres", "-d", "bff", "-tAc",
    "SELECT count(*) FROM oiksys_identity_audit WHERE actor='host' AND action='recovery_sent'"], { encoding: "utf8" });
  assert.ok(Number(audited) >= 2);
  console.log("Recovery replaced both factors, closed both sessions and retained the owner and guest roles");
  await signOut(again);
}

// Compare fingerprints in memory. Never print a password hash or a device key.
function factors() {
  return JSON.parse(database(`SELECT json_object_agg(u.email, json_build_object(
      'password', sha256(u.password::bytea),
      'devices', (SELECT json_agg(sha256(d.key::bytea) ORDER BY d.id)
        FROM authentik_stages_authenticator_totp_totpdevice d WHERE d.user_id=u.id AND d.confirmed)))
    FROM authentik_core_user u WHERE u.email <> ''`, "authentik"));
}

async function checkSharedBrowser(admin, employee) {
  const owner = settings.FIRST_ADMIN;
  const original = factors();
  assert.equal(original[owner].devices.length, 1);
  assert.ok(original[employee].devices === null);
  const used = await invitation(owner);
  const portal = () => database("SELECT sha256(id::bytea) FROM sessions ORDER BY id");
  const sso = () => database(`SELECT u.email FROM authentik_core_authenticatedsession s
    JOIN authentik_core_user u ON u.id=s.user_id ORDER BY u.email`, "authentik");
  const previous = portal();
  assert.ok(previous && !previous.includes("\n"));
  assert.equal(sso(), owner);
  for (const [label, url, message, follow] of [
    ["previewing a new invitation", await invitation(employee), copy.start, false],
    ["a used invitation", used, copy.expired, true],
    ["direct sign-in", login + "/if/flow/company-login/", copy.alreadySignedIn, false],
  ]) {
    step = label + " with an active session";
    await admin.goto(url);
    if (follow) await submit(admin);
    await admin.getByText(message).first().waitFor();
    assert.equal(await admin.locator('input[type="password"]:visible').count(), 0);
    assert.ok(isDeepStrictEqual(factors(), original));
    await admin.goto(origin);
    assert.equal((await session(admin)).owner, true);
    assert.equal(sso(), owner);
    assert.ok(portal() === previous);
    console.log("Spanish guidance, owner still signed in and credentials unchanged for", label);
  }
  step = "activate the same invitation in the same window";
  await enroll(employee, admin);
  assert.deepEqual(await session(admin), { status: 200, owner: false, role: "member", guest: false });
  assert.equal(sso(), employee);
  const current = portal();
  assert.ok(current && !current.includes("\n") && current !== previous);
  console.log("Only the invitee is signed in, both previous sessions ended");
  const after = factors();
  assert.ok(isDeepStrictEqual(after[owner], original[owner]));
  assert.ok(after[employee].password !== original[employee].password);
  assert.equal(after[employee].devices.length, 1);
  assert.ok(after[employee].devices[0] !== after[owner].devices[0]);
  console.log("Only the invitee received a new password and a distinct confirmed device in Authentik");
  await signOut(admin);
  step = "used invitation after sign-out";
  await admin.goto(used);
  await submit(admin);
  await admin.getByText(copy.expired).first().waitFor();
  assert.ok(isDeepStrictEqual(factors(), after));
  console.log("A used invitation explained how to proceed after sign-out");
}

async function check() {
  if (!sharedBrowser) {
    await checkPasswordPolicy();
    await restartDelivery(settings.FIRST_ADMIN);
  }
  const admin = await enroll(settings.FIRST_ADMIN);
  assert.deepEqual(await session(admin), { status: 200, owner: true, role: "admin", guest: false });
  if (!sharedBrowser) {
    await firstClient(admin, { origin, name: "Nogal", step: label => { step = label; } });
    console.log("The owner added the first client, read why it was not in sight, gave the permission and saw it");
    await admin.locator('a[href="/equipo/"]:visible').first().click();
  }
  step = "load accounts";
  await admin.goto(origin + "/equipo/#altas");
  await admin.locator("[data-panel][data-local]").waitFor();
  await admin.locator(".adm-inv-form").waitFor();
  async function invite(name, email, role) {
    step = "invite " + name;
    const form = admin.locator(".adm-inv-form");
    await form.locator('[name="nombre"]').fill(name);
    await form.locator('[name="correo"]').fill(email);
    await form.locator("select").selectOption(role);
    const created = admin.waitForResponse(r => r.url() === origin + "/api/admin/invitations" && r.request().method() === "POST");
    await form.locator("button").click();
    assert.equal((await created).status(), 202);
    await admin.locator(".adm-inv-list li").filter({ hasText: email }).waitFor();
    const saved = await admin.evaluate(async email => {
      const { invitations } = await (await fetch("/api/admin/invitations")).json();
      return invitations.find(row => row.email === email);
    }, email);
    assert.equal(saved.role, role);
    assert.equal(saved.state, "sent");
    assert.ok(saved.expires_at > Date.now() && saved.expires_at <= Date.now() + 86400000);
    return saved;
  }
  const sol = await invite("Sol Taller", "sol@workshop.test", "member");
  if (sharedBrowser) return checkSharedBrowser(admin, sol.email);
  await invite("Luz Visita", "luz@workshop.test", "client");
  step = "check guest classification before enrolment";
  const membership = admin.getByLabel("Clasificación de Luz Visita", { exact: true });
  assert.equal(await membership.inputValue(), "client");
  await admin.evaluate(() => document.fonts.ready);
  await admin.screenshot({ path: pictures + "/owner.png" });
  console.log("Owner invited a team member and a guest directly");
  await restartDelivery("sol@workshop.test", "luz@workshop.test");
  const employee = await enroll("sol@workshop.test");
  assert.deepEqual(await session(employee), { status: 200, owner: false, role: "member", guest: false });
  await employee.screenshot({ path: pictures + "/employee.png" });
  const guest = await enroll("luz@workshop.test");
  assert.deepEqual(await session(guest), { status: 200, owner: false, role: "client", guest: true });
  await guest.screenshot({ path: pictures + "/guest.png" });
  step = "check the source archive";
  await source(guest);
  await account(employee);
  await employee.locator('a[href="/next/perfil/"]:visible').click();
  await source(employee);
  await employee.locator('a[href^="/source/"]').scrollIntoViewIfNeeded();
  await employee.screenshot({ path: pictures + "/source.png" });
  for (const person of [employee, guest]) {
    for (const path of ["/equipo/", "/api/admin/invitations", "/api/admin/roles"])
      assert.equal(await person.evaluate(async path => (await fetch(path)).status, path), 403);
  }
  console.log("Employee and guest could sign in and could not administer");
  if (process.argv.includes("--applications")) {
    const { applications } = await import("./applications.mjs");
    return applications({ admin, employee, guest, origin, newPage, cli, database, session, step: label => { step = label; } });
  }
  await invite("Mar Taller", "mar@workshop.test", "admin");
  const second = await enroll("mar@workshop.test");
  const id = await protectOwner(admin, second);
  await admin.goto(origin + "/equipo/#altas");
  await interruptEnrollment(admin, await invite("Nube Taller", "nube@workshop.test", "member"));
  step = "revoke employee";
  await admin.reload();
  const remove = admin.getByRole("row").filter({ hasText: "Sol Taller" }).getByRole("button", { name: "Dar de baja" });
  await remove.click();
  const removed = admin.waitForResponse(r => r.url() === origin + "/api/admin/identities" && r.request().method() === "POST");
  await admin.getByRole("dialog").getByRole("button", { name: "Dar de baja" }).click();
  assert.equal((await removed).status(), 200);
  // Do not touch the old browser while disabled. A rejected request alone could clear its cookie.
  assert.equal(await order(admin, { orden: "activar", user_id: sol.user_id }), 200);
  assert.equal((await session(employee)).status, 401);
  step = "check that sign-in requires credentials again";
  await employee.goto(origin + "/auth/oidc/login");
  await loginField(employee).waitFor();
  assert.equal(await order(admin, { orden: "desactivar", user_id: sol.user_id }), 200);
  await employee.goto(origin + "/");
  await employee.screenshot({ path: pictures + "/removed.png" });
  assert.equal((await session(guest)).status, 200);
  console.log("Removal ended the employee session and preserved the guest session");
  if (process.argv.includes("--recovery")) {
    step = "run maintenance with the original owner unlinked";
    database(`DELETE FROM oiksys_identities WHERE user_id='${id}'`);
    await second.goto(origin + "/equipo/#altas");
    await rehearse(async label => {
      step = label;
      await second.reload();
      await second.locator(".adm-inv-form").waitFor();
      assert.equal((await session(second)).role, "admin");
      assert.equal(database(`SELECT count(*) FROM oiksys_identities WHERE user_id='${id}'`), "0");
      assert.equal((await session(guest)).guest, true);
      assert.equal((await session(employee)).status, 401);
      await guest.reload();
      await source(guest);
      await second.getByRole("row").filter({ hasText: "Sol Taller" }).getByText("De baja", { exact: true }).waitFor();
      await second.locator(".adm-inv-list li").filter({ hasText: "Sol Taller" }).getByText("Alta completada").waitFor();
      // The guest page shows the exact revision in its source link.
      const evidence = ["updated", "rolled-back", "failed-update"].includes(label) ? guest : second;
      await evidence.screenshot({ path: pictures + "/" + label + ".png" });
    });
  }
  await recover(admin, guest, id);
}

try {
  await check();
  assert.equal(external.size, 0, "A page requested an external resource");
} catch (error) {
  console.error("Failed at", step, error.name, error.cause?.code ?? "", error.stack?.match(/(?:accounts|applications).mjs:\d+/g)?.join(", "));
  for (const page of pages) {
    if (page.isClosed()) continue;
    console.error(new URL(page.url()).pathname, await page.title());
    if (new URL(page.url()).pathname === "/equipo/")
      console.error((await page.locator("[data-accounts]").allTextContents()).map(s => s.slice(0, 360)));
    console.error(await page.locator("input:visible, button:visible").evaluateAll(nodes =>
      nodes.map(n => [n.localName, n.name, n.type, n.autocomplete]).slice(0, 15)));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
