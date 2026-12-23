// oiksys#612 row 39: the core does not hard-code Empresa Ejemplo. Every public address the BFF uses comes from the
// installation settings in deploy/example/site.json. (a) Today's settings give exactly today's literals; (b) another
// installation's settings reach every place that used a literal, and the old addresses stop being accepted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { INSTALLATION, installationAddresses, installationScript, installationText } from "../src/installation.mjs";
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
import { colectorCsp } from "./src/csp-informes.mjs";
import { teamFooter } from "./src/render.mjs";
import { shellPage } from "./src/render-shell.mjs";
import { movilPage } from "./src/render-movil.mjs";
import { loadConfig } from "./src/config.mjs";
import { VISTA_HOST, VISTA_CSP } from "./src/webs.mjs";
import { versionValue } from "./src/webs-store.mjs";
import { CSP } from "./src/serve.mjs";
import { connectPage, diagramWide } from "./src/render.mjs";
import { movilGuidePage } from "./src/render-movil.mjs";
import { connectHubPage } from "./src/render-frame-connect.mjs";
import { mobileGuidePage } from "./src/render-frame-sheets.mjs";
import websArt from "./src/art/webs.mjs";
import { installationScript } from "./src/installation.mjs";

const dir = process.argv[2];
const env = { NEXO_TOKEN_KEY_FILE: join(dir, "key"), NEXO_OAUTH_CLIENT_SECRET_FILE: join(dir, "secret"),
  NEXO_OWNER_IDS_FILE: join(dir, "owners"), NEXO_PG_PASSWORD_FILE: join(dir, "pg") };
