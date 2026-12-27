// The core does not hard-code any company. Every public address the BFF uses comes from the
// installation's site.json. (a) The example installation's settings give exactly its addresses; (b) another
// installation's settings reach every place, and the example's addresses stop being accepted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { INSTALLATION, installationAddresses, installationScript, installationText, installationTimeZone } from "../src/installation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));

// What each place in the core does with the installation, read from the modules themselves.
const PROBE = `
import { generateKeyPairSync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { INSTALLATION } from "./src/installation.mjs";
import { ISSUER as LOGIN_ISSUER, CALLBACK as OIDC_CALLBACK, OidcClient } from "./src/auth-oidc/client.mjs";
import { IDENTITY_ISSUER, createIdentitySigner, verifyIdentity } from "./src/identity/jwt.mjs";
import { PLANE_ISSUER } from "./src/plane-oidc-link.mjs";
import { ISSUER as MCP_ISSUER, PUBLIC_ORIGIN, CALLBACK as MCP_CALLBACK } from "./src/oauth-client.mjs";
import { portalHost } from "./src/server.mjs";
import { cspCollector } from "./src/csp-reports.mjs";
import { loadConfig } from "./src/config.mjs";
import { VISTA_HOST, VISTA_CSP } from "./src/webs.mjs";
import { versionValue } from "./src/webs-store.mjs";
import { CSP } from "./src/serve.mjs";
import { connectMailFramePage, connectPlaneFramePage } from "./src/render-frame-connect.mjs";
import { mobileGuidePage } from "./src/render-frame-sheets.mjs";
import { profilePage } from "./src/render-frame.mjs";
import { installationScript } from "./src/installation.mjs";

const dir = process.argv[2];
const env = { OIKSYS_TOKEN_KEY_FILE: join(dir, "key"), OIKSYS_OAUTH_CLIENT_SECRET_FILE: join(dir, "secret"),
  OIKSYS_OWNER_IDS_FILE: join(dir, "owners"), OIKSYS_PG_PASSWORD_FILE: join(dir, "pg") };
await Promise.all([[env.OIKSYS_TOKEN_KEY_FILE, Buffer.alloc(32, 7)], [env.OIKSYS_OAUTH_CLIENT_SECRET_FILE, "synthetic-" + "s".repeat(40)],
  [env.OIKSYS_OWNER_IDS_FILE, JSON.stringify(["00000000-0000-4000-8000-000000000001"])], [env.OIKSYS_PG_PASSWORD_FILE, "synthetic"]]
  .map(([path, value]) => writeFile(path, value, { mode: 0o600 })));
const config = await loadConfig(env);

const client = new OidcClient({ secret: "x".repeat(40) });
const login = new URL(client.authorizationUrl({ state: "s".repeat(43), nonce: "n".repeat(43), verifier: "v".repeat(43) }));
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const signer = createIdentitySigner({ privateKey, kid: "k1" });
const user = { id: "00000000-0000-4000-8000-000000000002", member_type: "team", email: "a@example.invalid", email_verified: true, language: "es" };
const startedAt = Date.now();
const { token, claims } = signer.issue({ user, authorization_version: "a".repeat(64), audience: "equipo", startedAt });
let verified = false;
try { verified = Boolean(verifyIdentity(token, { publicKey, kid: "k1", audiences: ["equipo"], now: startedAt })); } catch { verified = false; }
// The CSP report collector keeps reports only from the installation's own pages and its login.
const csp = cspCollector(() => 0), csps = {};
for (const page of ["https://oiksys.example/", "https://id.oiksys.example/x", "https://acme.example/", "https://login.example/x"]) {
  const body = Buffer.from(JSON.stringify({ "csp-report": { "effective-directive": "script-src", "blocked-uri": "inline", "document-uri": page } }));
  const req = Readable.from([body]);
  req.headers = { "content-type": "application/csp-report", "content-length": String(body.length) };
  try { await csp.receive(req, null); csps[page] = csp.read().recientes[0].documento; } catch { csps[page] = null; }
}
const SITE = JSON.parse(await readFile("deploy/example/site.json", "utf8"));
const hostsIn = text => [...new Set(text.match(/[a-z0-9.-]+[.](?:app|example)(?![a-z0-9-])/g) ?? [])].sort();
const hrefs = html => [...html.matchAll(/href="(https:[^"]+)"/g)].map(m => m[1]);
console.log(JSON.stringify({
  installation: INSTALLATION, loginIssuer: LOGIN_ISSUER, oidcCallback: OIDC_CALLBACK,
  clientIssuer: client.issuer, clientRedirect: client.redirectUri,
  authorize: login.origin + login.pathname, authorizeRedirect: login.searchParams.get("redirect_uri"),
  identityIssuer: IDENTITY_ISSUER, tokenIssuer: claims.iss, verified, planeIssuer: PLANE_ISSUER,
  mcpIssuer: MCP_ISSUER, publicOrigin: PUBLIC_ORIGIN, mcpCallback: MCP_CALLBACK, workspace: config.workspace,
  hosts: Object.fromEntries(["oiksys.example", "acme.example", "acme.example.evil", "evil.acme.example", "localhost:4321"].map(h => [h, portalHost(h)])),
  vistaHost: VISTA_HOST, vistaFramedBy: VISTA_CSP.match(/frame-ancestors ([^;]+)$/)?.[1], shellFrames: CSP.match(/frame-src ([^;]+);/)?.[1],
  preview: versionValue({ id: "v", web_id: "w", label: "v1", source: "{}", slug: "demo" }).preview_url,
  // Hosts named in the guides: the connector of Plane, the one of the mail and the installation itself.
  texts: [connectPlaneFramePage, connectMailFramePage, mobileGuidePage].map(page => hostsIn(page({ site: SITE, lockup: "" }))),
  webs: [...new Set((installationScript(await readFile("public/_frame/v1/webs-model.js", "utf8")) + await readFile("public/_frame/v1/es-webs.js", "utf8")).match(/https:[/][/][a-z0-9.-]+/g))].map(u => u.slice(8)),
  profile: hrefs(profilePage({ site: SITE, lockup: "" })), csps,
}));
`;

