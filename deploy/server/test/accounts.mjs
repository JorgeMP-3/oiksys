// Run only on an isolated lab host. Never trace URLs, form values, screenshots of enrolment or mail.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";
import { rehearse } from "./recovery.mjs";
import copy from "../iam/es.json" with { type: "json" };

const settings = JSON.parse(await readFile("/var/lib/oiksys/settings.json", "utf8"));
assert.equal(settings.LAB, "1");
const origin = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const pictures = "test-results/install";
await mkdir(pictures, { recursive: true });

async function invitation(email) {
  // A restore or release switch recreates the private network.
  const mailbox = execFileSync("docker", ["inspect", "-f", "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    "oiksys-mailbox-1"], { encoding: "utf8" }).trim();
  const api = async path => (await fetch("http://" + mailbox + ":8025/api/v1/" + path)).json();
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

const browser = await chromium.launch({ args: [
  "--host-resolver-rules=MAP " + settings.PORTAL + " 127.0.0.1, MAP " + settings.LOGIN + " 127.0.0.1",
] });
let step = "start";
const pages = [];
const external = new Set();
async function newPage() {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "es-ES",
    viewport: { width: 1440, height: 960 } });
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

async function enroll(email) {
  const page = await newPage();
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
  await page.goto(await invitation(email));
  await submit(page);
  step = "choose password";
  const passwords = page.locator('input[type="password"]:visible');
  if (email === settings.FIRST_ADMIN) {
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
  step = "sign in";
  const username = loginField(page);
  await username.waitFor();
  if (email === settings.FIRST_ADMIN) {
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
  await submit(page);
  step = "verify factor";
  await otp.first().waitFor();
  await wait(31000 - Date.now() % 30000);
  await otp.first().fill(code(seed));
  await submit(page);
  step = "return to portal";
  await page.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  await page.waitForTimeout(750);
  return page;
}

const session = page => page.evaluate(async () => {
  const response = await fetch("/auth/session");
  const user = (await response.json()).user;
  return { status: response.status, owner: user?.is_owner, role: user?.role, guest: user?.is_guest };
});

// The menu under the person's own name, in the side column of a wide screen and at the top of a phone.
const account = page => page.locator("[data-ok-who] > summary:visible").click();
const row = (page, name) => page.locator("li.adm-row").filter({ hasText: name });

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
  await admin.screenshot({ path: pictures + "/signed-out.png" });
  console.log("Sign-in required credentials again in the same browser");
}

async function recover(admin, guest) {
  step = "operator recovery";
  const reset = email => execFileSync("deploy/server/oiksys", ["recover", email], { stdio: "pipe" });
  assert.throws(() => reset("sol@workshop.test"));
  reset(settings.FIRST_ADMIN);
  assert.equal((await session(admin)).status, 401);
  assert.equal((await session(guest)).status, 200);
  await admin.goto(origin + "/auth/oidc/login");
  await loginField(admin).waitFor();
  const again = await enroll(settings.FIRST_ADMIN);
  assert.equal((await session(again)).owner, true);
  reset("luz@workshop.test");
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

async function check() {
  const admin = await enroll(settings.FIRST_ADMIN);
  assert.deepEqual(await session(admin), { status: 200, owner: true, role: "admin", guest: false });
  step = "load accounts";
  await admin.locator('a[href="/equipo/"]:visible').first().click();
  await row(admin, settings.OWNER_NAME || "Administración").waitFor();
  async function invite(name, email, role) {
    step = "invite " + name;
    await admin.locator('[data-ok-action="invite"]').click();
    const form = admin.getByRole("dialog").locator("form");
    await form.getByLabel("Nombre", { exact: true }).fill(name);
    await form.getByLabel("Correo", { exact: true }).fill(email);
    await form.locator("select").selectOption(role);
    const created = admin.waitForResponse(r => r.url() === origin + "/api/admin/invitations" && r.request().method() === "POST");
    await form.getByRole("button", { name: "Enviar invitación" }).click();
    assert.equal((await created).status(), 202);
    await row(admin, name).getByText("Invitación enviada").waitFor();
    const saved = await admin.evaluate(async email => {
      const { invitations } = await (await fetch("/api/admin/invitations")).json();
      return invitations.find(row => row.email === email);
    }, email);
    assert.equal(saved.role, role);
    assert.equal(saved.state, "sent");
    assert.ok(saved.expires_at > Date.now() && saved.expires_at <= Date.now() + 86400000);
  }
  await invite("Sol Taller", "sol@workshop.test", "member");
  await invite("Luz Visita", "luz@workshop.test", "client");
  await row(admin, "Luz Visita").getByText("De fuera del equipo", { exact: true }).waitFor();
  await admin.evaluate(() => document.fonts.ready);
  await admin.screenshot({ path: pictures + "/owner.png" });
  console.log("Owner invited a team member and a guest directly");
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
  step = "revoke employee";
  await admin.reload();
  await row(admin, "Sol Taller").locator("a").click();
  await admin.getByRole("button", { name: "Más acciones" }).last().click();
  await admin.getByRole("menuitem", { name: "Quitar el acceso" }).click();
  const removed = admin.waitForResponse(r => r.url() === origin + "/api/admin/identities" && r.request().method() === "POST");
  await admin.getByRole("dialog").getByRole("button", { name: "Quitar el acceso" }).click();
  assert.equal((await removed).status(), 200);
  assert.equal((await session(employee)).status, 401);
  step = "try the removed account with the same SSO session";
  await employee.goto(origin + "/auth/oidc/login");
  await employee.waitForURL(url => url.origin === origin && url.searchParams.get("aviso") === "sin-vinculo");
  await employee.locator("[data-ok-login]").waitFor();
  assert.equal((await session(employee)).status, 401);
  await employee.screenshot({ path: pictures + "/removed.png" });
  assert.equal((await session(guest)).status, 200);
  console.log("Removal ended the employee session and preserved the guest session");
  if (process.argv.includes("--recovery")) {
    await rehearse(async label => {
      step = label;
      await admin.reload();
      await row(admin, "Luz Visita").waitFor();
      assert.equal((await session(admin)).owner, true);
      assert.equal((await session(guest)).guest, true);
      assert.equal((await session(employee)).status, 401);
      await guest.reload();
      await source(guest);
      await row(admin, "Sol Taller").getByText("Sin acceso", { exact: true }).waitFor();
      // The guest page shows the exact revision in its source link.
      const evidence = ["updated", "rolled-back", "failed-update"].includes(label) ? guest : admin;
      await evidence.screenshot({ path: pictures + "/" + label + ".png" });
    });
  }
  await recover(admin, guest);
}

try {
  await check();
  assert.equal(external.size, 0, "A page requested an external resource");
} catch (error) {
  console.error("Failed at", step, error.name, error.stack?.match(/accounts.mjs:\d+/g));
  for (const page of pages) {
    console.error(new URL(page.url()).pathname, await page.title());
    if (new URL(page.url()).pathname === "/equipo/")
      console.error((await page.locator("li.adm-row").allTextContents()).map(s => s.replace(/\s+/g, " ").slice(0, 360)));
    console.error(await page.locator("input:visible, button:visible").evaluateAll(nodes =>
      nodes.map(n => [n.localName, n.name, n.type, n.autocomplete]).slice(0, 15)));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
