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
import { requestCode, signIn } from "./code.mjs";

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

try {
  const phone = await visitor("127.0.0.3", {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  const desktop = await visitor("127.0.0.4");
  phone.email = "owner@example.test";
  desktop.email = "member@example.test";
  const visitors = [phone, desktop];
  const ids = JSON.parse(process.argv[2]);
  const start = performance.now();
  await Promise.all(visitors.map(async ({page, assets}) => {
    await page.goto(origin + "/equipo/browse/NUBE-" + ids.sequence + "/");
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
  await Promise.all(visitors.map(({page}) => page.waitForFunction(() => [...document.querySelectorAll("textarea")].some(
    field => field.value === "Winter offer" && field.getClientRects().length))));
  checkResponses();
  const open = (performance.now() - start) / 1000;
  if (open >= 60) throw Error("The two first visits did not reach the piece in one minute");
  console.log("Two email sign-ins reached the piece in", open.toFixed(1), "s, unique assets", visitors.map(v => v.assets.size));
  await desktop.page.close();
  const {page} = phone;
  const size = Number(process.argv[3]);
  // The stock web app detects the file type from its bytes. Supply an MP4 file
  // type box and a free-space box, then verify every byte without a 256 MiB buffer.
  const header = Buffer.from("000000186674797069736f6d0000020069736f6d6d7034320000000066726565", "hex");
  header.writeUInt32BE(size - 24, 24);
  if (!ids.asset) {
    const path = join(work, "phone.mp4"), fd = openSync(path, "wx");
    try {
      writeSync(fd, header);
      writeSync(fd, Buffer.from([71]), 0, 1, size - 1);
    } finally { closeSync(fd); }
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", {name: /^(Adjuntar|Attach)$/}).first().click(),
    ]);
    const base = `/api/assets/v2/workspaces/equipo/projects/${ids.project}/issues/${ids.issue}/attachments/`;
    const [reply] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "PATCH" && new URL(r.url()).pathname.startsWith(base),
        {timeout: 90000}),
      chooser.setFiles(path),
    ]);
    if (!reply.ok()) throw Error("Upload " + reply.status());
    ids.asset = new URL(reply.url()).pathname.split("/").at(-2);
    console.log("Attachment uploaded using the stock Plane file picker");
  }
  await page.evaluate(async ({project,issue,asset,size,header}) => {
    const base = `/api/assets/v2/workspaces/equipo/projects/${project}/issues/${issue}/attachments/`;
    const response = await fetch(base + asset + "/");
    if (!response.ok) throw Error("Retrieve " + response.status);
    let count = 0;
    for await (const chunk of response.body) {
      if (chunk.some((value, i) => value !== (header[count + i] ?? (count + i === size - 1 ? 71 : 0)))) {
        throw Error("Content changed");
      }
      count += chunk.length;
    }
    if (count !== size) throw Error("Size changed");
  }, {...ids, size, header: [...header]});
  checkResponses();
  console.log("390 x 844,", size / 1024 ** 2, "MiB verified");
} finally {
  rmSync(work, {recursive:true, force:true});
  await browser.close();
  for (const proxy of proxies) proxy.close();
}
