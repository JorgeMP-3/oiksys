// Run from the example's system container with the repository's locked Playwright and Chromium.
import { chromium } from "playwright-core";
import { createInterface } from "node:readline";
import { X509Certificate, createHash } from "node:crypto";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "node:tls";
import { once } from "node:events";

const host = "plane.example.test", origin = `https://${host}`;
const tls = connect({host: "127.0.0.1", port: 443, servername: host, ca: readFileSync("/var/lib/plane/tls/caddy/pki/authorities/local/root.crt")});
await once(tls, "secureConnect");
const leaf = new X509Certificate(tls.getPeerCertificate().raw);
const pin = createHash("sha256").update(leaf.publicKey.export({ type: "spki", format: "der" })).digest("base64");
tls.end();
const browser = await chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${pin}`, "--disable-background-networking"] });
const work = mkdtempSync(join(tmpdir(), "phone-"));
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
  const size = Number(process.argv[3]);
  if (!ids.asset) {
    // A sparse file keeps the phone drill within the memory of the service container.
    const path = join(work, "sample.mp4"), fd = openSync(path, "wx");
    try {
      writeSync(fd, Buffer.from([17]), 0, 1, 0);
      writeSync(fd, Buffer.from([71]), 0, 1, size - 1);
    } finally { closeSync(fd); }
    await page.evaluate(() => {
      const field = document.createElement("input");
      field.type = "file";
      field.id = "trial-upload";
      document.body.appendChild(field);
    });
    await page.locator("#trial-upload").setInputFiles(path);
  }
  await page.evaluate(async ({project,issue,asset,size}) => {
    const base = `/api/assets/v2/workspaces/equipo/projects/${project}/issues/${issue}/attachments/`;
    const csrf = await (await fetch("/auth/get-csrf-token/")).json();
    const headers = {"Content-Type":"application/json","X-CSRFToken":csrf.csrf_token};
    const type = "video/mp4", name = "sample.mp4";
    if (!asset) {
      const result = await fetch(base, {method:"POST", headers, body: JSON.stringify({name, type, size})});
      if (!result.ok) throw Error("Prepare " + result.status);
      const info = await result.json();
      const form = new FormData();
      for (const [k,v] of Object.entries(info.upload_data.fields)) form.append(k,v);
      const [file] = document.querySelector("#trial-upload").files;
      if (file.size !== size || file.type !== type) throw Error("Input changed");
      form.append("file", file);
      const sent = await fetch(info.upload_data.url, {method:"POST",body:form});
      if (!sent.ok) throw Error("Upload " + sent.status);
      asset = info.asset_id;
      const done = await fetch(base + asset + "/", {method:"PATCH", headers, body:"{}"});
      if (!done.ok) throw Error("Confirm " + done.status);
    }
    const response = await fetch(base + asset + "/");
    if (!response.ok) throw Error("Retrieve " + response.status);
    let count = 0;
    for await (const chunk of response.body) {
      if (chunk.some((value, i) => value !== (count + i === 0 ? 17 : count + i === size - 1 ? 71 : 0))) {
        throw Error("Content changed");
      }
      count += chunk.length;
    }
    if (count !== size) throw Error("Size changed");
  }, {...ids, size});
  if (external.size) throw Error("External requests " + external.size);
  console.log("390 x 844,", size / 1024 ** 2, "MiB verified");
} finally {
  rmSync(work, {recursive:true, force:true});
  await browser.close();
}
