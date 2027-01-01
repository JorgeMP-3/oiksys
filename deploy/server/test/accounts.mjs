// Run only on an isolated lab host. Never trace URLs, form values, screenshots of enrolment or mail.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, X509Certificate } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, devices, webkit } from "playwright-core";
import { firstClient } from "../../../test-support/first-client.mjs";
import { faces } from "./face.mjs";
import { apiOf } from "../../../test-support/work-browser.mjs";
import { rehearse } from "./recovery.mjs";
import { sharedBrowser as walk } from "./shared-browser.mjs";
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

// Only the mail has them.
const keys = new Set(), letters = new Map();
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
      assert.ok(url.origin === login && url.pathname === "/if/flow/company-activate/" && url.searchParams.get("invitation_token"));
      assert.ok(HTML.includes("#0047ff") && HTML.includes(url.href));
      assert.ok(!/<img\b|\bsrc=|url\(/i.test(HTML));
      // What the person needs comes before the button.
      if (HTML.includes(copy.recoverButton)) {
        assert.ok(Text.includes(copy.app) && Text.includes(copy.time) && HTML.indexOf(copy.time) < HTML.indexOf(url.href));
      } else {
        assert.ok(Text.includes(copy.openOn) && HTML.indexOf(copy.openOn) >= 0 && HTML.indexOf(copy.openOn) < HTML.indexOf(url.href));
        assert.ok(Text.includes(copy.until.split("{weekday}")[0]) && HTML.includes(copy.button));
      }
      letters.set(email, Text);
      keys.add(url.searchParams.get("invitation_token"));
      return url.href;
    }
    await wait(500);
  }
  throw Error("No invitation");
}