await Promise.all([[env.NEXO_TOKEN_KEY_FILE, Buffer.alloc(32, 7)], [env.NEXO_OAUTH_CLIENT_SECRET_FILE, "synthetic-" + "s".repeat(40)],
  [env.NEXO_OWNER_IDS_FILE, JSON.stringify(["00000000-0000-4000-8000-000000000001"])], [env.NEXO_PG_PASSWORD_FILE, "synthetic"]]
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
// The CSP report collector keeps reports only from the installation's shell and login pages.
const csp = colectorCsp(() => 0), csps = {};
for (const page of ["https://oiksys.example/", "https://id.oiksys.example/x", "https://oiksys.example/", "https://login.example/x"]) {
  const body = Buffer.from(JSON.stringify({ "csp-report": { "effective-directive": "script-src", "blocked-uri": "inline", "document-uri": page } }));
  const req = Readable.from([body]);
  req.headers = { "content-type": "application/csp-report", "content-length": String(body.length) };
  try { await csp.recibir(req, null); csps[page] = csp.leer().recientes[0].documento; } catch { csps[page] = null; }
}
const SITE = JSON.parse(await readFile("deploy/example/site.json", "utf8"));
const hostsIn = text => [...new Set(text.match(/[a-z0-9.-]+[.](?:app|example)(?![a-z0-9-])/g) ?? [])].sort();
const hrefs = html => [...html.matchAll(/href="(https:[^"]+)"/g)].map(m => m[1]);
const roles = JSON.parse(await readFile("content/roles.json", "utf8"));
const shell = shellPage({ logo: "", site: { issuesEnabled: false }, roles, apps: [] });
console.log(JSON.stringify({
  installation: INSTALLATION, loginIssuer: LOGIN_ISSUER, oidcCallback: OIDC_CALLBACK,
  clientIssuer: client.issuer, clientRedirect: client.redirectUri,
  authorize: login.origin + login.pathname, authorizeRedirect: login.searchParams.get("redirect_uri"),
  identityIssuer: IDENTITY_ISSUER, tokenIssuer: claims.iss, verified, planeIssuer: PLANE_ISSUER,
  mcpIssuer: MCP_ISSUER, publicOrigin: PUBLIC_ORIGIN, mcpCallback: MCP_CALLBACK, workspace: config.workspace,
  hosts: Object.fromEntries(["oiksys.example", "oiksys.example", "oiksys.example.evil", "evil.oiksys.example", "localhost:4321"].map(h => [h, portalHost(h)])),
  vistaHost: VISTA_HOST, vistaFramedBy: VISTA_CSP.match(/frame-ancestors ([^;]+)$/)?.[1], shellFrames: CSP.match(/frame-src ([^;]+);/)?.[1],
  preview: versionValue({ id: "v", web_id: "w", label: "v1", source: "{}", slug: "demo" }).preview_url,
  // Hosts named in the guides and drawings: mail connector, Plane, MCP, Vista and the installation itself.
  texts: [connectPage({ site: SITE, logo: "" }), connectHubPage({ site: SITE, lockup: "" }), movilGuidePage({ site: SITE, logo: "", apps: [] }),
    mobileGuidePage({ site: SITE, lockup: "" }), diagramWide(null), String(websArt)].map(hostsIn),
  scripts: Object.fromEntries(await Promise.all(["shell.js", "movil.js", "client.js", "webs.js"].map(async name =>
    [name, [...new Set(installationScript(await readFile(join("public", name), "utf8")).match(/https:[/][/][a-z0-9.-]+/g))].map(u => u.slice(8))]))),
  footer: hrefs(teamFooter()), shell: hrefs(shell), shellText: shell.match(/Salir de ([^ <]+) no cierra Plane/)?.[1], movil: hrefs(movilPage({ logo: "" })), csps,
}));
`;

// The literals the core used before this change: deploying it with no new configuration keeps every one.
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

async function probe(t, change) {
  const dir = await tempDir(t, "installation-");
  for (const path of ["src", "content", "catalogo", "public/_frame/v1", ...["shell", "movil", "client", "webs"].map(n => `public/${n}.js`)]) await cp(join(root, path), join(dir, path), { recursive: true });
  await cp(join(root, "public/profile-model.js"), join(dir, "public/profile-model.js"));
  // src/server.mjs imports the box relay, as the BFF image copies it (deploy/bff/Dockerfile).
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

test("today's installation settings give exactly today's addresses", async t => {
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
  assert.deepEqual(out.hosts, { "oiksys.example": true, "oiksys.example": false, "oiksys.example.evil": false, "evil.oiksys.example": false, "localhost:4321": true });
  assert.deepEqual(out.footer, ["https://plane.oiksys.example/"]);
  // Every absolute link of the shell: second factor, notifications in Plane and the footer's Plane.
  assert.deepEqual(out.shell, ["https://id.oiksys.example/if/flow/oiksys-segundo-factor/", "https://plane.oiksys.example/", "https://plane.oiksys.example/"]);
  assert.equal(out.shellText, "oiksys.example");
  assert.deepEqual(out.movil, ["https://plane.oiksys.example/"]);
  assert.equal(out.vistaHost, "vista.oiksys.example");
  assert.equal(out.vistaFramedBy, "https://oiksys.example");
  assert.equal(out.shellFrames, "https://vista.oiksys.example");
  assert.equal(out.preview, "https://vista.oiksys.example/demo/v1/");
  // The guide pages also carry the footer's Plane link of slice 1.
  assert.deepEqual(out.texts, [["correo.oiksys.example", "plane.oiksys.example"], ["correo.oiksys.example", "plane.oiksys.example"], ["oiksys.example", "plane.oiksys.example"], ["oiksys.example", "plane.oiksys.example"],
    ["correo.oiksys.example", "mcp.oiksys.example", "plane.oiksys.example"], ["vista.oiksys.example"]]);
  // The build writes today's values over the scripts' own: their source is already today's.
  for (const name of ["shell.js", "movil.js", "client.js", "webs.js"]) {
    const source = await readFile(join(root, "public", name), "utf8");
    assert.equal(installationScript(source), source, name);
  }
  assert.deepEqual(out.scripts, { "shell.js": ["plane.oiksys.example"], "movil.js": ["plane.oiksys.example"], "client.js": ["plane.oiksys.example"], "webs.js": ["vista.oiksys.example", "github.com"] });
  assert.deepEqual(out.csps, { "https://oiksys.example/": "shell", "https://id.oiksys.example/x": "iam", "https://oiksys.example/": null, "https://login.example/x": null });
});

test("another installation's settings reach every address, and Empresa Ejemplo's stop being accepted", async t => {
  const out = await probe(t, value => {
    Object.assign(value.installation, { origin: "https://oiksys.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" });
    return Object.assign(value, { workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp", correoUrl: "https://mail.example" });
  });
  assert.equal(out.loginIssuer, "https://login.example/application/o/oiksys-app/");
  assert.equal(out.oidcCallback, "https://oiksys.example/auth/oidc/callback");
  assert.equal(out.clientIssuer, out.loginIssuer);
  assert.equal(out.clientRedirect, out.oidcCallback);
  assert.equal(out.authorize, "https://login.example/application/o/authorize/");
  assert.equal(out.authorizeRedirect, "https://oiksys.example/auth/oidc/callback");
  assert.equal(out.identityIssuer, "https://oiksys.example");
  assert.equal(out.tokenIssuer, "https://oiksys.example");
  assert.equal(out.verified, true);
  assert.equal(out.planeIssuer, "https://login.example/application/o/oiksys-plane/");
  assert.equal(out.mcpIssuer, "https://agents.example");
  assert.equal(out.publicOrigin, "https://oiksys.example");
  assert.equal(out.mcpCallback, "https://oiksys.example/auth/callback");
  assert.equal(out.workspace, "acme");
  // Exact host only: Empresa Ejemplo's host, a suffix and a subdomain are all refused.
  assert.deepEqual(out.hosts, { "oiksys.example": false, "oiksys.example": true, "oiksys.example.evil": false, "evil.oiksys.example": false, "localhost:4321": true });
  assert.deepEqual(out.footer, ["https://work.example/"]);
  assert.deepEqual(out.shell, ["https://login.example/if/flow/oiksys-segundo-factor/", "https://work.example/", "https://work.example/"]);
  assert.equal(out.shellText, "oiksys.example");
  assert.deepEqual(out.movil, ["https://work.example/"]);
  assert.equal(out.vistaHost, "previews.example");
  assert.equal(out.vistaFramedBy, "https://oiksys.example");
  assert.equal(out.shellFrames, "https://previews.example");
  assert.equal(out.preview, "https://previews.example/demo/v1/");
  assert.deepEqual(out.texts, [["mail.example", "work.example"], ["mail.example", "work.example"], ["oiksys.example", "work.example"], ["oiksys.example", "work.example"],
    ["agents.example", "mail.example", "work.example"], ["previews.example"]]);
  assert.deepEqual(out.scripts, { "shell.js": ["work.example"], "movil.js": ["work.example"], "client.js": ["work.example"], "webs.js": ["previews.example", "github.com"] });
  assert.deepEqual(out.csps, { "https://oiksys.example/": null, "https://id.oiksys.example/x": null, "https://oiksys.example/": "shell", "https://login.example/x": "iam" });
});

test("an installation address that is not an exact https origin stops the start, with no fallback", () => {
  const base = { installation: { origin: "https://oiksys.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" },
    workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp", correoUrl: "https://mail.example", vaultUrl: "https://keys.example" };
  assert.equal(installationAddresses(base).oidcCallback, "https://oiksys.example/auth/oidc/callback");
  const broken = [
    ["origin", undefined], ["origin", ""], ["origin", "http://oiksys.example"], ["origin", "https://oiksys.example/"],
    ["origin", "https://oiksys.example/app"], ["origin", "https://OIKSYS.example"], ["origin", "https://oiksys.example:443"],
    ["origin", "https://*.example"], ["origin", "https://[::1]"], ["origin", "https://a_b.example"], ["origin", "https://u@oiksys.example"], ["login", "https://login.example/application/o/oiksys-app/"],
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
  for (const correoUrl of [undefined, "https://mail.example/", "http://mail.example", "https://*.example"])
    assert.throws(() => installationAddresses({ ...base, correoUrl }), /Invalid installation correoUrl/, String(correoUrl));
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
// fills from the same settings. Where each address was written, and what it read before.
const PROSE = {
  "content/apps.json": ["Abre plane.oiksys.example y entra", '"activation_url": "https://oiksys.example/auth/login"', '"host": "mcp.oiksys.example"',
    "Cada persona lo prepara en correo.oiksys.example:", "Abre correo.oiksys.example y escribe", "escribe vault.oiksys.example."],
  "content/guides.json": ["Entra en correo.oiksys.example con"],
  "content/webs.json": ["se sirven desde vista.oiksys.example."],
  "content/nexo-map.json": ['"url": "https://oiksys.example/"'],
};
const ALTERNATIVE = { "oiksys.example": "oiksys.example", "plane.oiksys.example": "work.example", "mcp.oiksys.example": "agents.example",
  "correo.oiksys.example": "mail.example", "vault.oiksys.example": "keys.example", "vista.oiksys.example": "previews.example" };
const otherSite = value => {
  Object.assign(value.installation, { origin: "https://oiksys.example", login: "https://login.example", plane: "https://work.example", vista: "https://previews.example" });
  return Object.assign(value, { planeUrl: "https://work.example", workspaceSlug: "acme", mcpUrl: "https://agents.example/mcp",
    correoUrl: "https://mail.example", vaultUrl: "https://keys.example" });
};

test("content prose: today's settings write today's hosts, and the words name no host of their own", async () => {
  assert.equal(INSTALLATION.vault, site.vaultUrl);
  for (const [path, places] of Object.entries(PROSE)) {
    const source = await readFile(join(root, path), "utf8"), text = installationText(source);
    for (const place of places) assert.ok(text.includes(place), `${path}: ${place}`);
    JSON.parse(text);
  }
  // Only the settings themselves and the sample news (data, replaced by the real news at build) carry an address.
  for (const name of (await readdir(join(root, "content"))).filter(n => n.endsWith(".json") && !["site.json", "news.example.json"].includes(n)))
    assert.doesNotMatch(await readFile(join(root, "content", name), "utf8"), /[a-z0-9.-]*ejemplo\.(?:app|es)/, name);
  assert.throws(() => installationText("{installation.secret.host}"), /Unknown installation address in content: secret/);
  assert.equal(installationText("{installation.vault.host} {installation.origin}/x {installation}"), "vault.oiksys.example https://oiksys.example/x {installation}");
  for (const key of ["vaultUrl"]) for (const value of [undefined, "https://vault.oiksys.example/", "http://vault.oiksys.example"])
    assert.throws(() => installationAddresses({ ...site, [key]: value }), /Invalid installation vaultUrl/, String(value));
});

test("content prose: another installation's build names its own hosts at every place, and none of Empresa Ejemplo's", async t => {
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
  for (const path of ["src", "content", "public", "docs", "catalogo", "package.json"]) await cp(join(root, path), join(dir, path), { recursive: true });
  await symlink(join(root, "node_modules"), join(dir, "node_modules"));
  await writeFile(join(dir, "deploy/example/site.json"), JSON.stringify(otherSite(structuredClone(site))));
  await writeFile(join(dir, "content/news.json"), JSON.stringify({ items: [] }));
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", 'import { build } from "./src/build.mjs"; await build(process.cwd() + "/dist", { marca: "OikSys", pluginsFile: process.cwd() + "/catalogo/roles-plugins.json" });'], { cwd: dir });
  const outputs = [];
  for (const file of await readdir(join(dir, "dist"), { recursive: true }))
    if (/\.(?:html|js|json)$/.test(file)) outputs.push(await readFile(join(dir, "dist", file), "utf8"));
  const all = outputs.join("\n");
  assert.doesNotMatch(all, /[a-z0-9.-]*oiksys\.example/);
  assert.doesNotMatch(all, /\{installation\./);
  for (const words of ["Abre work.example y entra", "Cada persona lo prepara en mail.example:", "Abre mail.example y escribe", "escribe keys.example.",
    "Entra en mail.example con", "se sirven desde previews.example.", "agents.example", "https://oiksys.example/auth/login"])
    assert.ok(all.includes(words) || all.includes(JSON.stringify(words).slice(1, -1)), words);
});
