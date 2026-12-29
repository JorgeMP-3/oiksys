// Run from the example's system container with the repository's locked Playwright and Chromium.
import { chromium } from "playwright-core";
import { createInterface } from "node:readline";
import { X509Certificate, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:tls";
import { once } from "node:events";

const host = "plane.example.test", origin = `https://${host}`;
const tls = connect({host: "127.0.0.1", port: 443, servername: host, ca: readFileSync("/var/lib/plane/tls/caddy/pki/authorities/local/root.crt")});
await once(tls, "secureConnect");
const leaf = new X509Certificate(tls.getPeerCertificate().raw);
const pin = createHash("sha256").update(leaf.publicKey.export({ type: "spki", format: "der" })).digest("base64");
tls.end();
const browser = await chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${pin}`, "--disable-background-networking"] });
try {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true });
  const external = new Set();
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.add(url.origin);
    return route.abort();
  });
  await page.goto(origin + "/api/instances/");
  const email = "owner@example.test";
  await page.evaluate(async email => {
    const reply = await fetch("/auth/magic-generate/", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({email})});
    if (!reply.ok) throw Error("Magic code " + reply.status);
  }, email);
  const input = createInterface({input: process.stdin});
  const [code] = await once(input, "line");
  input.close();
  await page.evaluate(async ({email,code}) => {
    const csrf = await (await fetch("/auth/get-csrf-token/")).json();
    await fetch("/auth/magic-sign-in/", {method:"POST", body: new URLSearchParams({email,code,csrfmiddlewaretoken:csrf.csrf_token}), redirect:"manual"});
  }, {email,code});
  const ids = JSON.parse(process.argv[2]);
  await page.goto(origin + "/equipo/projects/" + ids.project + "/issues/");
  await page.waitForTimeout(3000);
  await page.evaluate(async ({project,issue,asset}) => {
    const base = `/api/assets/v2/workspaces/equipo/projects/${project}/issues/${issue}/attachments/`;
    const csrf = await (await fetch("/auth/get-csrf-token/")).json();
    const headers = {"Content-Type":"application/json","X-CSRFToken":csrf.csrf_token};
    const size = 128 * 1024 ** 2, type = "video/mp4", name = "sample.mp4";
    if (!asset) {
      const result = await fetch(base, {method:"POST", headers, body: JSON.stringify({name, type, size})});
      if (!result.ok) throw Error("Prepare " + result.status);
      const info = await result.json();
      const form = new FormData();
      for (const [k,v] of Object.entries(info.upload_data.fields)) form.append(k,v);
      // A test payload of the exact limit, with known bytes at both ends.
      const bytes = new Uint8Array(size);
      bytes[0] = 17;
      bytes[size - 1] = 71;
      form.append("file", new File([bytes], name, {type}));
      const sent = await fetch(info.upload_data.url, {method:"POST",body:form});
      if (!sent.ok) throw Error("Upload " + sent.status);
      asset = info.asset_id;
      const done = await fetch(base + asset + "/", {method:"PATCH", headers, body:"{}"});
      if (!done.ok) throw Error("Confirm " + done.status);
    }
    const response = await fetch(base + asset + "/");
    if (!response.ok) throw Error("Retrieve " + response.status);
    const received = new Uint8Array(await response.arrayBuffer());
    if (received.length !== size || received[0] !== 17 || received[size - 1] !== 71 ||
        received.subarray(1, -1).some(v => v !== 0)) throw Error("Content changed");
  }, ids);
  if (external.size) throw Error("External requests " + external.size);
  console.log("390 x 844, 128 MiB verified");
} finally {
  await browser.close();
}