// RFC 6238, using only the seed supplied to this browser during enrolment.
function code(seed, step) {
  const bits = [...seed.replace(/=+$/, "")].map(letter =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map(s => parseInt(s, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

// A code works once, and the service takes the next one too. Wait for the clock only when both are used.
const used = new Map();
async function nextCode(seed) {
  const step = Math.max(Math.floor((Date.now() + 5000) / 30000), (used.get(seed) ?? 0) + 1);
  used.set(seed, step);
  await wait(Math.max(0, (step - 1) * 30000 - Date.now()));
  return code(seed, step);
}

const sharedBrowser = process.argv.includes("--shared-browser");
// Only Chromium can pretend a face, and no browser asks for one in a page whose certificate it does not trust: here it trusts
// the authority of this lab.
const withFace = process.argv.includes("--face");
const authority = withFace ? await Promise.all(["root", "intermediate"].map(async name => createHash("sha256").update(
  new X509Certificate(await readFile(`/var/lib/oiksys/caddy/caddy/pki/authorities/local/${name}.crt`)).publicKey
    .export({ type: "spki", format: "der" })).digest("base64"))) : [];
const browser = sharedBrowser ? await webkit.launch() : await chromium.launch({ args: [
  "--host-resolver-rules=MAP " + settings.PORTAL + " 127.0.0.1, MAP " + settings.LOGIN + " 127.0.0.1",
  ...(withFace ? ["--ignore-certificate-errors-spki-list=" + authority] : []),
] });
let step = "start";
const pages = [];
const external = new Set();
// The last key that the accounts service showed in each page.
const seeds = new WeakMap();
async function seedOf(page) {
  const seed = await seeds.get(page);
  assert.ok(seed);
  return seed;
}
function watch(page) {
  pages.push(page);
  // A machine short of memory has taken 20 seconds to answer a password. That is slow, not wrong.
  page.setDefaultTimeout(60000);
  page.on("pageerror", e => console.warn("Browser exception", e.name));
  page.on("response", r => {
    const url = new URL(r.url());
    if (r.status() >= 400 && (url.origin === login || url.pathname.startsWith("/equipo/")))
      console.warn("Response", url.pathname, r.status());
    if (url.origin !== login || !url.pathname.includes("/executor/")) return;
    const previous = seeds.get(page);
    seeds.set(page, r.json().catch(() => null).then(value =>
      value?.config_url ? new URL(value.config_url).searchParams.get("secret") : previous));
  });
  return page;
}
const newTab = async page => watch(await page.context().newPage());
async function newPage({ desktop = false } = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: !withFace && !new URL(origin).port, locale: "es-ES",
    ...(withFace && !desktop ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : sharedBrowser ? devices["iPhone 13"] : { viewport: { width: 1440, height: 960 } }) });
  await context.route(/^https?:/, route => {
    const target = new URL(route.request().url()).origin;
    if (target === origin || target === login) return route.continue();
    external.add(target);
    return route.abort();
  });
  return watch(await context.newPage());
}

const submit = async page => page.locator('button[type="submit"]:visible').last().click();
// The first line of an error, without what comes after an address nor the key of a link.
function said(error) {
  let line = String(error?.message).split("\n")[0].replace(/\?\S*/g, "?…");
  for (const key of keys) line = line.replaceAll(key, "…");
  return line.slice(0, 200);
}
const loginField = page => page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible, input[autocomplete="username"]:visible').first();

async function follow(page, email) {
  const link = await invitation(email);
  if (!sharedBrowser) return page.goto(link);
  // Click the actual message in this same tab, without publishing the inbox.
  const message = mailboxOrigin() + "/view/latest.html?query=to:" + email;
  const read = async () => {
    await page.route(message, route => route.continue(), { times: 1 });
    await page.goto(message);
  };
  // The mailbox of the lab is not OikSys. If the browser could not open it, say so and look once more.
  await read().catch(error => {
    console.warn("The mailbox did not open:", said(error));
    return read();
  });
  const button = page.getByRole("link", { name: new RegExp(`^(${copy.button}|${copy.recoverButton})$`) });
  assert.ok(await button.getAttribute("href") === link);
  await button.click();
}

// The enrolment starts with the face. This is the other way.
async function withCodes(page) {
  await page.getByText(copy.window).waitFor();
  await page.locator('a[href*="way=codes"]').click();
  await page.getByText(copy.startCodes).waitFor();
  await page.getByText(copy.window).waitFor();
}

let ownerSignsIn;
const label = node => node.evaluate(el => getComputedStyle(el, "::before").content);
async function checkPasswordPage(page) {
  const form = page.locator("ak-stage-prompt form");
  const fields = form.locator('input[type="password"]:visible');
  await fields.nth(1).waitFor();
  assert.equal(await label(form), JSON.stringify(copy.choosePassword));
  assert.equal(await label(form.locator('button[type="submit"]')), JSON.stringify(copy.continueLogin));
  assert.deepEqual(await form.locator(".pf-c-form__label-text").allTextContents(), [copy.password, copy.repeat]);
  const short = randomBytes(4).toString("hex");
  await fields.first().fill(short);
  await fields.nth(1).fill(short);
  await fields.nth(1).press("Enter");
  const notice = form.getByText(copy.tooShort, { exact: false }).first();
  await notice.waitFor();
  const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
  assert.equal(await notice.evaluate(el => getComputedStyle(el).color), dark ? "rgb(255, 138, 142)" : "rgb(194, 51, 58)");
  await fields.first().waitFor();
}

async function checkCodePage(page) {
  const form = page.locator("ak-stage-authenticator-totp form");
  const phone = page.viewportSize().width <= 560;
  assert.equal(await label(form), JSON.stringify(phone ? copy.pasteTitle : copy.scanTitle));
  assert.equal(await label(form.locator(".qr-container")), JSON.stringify(phone ? copy.pasteKey : copy.scan));
  assert.equal(await label(form.locator(".qr-buttons button:visible")), JSON.stringify(copy.copyKey));
  assert.equal(await label(form.locator('button[type="submit"]')), JSON.stringify(copy.codeSubmit));
  const qr = form.locator("qr-code");
  assert.equal(await qr.isVisible(), !phone);
  if (!phone) assert.equal(await qr.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
  assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth));
}

async function enroll(email) {
  const page = await newPage();
  const password = randomBytes(24).toString("base64url");
  step = "open invitation";
  await follow(page, email);
  await page.getByText(copy.account.replace("{email}", email)).waitFor();
  await withCodes(page);
  await page.getByText(copy.account.replace("{email}", email)).waitFor();
  await submit(page);
  step = "choose password";
  const passwords = page.locator('input[type="password"]:visible');
  if (!sharedBrowser && email === settings.FIRST_ADMIN) {
    step = "reject a short password in Spanish without a reload";
    await checkPasswordPage(page);
    console.log("The short password was explained in Spanish and could be corrected in place");
  }
  await passwords.first().fill(password);
  await passwords.nth(1).fill(password);
  await submit(page);
  step = "enroll factor";
  const otp = page.locator('input[autocomplete="one-time-code"]:visible, input[name="code"]:visible');
  await otp.first().waitFor();
  if (!sharedBrowser && email === settings.FIRST_ADMIN) await checkCodePage(page);
  const seed = await seedOf(page);
  await otp.first().fill(await nextCode(seed));
  await submit(page);
  await inside(page);
  if (email === settings.FIRST_ADMIN) {
    ownerSignsIn = page => signIn(page, email, password, seed);
    // Administering needs a sign-in with the second factor. The enrolment is one.
    assert.equal(await page.evaluate(async () => (await fetch("/api/admin/invitations")).status), 200);
    await signOut(page);
    await signIn(page, email, password, seed);
    assert.equal((await session(page)).owner, true);
    console.log("The owner signed out and back in after ordinary activation");
  }
  if (sharedBrowser && email === settings.FIRST_ADMIN) {
    step = "reauthenticate the signed-in owner through the portal";
    await page.goto(origin + "/auth/oidc/login?reauth=1");
    await signIn(page, email, password, seed);
    console.log("The signed-in owner confirmed the password and factor for the portal");
  }
  return page;
}

async function inside(page) {
  step = "return to portal";
  await page.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  await page.waitForTimeout(750);
  const { port } = new URL(origin);
  if (sharedBrowser && port) {
    const names = (await page.context().cookies(origin)).map(cookie => cookie.name);
    assert.ok(names.includes(`__Host-lab-${port}-nexo`));
    assert.ok(!names.includes("__Host-nexo"));
  }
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
    const appearance = button => button.evaluate(element => {
      const css = getComputedStyle(element);
      return { fill: css.backgroundColor, ink: css.color, corners: css.borderRadius,
        label: getComputedStyle(element, "::before").content, font: css.fontFamily };
    });
    const face = await appearance(page.locator('a[data-ouia-component-id="passwordless"]:visible'));
    const next = await appearance(page.locator('button[type="submit"]:visible').last());
    assert.equal(face.fill, "rgb(0, 71, 255)");
    assert.equal(face.ink, "rgb(255, 255, 255)");
    assert.equal(face.label, JSON.stringify(copy.faceLogin));
    assert.equal(next.fill, "rgba(0, 0, 0, 0)");
    assert.equal(next.ink, face.fill);
    assert.equal(next.label, JSON.stringify(copy.continueLogin));
    for (const button of [face, next]) {
      assert.equal(button.corners, "2px");
      assert.match(button.font, /Archivo/);
    }
  }
  await username.fill(email);
  await passwords.first().fill(password);
  // The identification page already contains an offscreen input named "code"
  // for password managers. Playwright considers it visible while the password
  // request is pending. Wait for the actual verification form.
  const verification = page.locator("#validation-code-input");
  assert.equal(await verification.count(), 0);
  // The face comes first visually, but Enter in a field still submits the password.
  await passwords.first().press("Enter");
  step = "verify factor";
  await verification.waitFor();
  if (!sharedBrowser && email === settings.FIRST_ADMIN) {
    const form = page.locator("ak-stage-authenticator-validate-code form");
    assert.equal(await label(form), JSON.stringify(copy.codeTitle));
    assert.equal(await label(form.locator("#validation-code-help")), JSON.stringify(copy.codeOnce));
    assert.equal(await label(form.locator('button[name="continue"]')), JSON.stringify(copy.codeSubmit));
    assert.equal(await label(form.locator("ak-form-static a")), JSON.stringify(copy.backToPortal));
  }
  await verification.fill(await nextCode(seed));
  await submit(page);
  await inside(page);
}

