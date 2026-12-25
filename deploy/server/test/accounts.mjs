// Run only on an isolated lab host. Never trace URLs, form values, screenshots of enrolment or mail.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";

const settings = JSON.parse(await readFile("/var/lib/oiksys/settings.json", "utf8"));
assert.equal(settings.LAB, "1");
const origin = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const mailbox = execFileSync("docker", ["inspect", "-f", "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
  "oiksys-mailbox-1"], { encoding: "utf8" }).trim();
const pictures = "test-results/install";
await mkdir(pictures, { recursive: true });

async function invitation(email) {
  const api = async path => (await fetch("http://" + mailbox + ":8025/api/v1/" + path)).json();
  for (let attempt = 0; attempt < 20; attempt++) {
    const { messages } = await api("messages");
    const latest = messages.find(message => message.To.some(person => person.Address === email));
    if (latest) {
      const { Text } = await api("message/" + latest.ID);
      const url = new URL(Text.match(/https:\/\/\S+/)[0]);
      assert.ok(url.origin === login && url.pathname === "/if/flow/company-start/");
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
async function newPage() {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "es-ES",
    viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  pages.push(page);
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => console.warn("Browser exception", e.name));
  page.on("response", r => {
    const url = new URL(r.url());
    if (url.origin === login && r.status() >= 400) console.warn("Login response", url.pathname, r.status());
  });
  return page;
}

const submit = async page => page.locator('button[type="submit"]:visible').last().click();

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
  await page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible, input[autocomplete="username"]:visible').first().fill(email);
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
  return { page, password, seed };
}

const session = page => page.evaluate(async () => {
  const response = await fetch("/auth/session");
  const user = (await response.json()).user;
  return { status: response.status, owner: user?.is_owner, role: user?.role, guest: user?.is_guest };
});

async function check() {
  const { page: admin } = await enroll(settings.FIRST_ADMIN);
  console.log("Owner", await session(admin));
  step = "load accounts";
  await admin.goto(origin + "/equipo/#altas");
  await admin.locator(".adm-inv-form").waitFor();
  await admin.screenshot({ path: pictures + "/owner.png" });
}

try {
  await check();
} catch (error) {
  console.error("Failed at", step, error.name, error.stack?.match(/accounts.mjs:\d+/g));
  for (const page of pages) {
    console.error(new URL(page.url()).pathname, await page.title());
    console.error(await page.locator("input:visible, button:visible").evaluateAll(nodes =>
      nodes.map(n => [n.localName, n.name, n.type, n.autocomplete]).slice(0, 15)));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