// What deploy/example/site.json gives.
const TODAY = {
  origin: "https://oiksys.example", host: "oiksys.example", oidcCallback: "https://oiksys.example/auth/oidc/callback",
  identityIssuer: "https://oiksys.example", login: "https://id.oiksys.example",
  loginIssuer: "https://id.oiksys.example/application/o/oiksys-app/",
  planeLoginIssuer: "https://id.oiksys.example/application/o/oiksys-plane/",
  secondFactor: "https://id.oiksys.example/if/flow/oiksys-segundo-factor/",
  plane: "https://plane.oiksys.example", workspace: "ejemplo", mcp: "https://mcp.oiksys.example",
  vista: "https://vista.oiksys.example", vistaHost: "vista.oiksys.example", correo: "https://correo.oiksys.example",
  vault: "https://vault.oiksys.example",
};

// The hosts that three guides name (the connector of Plane, the one of the mail and the application of the phone). The
// address of Plane is not in the page of the build: the server writes it for each person (tests/person-menu.test.mjs).
const TEXTS = [["mcp.oiksys.example"], ["correo.oiksys.example"], ["oiksys.example"]];

async function probe(t, change) {
  const dir = await tempDir(t, "installation-");
  for (const path of ["src", "devkit/modules", "content", "deploy/example", "public/_frame/v1"]) await cp(join(root, path), join(dir, path), { recursive: true });
  await cp(join(root, "public/profile-model.js"), join(dir, "public/profile-model.js"));
  // src/server.mjs imports the box relay.
  await cp(join(root, "public/herramientas/rele.js"), join(dir, "public/herramientas/rele.js"));
  await cp(join(root, "package.json"), join(dir, "package.json"));
  await symlink(join(root, "node_modules"), join(dir, "node_modules"));
  await writeFile(join(dir, "deploy/example/site.json"), JSON.stringify(change(structuredClone(site))));
  await writeFile(join(dir, "probe.mjs"), PROBE);
  const files = join(dir, "files");
  await mkdir(files);
  const { stdout } = await promisify(execFile)(process.execPath, ["probe.mjs", files], { cwd: dir });
  return JSON.parse(stdout);
}