const session = page => page.evaluate(async () => {
  const response = await fetch("/auth/session");
  const user = (await response.json()).user;
  return { status: response.status, owner: user?.is_owner, role: user?.role, guest: user?.is_guest };
});

// The menu under the person's own name, in the side column of a wide screen and at the top of a phone.
// Both are in sight until the styles of the page arrive.
async function account(page) {
  await page.waitForFunction(() => Array.from(document.querySelectorAll("[data-ok-who] > summary"))
    .filter(node => node.getClientRects().length).length === 1);
  await page.locator("[data-ok-who] > summary:visible").click();
}
/**
 * This browser is on the server. When Docker changes the networks, as at the end of each command of the installer, Chromium
 * drops what it is loading (ERR_NETWORK_CHANGED). People are on another machine: load it again, and say so.
 * Anything else, and the last attempt, fails as always.
 */
async function reload(page, ready) {
  for (let attempt = 1; ; attempt++) {
    const dropped = [];
    const note = request => {
      if (/NETWORK_CHANGED/.test(request.failure()?.errorText)) dropped.push(new URL(request.url()).pathname);
    };
    page.on("requestfailed", note);
    try {
      await page.reload();
      await ready.waitFor();
      if (!dropped.length) return;
    } catch (error) {
      if (attempt === 6 || !(dropped.length || /ERR_NETWORK_CHANGED|interrupted by another/.test(error.message))) throw error;
    } finally {
      page.off("requestfailed", note);
    }
    assert.ok(attempt < 6, "The network of the server never settled");
    console.log("Loaded again, the network of the server changed:", step, dropped.join(" "));
    await wait(1000);
  }
}
const row = (page, name) => page.locator("li.adm-row").filter({ hasText: name });

