// Run from the example's system container with the repository's locked Playwright and Chromium.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { X509Certificate, createHash } from "node:crypto";
import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import { createServer } from "node:http";
import { connect as tcp } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { json } from "node:stream/consumers";
import { connect } from "node:tls";
import { once } from "node:events";

const host = "plane.example.test", origin = `https://${host}`;
const ca = execFileSync("docker", ["exec", process.argv[4], "cat", "/data/caddy/pki/authorities/local/root.crt"]);
const tls = connect({host: "127.0.0.2", port: 443, servername: host, ca});
await once(tls, "secureConnect");
const leaf = new X509Certificate(tls.getPeerCertificate().raw);
const pin = createHash("sha256").update(leaf.publicKey.export({ type: "spki", format: "der" })).digest("base64");
tls.end();
const browser = await chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${pin}`, "--disable-background-networking"] });
const work = mkdtempSync(join(tmpdir(), "phone-"));
const proxies = [];
const failures = new Set();

// Give each isolated browser profile its own TCP source address. Only the local
// terminator can see inside TLS and set the forwarded address.
async function visitor(localAddress, options = {}) {
  const tunnel = createServer((_, res) => res.writeHead(403).end());
  proxies.push(tunnel);
  tunnel.on("connect", (req, downstream, head) => {
    if (req.url !== host + ":443") return downstream.destroy();
    const upstream = tcp({host: "127.0.0.2", port: 443, localAddress});
    downstream.on("error", () => upstream.destroy()).on("close", () => upstream.destroy());
    upstream.on("error", () => downstream.destroy()).on("close", () => downstream.destroy());
    upstream.on("connect", () => {
      downstream.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      downstream.pipe(upstream).pipe(downstream);
    });
  });
  tunnel.listen(0, "127.0.0.1");
  await once(tunnel, "listening");
  const proxy = {server: `http://127.0.0.1:${tunnel.address().port}`};
  const page = await browser.newPage({...options, proxy});
  const assets = new Set();
  page.on("request", req => {
    const url = new URL(req.url());
    if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) failures.add("external");
  });
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (response.status() === 429) failures.add("429");
    if (path.startsWith("/assets/")) {
      if (!response.ok() && response.status() !== 304) failures.add("asset " + response.status());
      assets.add(path);
    }
  });
  page.on("requestfailed", req => {
    if (new URL(req.url()).pathname.startsWith("/assets/")) failures.add("asset network error");
  });
  return {page, assets};
}

function checkResponses() {
  if (failures.size) throw Error([...failures].join(", "));
}

async function requestCode({page, email}) {
  await page.locator("input#email").fill(email);
  await page.locator("form:has(input#email) button[type=submit]").click();
  await page.locator("form[action$='/auth/magic-sign-in/'] input#unique-code").waitFor();
}

async function signIn({page, email}, codes) {
  await page.locator('input[name=csrfmiddlewaretoken][value]:not([value=""])').waitFor({state: "attached"});
  await page.locator("input#unique-code").fill(codes[email]).catch(() => { throw Error("Code input failed"); });
  const [user] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + "/api/users/me/" && r.ok()),
    page.locator("form:has(input#unique-code) button[type=submit]").click(),
  ]);
  if ((await user.json()).email !== email) throw Error("Unexpected user");
}

try {
  const phone = await visitor("127.0.0.3", {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  const desktop = await visitor("127.0.0.4");
  phone.email = "owner@example.test";
  desktop.email = "member@example.test";
  const visitors = [phone, desktop];
  const start = performance.now();
  await Promise.all(visitors.map(async ({page, assets}) => {
    await page.goto(origin + "/");
    await page.locator("input#email:enabled").waitFor();
    if (!assets.size) throw Error("Expected a cold visit");
  }));
  const elapsed = (performance.now() - start) / 1000;
  if (elapsed >= 60) throw Error("Cold visits took more than a minute");
  checkResponses();
  console.log("Both sign-in forms visible on first visit in", elapsed.toFixed(1), "s");
  await Promise.all(visitors.map(requestCode));
  const codes = await json(process.stdin);
  await Promise.all(visitors.map(v => signIn(v, codes)));
  checkResponses();
  console.log("Two email sign-ins, unique assets per visitor", visitors.map(v => v.assets.size));
  await desktop.page.close();
  const {page} = phone;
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
  checkResponses();
  console.log("390 x 844,", size / 1024 ** 2, "MiB verified");
} finally {
  rmSync(work, {recursive:true, force:true});
  await browser.close();
  for (const proxy of proxies) proxy.close();
}