test("the example installation's settings give exactly its addresses", async t => {
  assert.deepEqual({ ...INSTALLATION }, TODAY);
  // The old top-level planeUrl and the frame's installation.plane are the same Plane.
  assert.equal(site.planeUrl, INSTALLATION.plane);
  const out = await probe(t, value => value);
  assert.deepEqual(out.installation, TODAY);
  assert.equal(out.loginIssuer, TODAY.loginIssuer);
  assert.equal(out.oidcCallback, TODAY.oidcCallback);
  assert.equal(out.clientIssuer, TODAY.loginIssuer);
  assert.equal(out.clientRedirect, TODAY.oidcCallback);
  assert.equal(out.authorize, "https://id.oiksys.example/application/o/authorize/");
  assert.equal(out.authorizeRedirect, TODAY.oidcCallback);
  assert.equal(out.identityIssuer, "https://oiksys.example");
  assert.equal(out.tokenIssuer, "https://oiksys.example");
  assert.equal(out.verified, true);
  assert.equal(out.planeIssuer, TODAY.planeLoginIssuer);
  assert.equal(out.mcpIssuer, "https://mcp.oiksys.example");
  assert.equal(out.publicOrigin, "https://oiksys.example");
  assert.equal(out.mcpCallback, "https://oiksys.example/auth/callback");
  assert.equal(out.workspace, "ejemplo");
  assert.deepEqual(out.hosts, { "oiksys.example": true, "acme.example": false, "acme.example.evil": false, "evil.acme.example": false, "localhost:4321": true });
  // The only absolute link of Mi perfil: the second factor.
  assert.deepEqual(out.profile, ["https://id.oiksys.example/if/flow/oiksys-segundo-factor/"]);
  assert.equal(out.vistaHost, "vista.oiksys.example");
  assert.equal(out.vistaFramedBy, "https://oiksys.example");
  assert.equal(out.shellFrames, "https://vista.oiksys.example");
  assert.equal(out.preview, "https://vista.oiksys.example/demo/v1/");
  assert.deepEqual(out.texts, TEXTS);
  // The build writes the example's values over the script's own: its source is already the example's.
  const source = await readFile(join(root, "public/_frame/v1/webs-model.js"), "utf8");
  assert.equal(installationScript(source), source);
  assert.deepEqual(out.webs, ["vista.oiksys.example", "github.com"]);
  assert.deepEqual(out.csps, { "https://oiksys.example/": "shell", "https://id.oiksys.example/x": "iam", "https://acme.example/": null, "https://login.example/x": null });
});

