// The same OikSys box as a handed-in tool. Its source, document, sheet, version and
// invented answers all require the author's live browser session. No public asset path.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { boxConfig, DRAFT_CHECK, draftCsp, esc, NO_LOOKUPS, PAPER, toolPageCsp, withGuard } from "../devkit/modules/box.mjs";
import { PEOPLE, inventedAnswer, inventedBox, inventedPerson } from "./invented.mjs";
import { draftPath, liveAfter } from "./private-pages.mjs";
import { toolInFrame } from "./tools.mjs";
import { UUID } from "./roles.mjs";
import { CSP } from "./serve.mjs";
import T from "./es.mjs";

const API = "/api/bff/v1/private-pages", NAME = "mi-herramienta";
const capabilities = ["bff.my-clients", "bff.my-name", "bff.my-team"].map(id => ({ id, version: "1" }));
const hash = text => createHash("sha256").update(text).digest("base64");
const access = id => API + "/" + id;
const words = T.privatePages;
// More names and widths for the draft, without changing the simulator's linked ads and projects.
// Stable ids keep the original three names recognisable across upgrades and reordering.
const lists = Object.fromEntries(PEOPLE.map(({ alias }) => [alias, words.clients[alias].map(([number, name]) =>
  ({ id: "cl_" + String(number).padStart(26, "0"), name, plane_project_id: null, directory_only: true }))]));
const notice = (id, person) => `<div class="caja-prueba" data-private-draft><p><b>${esc(words.private)}</b> ${esc(words.invented)}</p>
<nav class="ok-seg" aria-label="${esc(words.as)}">${PEOPLE.map(one => `<a href="${draftPath(id)}?como=${one.alias}"${one === person ? ' aria-current="page"' : ""}>${esc(one.name)}</a>`).join("")}</nav></div>`;

// No browser-supplied words cross into the agent's answer. The same index must name a
// string already in this revision's es.ts or in the fixed set of invented names.
function labelsOf(source) {
  const labels = new Set([...Object.values(lists).flat(), ...PEOPLE].map(one => one.name));
  const es = JSON.parse(source).files["es.ts"];
  for (const [, label] of es.matchAll(/["']([^"'\n\\]{2,64})["']/gu)) {
    if (labels.size >= 128) break;
    labels.add(label.trim());
  }
  return [...labels];
}