const cli = (...args) => execFileSync("deploy/server/oiksys", args, { stdio: "pipe", encoding: "utf8" });
const database = (sql, name = "bff") => execFileSync("docker", ["exec", "oiksys-postgres-1", "psql", "-U", "postgres",
  "-d", name, "-v", "ON_ERROR_STOP=1", "-tAc", sql], { stdio: "pipe", encoding: "utf8", maxBuffer: 2 ** 28 }).trim();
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
  // Hold only the first challenge. Even before it arrives the device's
  // palette is in place and the service shows a spinner without English.
  await page.emulateMedia({ colorScheme: "dark" });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(url => url.origin === login && url.pathname === "/api/v3/flows/executor/company-login/", async route => {
    await pending;
    await route.continue();
  }, { times: 1 });
  try {
    await page.goto(origin + "/auth/oidc/login", { waitUntil: "domcontentloaded" });
    await page.locator("ak-flow-card[loading] .pf-c-spinner").waitFor();
    assert.equal(await page.getByText("Loading", { exact: true }).isVisible(), false);
    const grounds = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
    assert.ok(grounds.includes("rgb(11, 11, 15)") && grounds.includes("rgb(20, 21, 25)"));
  } finally { release(); }
  const known = await submitForm(settings.FIRST_ADMIN);
  const refusal = page.locator("ak-stage-identification #error-message-0");
  assert.equal(await refusal.evaluate(el => getComputedStyle(el, "::before").content), JSON.stringify(copy.checkLogin));
  const unknown = await submitForm("unused@workshop.test");
  assert.ok(known.response_errors && isDeepStrictEqual(known, unknown));
  assert.equal(counters(`SELECT score FROM ${table} WHERE identifier=' company-login'`), "2");
  // Put the lab's own counter at the limit. No repeated password guessing.
  counters(`UPDATE ${table} SET score=10, expires=now()+interval '60 seconds' WHERE identifier=' company-login'`);
  const denied = await submitForm(settings.FIRST_ADMIN);
  assert.ok(JSON.stringify(denied).includes(copy.pause));
  await page.getByText(copy.pause).waitFor();
  await page.locator('ak-stage-access-denied a.pf-c-button[href^="/flows/-/cancel/"]').waitFor();
  const status = cli("status");
  assert.ok(status.includes("Direcciones que han superado el límite: 1"));
  assert.match(status, /Accesos fallidos registrados en 24 h: [1-9]/);
  assert.ok(status.includes("Veces que se ha superado el límite en 24 h: 1"));
  assert.ok(!status.includes(settings.FIRST_ADMIN));
  // Keep the high count on another network. The owner can still sign in from here.
  counters(`UPDATE ${table} SET ip='192.0.2.1' WHERE identifier=' company-login'`);
  // Only a private installation has a ceiling for all the devices.
  assert.ok(!/límite común/i.test(status));
  await page.context().close();
  console.log("The password errors matched, the open form was limited and status reported the attempts");
}

async function protectOwner(owner, admin) {
  step = "check owner protection from another administrator";
  assert.deepEqual(await session(admin), { status: 200, owner: false, role: "admin", guest: false });
  assert.deepEqual((await apiOf(admin)("/api/bff/v1/my-clients")).body.clients, []);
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
  await emergency.locator("[data-ok-who]:visible").first().waitFor();
  assert.equal((await session(emergency)).owner, true);
  assert.equal(await emergency.evaluate(async () => (await fetch("/auth/callback")).status), 404);
  console.log("The emergency link signed the owner in through Caddy");
  return id;
}