test("another installation's settings reach every address, and the example's stop being accepted", async t => {
  const out = await probe(t, value => {
    Object.assign(value.installation, { origin: "https://acme.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" });
    return Object.assign(value, { workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp", correoUrl: "https://mail.example" });
  });
  assert.equal(out.loginIssuer, "https://login.example/application/o/oiksys-app/");
  assert.equal(out.oidcCallback, "https://acme.example/auth/oidc/callback");
  assert.equal(out.clientIssuer, out.loginIssuer);
  assert.equal(out.clientRedirect, out.oidcCallback);
  assert.equal(out.authorize, "https://login.example/application/o/authorize/");
  assert.equal(out.authorizeRedirect, "https://acme.example/auth/oidc/callback");
  assert.equal(out.identityIssuer, "https://acme.example");
  assert.equal(out.tokenIssuer, "https://acme.example");
  assert.equal(out.verified, true);
  assert.equal(out.planeIssuer, "https://login.example/application/o/oiksys-plane/");
  assert.equal(out.mcpIssuer, "https://agents.example");
  assert.equal(out.publicOrigin, "https://acme.example");
  assert.equal(out.mcpCallback, "https://acme.example/auth/callback");
  assert.equal(out.workspace, "acme");
  // Exact host only: the example's host, a suffix and a subdomain are all refused.
  assert.deepEqual(out.hosts, { "oiksys.example": false, "acme.example": true, "acme.example.evil": false, "evil.acme.example": false, "localhost:4321": true });
  assert.deepEqual(out.profile, ["https://login.example/if/flow/oiksys-segundo-factor/"]);
  assert.equal(out.vistaHost, "previews.example");
  assert.equal(out.vistaFramedBy, "https://acme.example");
  assert.equal(out.shellFrames, "https://previews.example");
  assert.equal(out.preview, "https://previews.example/demo/v1/");
  assert.deepEqual(out.texts, TEXTS.map(hosts => hosts.map(host => ALTERNATIVE[host])));
  assert.deepEqual(out.webs, ["previews.example", "github.com"]);
  assert.deepEqual(out.csps, { "https://oiksys.example/": null, "https://id.oiksys.example/x": null, "https://acme.example/": "shell", "https://login.example/x": "iam" });
});

test("an installation address that is not an exact https origin stops the start, with no fallback", () => {
  const base = { installation: { origin: "https://acme.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" },
    workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp", correoUrl: "https://mail.example", vaultUrl: "https://keys.example" };
  assert.equal(installationAddresses(base).oidcCallback, "https://acme.example/auth/oidc/callback");
  const broken = [
    ["origin", undefined], ["origin", ""], ["origin", "http://acme.example"], ["origin", "https://acme.example/"],
    ["origin", "https://acme.example/app"], ["origin", "https://OIKSYS.example"], ["origin", "https://acme.example:443"],
    ["origin", "https://*.example"], ["origin", "https://[::1]"], ["origin", "https://a_b.example"], ["origin", "https://u@acme.example"], ["login", "https://login.example/application/o/oiksys-app/"],
    ["plane", "http://work.example"], ["plane", ""], ["vista", undefined], ["vista", "https://previews.example/"], ["vista", "http://previews.example"],
  ];
  for (const [name, value] of broken) {
    const settings = structuredClone(base);
    settings.installation[name] = value;
    assert.throws(() => installationAddresses(settings), new RegExp("Invalid installation " + name), `${name}=${value}`);
  }
  assert.throws(() => installationAddresses({ ...base, workspaceSlug: "a/b" }), /workspaceSlug/);
  for (const mcpUrl of [undefined, "", "http://agents.example/mcp", "blob:https://agents.example/a", "https://user:password@agents.example/mcp",
    "https://user@agents.example/mcp", "https://agents.example/mcp?x=1", "https://agents.example/mcp#x", "https://AGENTS.example/mcp",
    "https://agents.example:443/mcp", "https://*.example/mcp", "https://agents.example/a/../mcp"])
    assert.throws(() => installationAddresses({ ...base, mcpUrl }), /Invalid installation mcpUrl/, String(mcpUrl));
  assert.equal(installationAddresses(base).mcp, "https://agents.example");
  for (const mailUrl of [undefined, "https://mail.example/", "http://mail.example", "https://*.example"])
    assert.throws(() => installationAddresses({ ...base, correoUrl: mailUrl }), /Invalid installation correoUrl/, String(mailUrl));
  assert.throws(() => installationAddresses({}), /origin/);
});

test("a script address is only ever one of the installation's, and every public script declares its own", async () => {
  assert.throws(() => installationScript('const X = "https://a.example"/*installation.secret*/;'), /Unknown installation address/);
  // No browser script of public/ writes a company address except as a declared installation literal.
  const { readdir } = await import("node:fs/promises");
  for (const name of (await readdir(join(root, "public"))).filter(n => n.endsWith(".js"))) {
    const code = (await readFile(join(root, "public", name), "utf8")).replace(/"[^"\\]*"\/\*installation\.\w+\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(code, /https:\/\/[a-z0-9.-]*oiksys\.example/, name);
  }
});

// Slice 3: the prose of content/ names the installation's hosts through {installation.<key>[.host]}, which the build
// fills from the same settings. Where each address is written, and what it reads.
const PROSE = {
  "content/apps.json": ["Abre plane.oiksys.example y entra", '"host": "mcp.oiksys.example"',
    "Cada persona lo prepara en correo.oiksys.example:", "Abre correo.oiksys.example y escribe", "escribe vault.oiksys.example."],
  "content/guides.json": ["Entra en correo.oiksys.example con"],
  "content/webs.json": ["se sirven desde vista.oiksys.example."],
  "content/nexo-map.json": ['"url": "https://oiksys.example/"'],
};
const ALTERNATIVE = { "oiksys.example": "acme.example", "plane.oiksys.example": "work.example", "mcp.oiksys.example": "agents.example",
  "correo.oiksys.example": "mail.example", "vault.oiksys.example": "keys.example", "vista.oiksys.example": "previews.example" };
const otherSite = value => {
  Object.assign(value.installation, { origin: "https://acme.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" });
  return Object.assign(value, { planeUrl: "https://work.example", workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp",
    correoUrl: "https://mail.example", vaultUrl: "https://keys.example" });
};

test("content prose: the example's settings write its hosts, and the words name no host of their own", async () => {
  assert.equal(INSTALLATION.vault, site.vaultUrl);
  for (const [path, places] of Object.entries(PROSE)) {
    const source = await readFile(join(root, path), "utf8"), text = installationText(source);
    for (const place of places) assert.ok(text.includes(place), `${path}: ${place}`);
    JSON.parse(text);
  }
  // Only the settings themselves carry an address.
  for (const name of (await readdir(join(root, "content"))).filter(n => n.endsWith(".json")))
    assert.doesNotMatch(await readFile(join(root, "content", name), "utf8"), /[a-z0-9.-]*oiksys\.example/, name);
  assert.throws(() => installationText("{installation.secret.host}"), /Unknown installation address in content: secret/);
  assert.equal(installationText("{installation.vault.host} {installation.origin}/x {installation}"), "vault.oiksys.example https://oiksys.example/x {installation}");
  for (const key of ["vaultUrl"]) for (const value of [undefined, "https://vault.oiksys.example/", "http://vault.oiksys.example"])
    assert.throws(() => installationAddresses({ ...site, [key]: value }), /Invalid installation vaultUrl/, String(value));
});

test("content prose: another installation's build names its own hosts at every place, and none of the example's", async t => {
  const alternative = installationAddresses(otherSite(structuredClone(site)));
  for (const [path, places] of Object.entries(PROSE)) {
    const text = installationText(await readFile(join(root, path), "utf8"), alternative);
    for (const place of places) {
      const moved = place.replace(/[a-z.]*oiksys\.example/, host => ALTERNATIVE[host]);
      assert.ok(text.includes(moved), `${path}: ${moved}`);
    }
    assert.doesNotMatch(text, /oiksys\.example/, path);
  }
  // The real build, from a copy of the core with the other settings.
  const dir = await tempDir(t, "installation-build-");
  for (const path of ["src", "devkit/modules", "content", "public", "deploy/example", "package.json"]) await cp(join(root, path), join(dir, path), { recursive: true });
  await symlink(join(root, "node_modules"), join(dir, "node_modules"));
  await writeFile(join(dir, "deploy/example/site.json"), JSON.stringify(otherSite(structuredClone(site))));
  await writeFile(join(dir, "deploy/example/news.json"), JSON.stringify({ items: [] }));
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", 'import { build } from "./src/build.mjs"; await build(process.cwd() + "/dist");'], { cwd: dir });
  const outputs = [];
  for (const file of await readdir(join(dir, "dist"), { recursive: true }))
    if (/\.(?:html|js|json)$/.test(file)) outputs.push(await readFile(join(dir, "dist", file), "utf8"));
  const all = outputs.join("\n");
  assert.doesNotMatch(all, /[a-z0-9.-]*oiksys\.example/);
  assert.doesNotMatch(all, /\{installation\./);
  for (const words of ["Abre work.example y entra", "Cada persona lo prepara en mail.example:", "Abre mail.example y escribe", "escribe keys.example.",
    "Entra en mail.example con", "se sirven desde previews.example.", "agents.example", "https://acme.example/"])
    assert.ok(all.includes(words) || all.includes(JSON.stringify(words).slice(1, -1)), words);
});

test("the day of the company ends at its own midnight, and a wrong zone is named before anything starts", async t => {
  assert.equal(installationTimeZone(site), "Europe/Madrid");
  for (const timeZone of ["Canarias", "", null, 1]) {
    assert.throws(() => installationTimeZone({ installation: { timeZone } }), error =>
      error.message.includes(`timeZone in site.json: ${JSON.stringify(timeZone)}.`) && error.message.includes("Atlantic/Canary"));
  }
  const dir = await tempDir(t, "zone-");
  await cp(join(root, "deploy/workshop"), dir, { recursive: true });
  // What the portal writes in the pages of a person.
  const start = async timeZone => {
    const settings = JSON.parse(await readFile(join(root, "deploy/workshop/site.json"), "utf8"));
    await writeFile(join(dir, "site.json"), JSON.stringify({ ...settings, installation: { ...settings.installation, timeZone } }));
    return promisify(execFile)(process.execPath, ["--input-type=module", "-e",
      `const { personMenu } = await import("./src/person-menu.mjs"), { MATRIX } = await import("./src/installation-roles.mjs");
       console.log(personMenu({ matrix: MATRIX, user: { id: "1", is_guest: false, role: null }, see: () => false, readable: new Set(), tools: [] }).data.time_zone)`],
    { cwd: root, env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  };
  const none = await start(undefined), canary = await start("Atlantic/Canary");
  assert.deepEqual([none, canary].map(run => run.stdout.trim()), ["Europe/Madrid", "Atlantic/Canary"]);
  await assert.rejects(start("Canarias"), error => error.stderr.includes('Invalid installation timeZone in site.json: "Canarias"'));
});