function documentOf({ script, style, source, displayed, revision }) {
  // A fixed document. Refuse end tags before storage AND here at the HTML boundary.
  if (!script || !style || /<\/(script|style)|<!--|\r|\0/i.test(script + style)) return null;
  return withGuard(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/_shell/v1/shell.css">
<script src="/_shell/v1/pre.js"></script>
<script src="${DRAFT_CHECK}" data-labels="${esc(JSON.stringify(displayed === revision ? labelsOf(source) : []))}"></script>
<style>${style}</style><script type="module">${script}</script></head>
<body class="nx ox" data-oiksys-module="${NAME}"><div class="ox-app" data-oiksys-shell><div class="ox-main"><main id="root"></main></div></div></body></html>`);
}

export function preview({ db, now, origin, catalogue, sessionOf, render, sheet }) {
  // Only published tools open the font routes to an opaque origin. Carry the frame's Archivo
  // in the existing hashed stylesheet instead. The print sheet copies the same style element.
  const archivo = readFileSync(new URL("../public/_frame/v1/fonts/archivo-latin-standard-5.3.0.woff2", import.meta.url), "base64");
  const type = `@font-face{font-family:"OK Archivo";font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${archivo}) format("woff2")}`;

  async function mine(session, id, { open = false, code = false } = {}) {
    if (!UUID.test(id) || !(session?.tokens.provider === "oidc" || session?.tokens.oidc) || session.user.is_guest !== false || session.user.role === "client") return null;
    const where = " WHERE person_id=$1 AND id=$2 AND displayed IS NOT NULL AND opened>$3";
    const columns = "id, title, displayed, revision" + (code ? ", script, style, source" : "");
    const at = now(), key = [session.user.id, id, liveAfter(at)];
    const [row] = open
      ? await db.query(`UPDATE oiksys_private_pages SET opened=$4,
          diagnostic=CASE WHEN state='ready' AND diagnostic IS NULL THEN $5 ELSE diagnostic END` + where + " RETURNING " + columns,
          [...key, at, JSON.stringify({ status: "opened", at: new Date(at).toISOString() })])
      : await db.query("SELECT " + columns + " FROM oiksys_private_pages" + where, key);
    return row;
  }

  return {
    async serve(req, res, url, name, rest, notFound) {
      const id = name.slice("~draft-".length), page = rest === "/";
      const [, version, file] = /^\/([a-f0-9-]+)\/(index\.html|~paper\.html)$/.exec(rest) ?? [];
      if (!UUID.test(id) || !page && (!file || req.headers["sec-fetch-dest"] !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin")) return notFound();
      const session = await sessionOf(req, res);
      if (!session && page) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: draftPath(id) }) }).end();
      const as = url.searchParams.getAll("como"), person = inventedPerson(as[0] ?? "vera");
      if (as.length > 1 || !person) return notFound();
      const row = await mine(session, id, { open: page && req.method === "GET", code: file === "index.html" });
      if (!row || !page && row.displayed !== version) return notFound();
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const folder = name + "/" + row.displayed;
      let html;
      if (page) {
        const manifest = { id, nombre: NAME, titulo: row.title, version: row.displayed, ruta: "/m/" + folder + "/", capacidades: capabilities };
        const known = await catalogue(), mine = { ...boxConfig(manifest, known), acceso: access(id) };
        const own = inventedBox(mine, known, row.displayed, person, access(id));
        res.setHeader("Content-Security-Policy", toolPageCsp(CSP, origin, folder));
        html = await render(session, built => toolInFrame(built, manifest, own, notice(id, person)));
      } else {
        if (file === PAPER) return sheet(req, res, folder);
        if (!row.style) return notFound();
        const style = row.style + "\n" + type;
        html = documentOf({ ...row, style });
        if (!html) return notFound();
        res.setHeader("Content-Security-Policy", draftCsp(origin, folder, hash(row.script), hash(style)));
        for (const [header, value] of Object.entries(NO_LOOKUPS)) res.setHeader(header, value);
      }
      if (!html) return notFound();
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(html) });
      return res.end(req.method === "HEAD" ? undefined : html);
    },

    async inspect(session, path, input) {
      const [, id, version] = /^\/api\/bff\/v1\/private-pages\/([a-f0-9-]+)\/([a-f0-9-]+)\/inspection$/.exec(path) ?? [];
      const row = id && await mine(session, id);
      if (!row || row.displayed !== version || row.revision !== version) return null;
      const { device, low, examples, overflow, errors, empty } = input ?? {};
      const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
      if (!["phone", "computer"].includes(device) || typeof overflow !== "boolean" || typeof empty !== "boolean" ||
        !count(low, 2000) || !count(errors, 99) || !Array.isArray(examples) || examples.length > Math.min(5, low) ||
        examples.some(n => !count(n, 127)) || Object.keys(input).length !== 6) return { status: 400, body: { error: { code: "invalid_request" } } };
      const key = [session.user.id, id, version, liveAfter(now())];
      const where = " WHERE person_id=$1 AND id=$2 AND revision=$3 AND displayed=$3 AND state='ready' AND opened>$4";
      const [copy] = await db.query("SELECT source FROM oiksys_private_pages" + where, key);
      if (!copy) return null;
      const labels = labelsOf(copy.source);
      const inspection = { status: "checked", at: new Date(now()).toISOString(), device, low_contrast: low,
        examples: examples.map(i => labels[i]).filter(Boolean), horizontal_overflow: overflow, errors, no_visible_text: empty };
      const [saved] = await db.query("UPDATE oiksys_private_pages SET diagnostic=$5" + where + " RETURNING id", [...key, JSON.stringify(inspection)]);
      return saved ? { status: 200, body: { ok: true } } : null;
    },

    async answer(session, path, search) {
      const [, id, version, alias, capability] = /^\/api\/bff\/v1\/private-pages\/([a-f0-9-]+)(?:\/([a-f0-9-]+)\/(vera|leo)\/(bff\.my-[a-z]+))?$/.exec(path) ?? [];
      const row = id && await mine(session, id);
      if (!row || version && version !== row.displayed) return null;
      if (!version) return { status: 200, body: { id, nombre: NAME, version: row.displayed } };
      const answer = inventedAnswer({ manifest: { capacidades: capabilities }, person: inventedPerson(alias), capability, catalogue: await catalogue(), search, now: new Date(now()) });
      if (answer.status === 200 && capability === "bff.my-clients") answer.body.clients = lists[alias];
      return answer;
    },
  };
}