async function interruptEnrollment(admin, target) {
  step = "disable and reactivate a person during enrolment";
  const page = await newPage();
  await page.goto(await invitation(target.email));
  await withCodes(page);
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

async function signOutToDoor(admin) {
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
}

async function signOut(admin) {
  await signOutToDoor(admin);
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

async function inviteFrom(admin, name, email, role) {
  step = "invite " + name;
  await admin.locator(".adp-put").getByRole("button", { name: "Invitar" }).click();
  const form = admin.getByRole("dialog").locator("form");
  await form.getByLabel("Nombre", { exact: true }).fill(name);
  await form.getByLabel("Correo", { exact: true }).fill(email);
  await form.locator("select").selectOption(role);
  const created = admin.waitForResponse(r => r.url() === origin + "/api/admin/invitations" && r.request().method() === "POST");
  await form.getByRole("button", { name: "Enviar invitación" }).click();
  assert.equal((await created).status(), 202);
  // The page opens the person who was just invited, and on a phone that covers the list.
  await admin.goto(origin + "/equipo/");
  await row(admin, name).getByText("Invitación enviada").waitFor();
  const saved = await admin.evaluate(async email => {
    const { invitations } = await (await fetch("/api/admin/invitations")).json();
    return invitations.find(row => row.email === email);
  }, email);
  await invitation(email);
  const sender = settings.OWNER_NAME;
  assert.ok(letters.get(email).includes(sender && sender !== copy.owner ? copy.invited.replace("{who}", sender) : copy.ready));
  assert.ok(letters.get(email).includes(copy.hello.replace("{name}", name.split(" ")[0])));
  assert.equal(saved.role, role);
  assert.equal(saved.state, "sent");
  assert.ok(saved.expires_at > Date.now() && saved.expires_at <= Date.now() + 86400000);
  return saved;
}

// Whoever has a phone enters with the face, the fingerprint or the PIN. The first owner too.
async function checkFaces() {
  const walk = faces({ origin, login, copy, owner: settings.FIRST_ADMIN, inviteFrom, invitation, follow, withCodes, enroll, arrived: inside,
    newPage, newTab, signIn, signOutToDoor, submit, session, nextCode, seedOf, database, cli, order, row, pictures, checkPasswordPage, checkCodePage,
    step: label => { step = label; } });
  await walk();
}

async function check() {
  if (withFace) return checkFaces();
  const tools = process.argv.includes("--tools");
  const updating = process.argv.includes("--update-app") || tools;
  if (!sharedBrowser && !updating) {
    await checkPasswordPolicy();
    await restartDelivery(settings.FIRST_ADMIN);
  }
  const admin = await enroll(settings.FIRST_ADMIN);
  assert.deepEqual(await session(admin), { status: 200, owner: true, role: "admin", guest: false });
  if (!sharedBrowser && !updating) {
    await firstClient(admin, { origin, name: "Nogal", step: label => { step = label; } });
    console.log("The owner added the first client, saw it on both pages and confirmed a text without changing permissions");
    await admin.locator('a[href="/equipo/"]:visible').first().click();
  }
  step = "load accounts";
  await admin.goto(origin + "/equipo/");
  await row(admin, settings.OWNER_NAME || "Administración").waitFor();
  const invite = (...person) => inviteFrom(admin, ...person);
  if (sharedBrowser) return walk({ admin, origin, login, copy, owner: settings.FIRST_ADMIN, invite, invitation, follow,
    newPage, newTab, signIn, ownerSignsIn, signOut, session, nextCode, seedOf, database, cli, step: label => { step = label; } });
  const sol = await invite("Sol Taller", "sol@workshop.test", "member");
  if (tools) {
    const { toolsWalk } = await import("./tools.mjs");
    return toolsWalk({ admin, employee: await enroll(sol.email), origin, step: label => { step = label; } });
  }
  if (updating) {
    const { updateApplication } = await import("./applications.mjs");
    return updateApplication({ admin, employee: await enroll(sol.email), origin, cli, database, step: label => { step = label; } });
  }
  await invite("Luz Visita", "luz@workshop.test", "client");
  // Her row only says that she was invited. That she is from outside is said when she is opened.
  await row(admin, "Luz Visita").getByRole("link").click();
  await admin.getByText("Es de fuera del equipo.").first().waitFor();
  await admin.goto(origin + "/equipo/");
  await row(admin, "Luz Visita").waitFor();
  await admin.evaluate(() => document.fonts.ready);
  await admin.screenshot({ path: pictures + "/owner.png" });
  console.log("Owner invited a team member and a guest directly");
  await restartDelivery("sol@workshop.test", "luz@workshop.test");
  const employee = await enroll("sol@workshop.test");
  assert.deepEqual(await session(employee), { status: 200, owner: false, role: "member", guest: false });
  assert.deepEqual((await apiOf(employee)("/api/bff/v1/my-clients")).body.clients, []);
  await employee.screenshot({ path: pictures + "/employee.png" });
  const guest = await enroll("luz@workshop.test");
  assert.deepEqual(await session(guest), { status: 200, owner: false, role: "client", guest: true });
  await guest.screenshot({ path: pictures + "/guest.png" });
  step = "check the source archive";
  await source(guest);
  await account(employee);
  // Before their first client, Inicio leads to the profile too, to put a photo.
  await employee.locator('[data-ok-who] a[href="/next/perfil/"]:visible').click();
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
  if (process.argv.includes("--problems")) {
    const { problems } = await import("./problems.mjs");
    return problems({ admin, employee, guest, origin, newPage, invite, enroll, database, pictures, step: label => { step = label; } });
  }
  await invite("Mar Taller", "mar@workshop.test", "admin");
  const second = await enroll("mar@workshop.test");
  const id = await protectOwner(admin, second);
  await admin.goto(origin + "/equipo/");
  await interruptEnrollment(admin, await invite("Nube Taller", "nube@workshop.test", "member"));
  step = "revoke employee";
  await admin.reload();
  await row(admin, "Sol Taller").locator("a").click();
  await admin.getByRole("button", { name: "Se va de la empresa" }).click();
  const removed = admin.waitForResponse(r => r.url() === origin + "/api/admin/identities" && r.request().method() === "POST");
  await admin.getByRole("button", { name: "Quitarle el acceso" }).click();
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
    step = "withdraw an initial grant before backup";
    const api = apiOf(admin), panel = "/api/admin/permisos", { version } = (await api(panel)).body;
    const changes = [{ kind: "persona", user_id: id, app: "context", action: "confirmar", clients: null }];
    assert.equal((await api(panel, "PUT", { version, changes })).status, 200);
    const grants = () => database(`SELECT app || '.' || action FROM permisos_persona WHERE user_id='${id}' ORDER BY app,action`);
    const retained = "clientes.leer\ncontext.editar\ncontext.leer";
    assert.equal(grants(), retained);
    step = "run maintenance with the original owner unlinked";
    database(`DELETE FROM oiksys_identities WHERE user_id='${id}'`);
    await second.goto(origin + "/equipo/");
    await rehearse(async label => {
      step = label;
      await reload(second, row(second, "Luz Visita"));
      assert.equal((await session(second)).role, "admin");
      assert.equal(database(`SELECT count(*) FROM oiksys_identities WHERE user_id='${id}'`), "0");
      assert.equal(grants(), retained, label);
      assert.equal((await session(guest)).guest, true);
      assert.equal((await session(employee)).status, 401);
      await reload(guest, guest.locator('a[href^="/source/"]'));
      await source(guest);
      await row(second, "Sol Taller").getByText("No puede entrar", { exact: true }).waitFor();
      // The guest page shows the exact revision in its source link.
      const evidence = ["updated", "rolled-back", "failed-update"].includes(label) ? guest : second;
      await evidence.screenshot({ path: pictures + "/" + label + ".png" });
    });
  }
  await recover(admin, guest, id);
}

try {
  await check();
  step = "look for the links in the records";
  const records = database("SELECT string_agg(context::text, ' ') FROM authentik_events_event", "authentik")
    + ["login", "invitations", "proxy", "portal"].map(name => {
      const { stdout, stderr } = spawnSync("docker", ["logs", `oiksys-${name}-1`], { encoding: "utf8", maxBuffer: 2 ** 28 });
      return stdout + stderr;
    }).join(" ");
  assert.ok(records.includes("company-activate") && keys.size > 0);
  for (const key of keys) assert.ok(!records.includes(key), "A record keeps the link of an invitation");
  console.log("No event or log keeps the link of an invitation");
  assert.equal(external.size, 0, "A page requested an external resource");
} catch (error) {
  console.error("Failed at", step, error.name, error.cause?.code ?? "", error.stack?.match(/(?:accounts|applications|face|problems|shared-browser|tools).mjs:\d+/g)?.join(", "), "|", process.argv.includes("--tools") ? "" : said(error));
  for (const page of pages) {
    if (page.isClosed()) continue;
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
