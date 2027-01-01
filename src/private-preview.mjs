// The same OikSys box as a handed-in tool. Its source, document, sheet, version and
// invented answers all require the author's live browser session. No public asset path.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { boxConfig, DRAFT_CHECK, draftCsp, draftPaper, draftPolicy, draftSheets, esc, NO_LOOKUPS, PAPER, toolPageCsp, withGuard } from "../devkit/modules/box.mjs";
import { PEOPLE, inventedAnswer, inventedBox, inventedPerson } from "./invented.mjs";
import { draftPath } from "./private-pages.mjs";
import { toolInFrame } from "./tools.mjs";
import { UUID } from "./roles.mjs";
import { CSP } from "./serve.mjs";
import T from "./es.mjs";
import { TIME_ZONE } from "./installation.mjs";
import { displayedReads, exampleRead, PAGE_HOME } from "./private-reads.mjs";
import { privateView } from "./private-view.mjs";
import { FILE_BURST, privateFiles } from "./private-files.mjs";

const API = "/api/bff/v1/private-pages", NAME = "mi-herramienta";
const capabilities = ["bff.my-clients", "bff.my-name", "bff.my-team"].map(id => ({ id, version: "1" }));
const hash = text => createHash("sha256").update(text).digest("base64");
const access = id => API + "/" + id;
const words = T.privatePages, WEEK = 7 * 86400000;
// More names and widths for the draft, without changing the simulator's linked ads and projects.
// Stable ids keep the original three names recognisable across upgrades and reordering.
const lists = Object.fromEntries(PEOPLE.map(({ alias }) => [alias, words.clients[alias].map(([number, name]) =>
  ({ id: "cl_" + String(number).padStart(26, "0"), name, plane_project_id: null, directory_only: true }))]));
const date = new Intl.DateTimeFormat("es-ES", { timeZone: TIME_ZONE, day: "numeric", month: "long" });
const author = session => (session?.tokens.provider === "oidc" || session?.tokens.oidc) && session.user.is_guest === false && session.user.role !== "client";
function notice({ id, details }, person, offer, active, until) {
  const explain = details.length ? words.explainReads(details.map(id => words.details[id])) : words.explain;
  const personal = active && details.includes(PAGE_HOME) && !active.missing.includes(words.missing[PAGE_HOME]) ? words.personalHome : words.personal;
  const button = active ? `<button type="button" aria-pressed="true" disabled>${esc(words.mine)}</button>`
    : offer ? `<button type="button" data-with-clients="${offer}">${esc(words.mine)}</button>` : "";
  return `<div class="caja-prueba" data-private-draft><p><b>${esc(words.private)}</b> ${esc(active ? personal : words.invented)}
${offer ? `<span data-before-clients>${esc(explain)}</span>` : esc(active?.missing?.join(" ") ?? "")} <span data-draft-until>${until ? esc(words.until(date.format(until))) : ""}</span></p>
<form action="${draftPath(id)}" method="post" class="ok-seg" aria-label="${esc(words.as)}">${PEOPLE.map(one => `<a href="${draftPath(id)}?como=${one.alias}"${!active && one === person ? ' aria-current="page"' : ""}>${esc(one.name)}</a>`).join("")}${button}</form>
<span role="status" hidden data-warn data-draft-warning><span hidden data-unreadable>${esc(words.unreadable)}</span> <span hidden data-overflow>${esc(words.overflow)}</span> <span hidden data-error>${esc(words.error)}</span> <span hidden data-tell>${esc(words.tell)}</span></span></div>
<div role="alert" hidden data-draft-limit><h2>${esc(words.stopped)}</h2><p>${esc(words.simplify)}</p></div>`;
}

function documentOf({ script, style }, scriptHash) {
  // A fixed document. Refuse end tags before storage AND here at the HTML boundary.
  if (!script || !style || /<\/(script|style)|<!--|\r|\0/i.test(script + style)) return null;
  return withGuard(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${draftSheets}
<script src="/_shell/v1/pre.js"></script>
<script src="${DRAFT_CHECK}" data-files="${FILE_BURST}"></script>
<style>${style}</style>${draftPolicy(scriptHash)}<script type="module">${script}</script></head>
<body class="nx ox" data-oiksys-module="${NAME}"><div class="ox-app" data-oiksys-shell><div class="ox-main"><main id="root"></main></div></div></body></html>`);
}

export function preview({ db, now, origin, catalogue, sessionOf, render, sheet, pages }) {
  const personal = pages && privateView({ pages, origin, now });
  const files = privateFiles(now);
  // Only published tools open the font routes to an opaque origin. Carry the frame's Archivo
  // in the existing hashed stylesheet. The guard can discard the links to the shell while
  // parsing a print sheet. Keep its font token with the face, letting the shell win when present.
  const face = readFileSync(new URL("../public/_frame/v1/fonts/archivo-latin-standard-5.3.0.woff2", import.meta.url), "base64");
  const type = `@font-face{font-family:"OK Archivo";font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${face}) format("woff2")}
:where(body){--ox-font:"OK Archivo",system-ui,sans-serif;font-family:var(--ox-font)}`;

  async function mine(session, id, code = false) {
    if (!UUID.test(id) || !author(session)) return null;
    const where = " WHERE person_id=$1 AND id=$2 AND displayed IS NOT NULL AND expires>$3";
    const columns = `id, title, displayed, opened, expires, reads_revision, page_reads,
      (personal_revision=displayed AND personal_grant=writer_grant) AS remembered` + (code ? ", script, style" : "");
    const [row] = await db.query("SELECT " + columns + " FROM oiksys_private_pages" + where, [session.user.id, id, now()]);
    return row && { ...row, details: displayedReads(row) };
  }

  return {
    refuseFile: files.refuse,
    async serve(req, res, url, name, rest, notFound) {
      const id = name.slice("~draft-".length).toLowerCase(), page = rest === "/";
      const [, version, opening, file] = /^\/([a-f0-9-]+)\/([a-f0-9-]+)\/(index\.html|~paper\.html)$/.exec(rest) ?? [];
      if (!UUID.test(id) || !page && (!file || req.headers["sec-fetch-dest"] !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin")) return notFound();
      const session = await sessionOf(req, res);
      if (!session && page && req.method === "GET") return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: draftPath(id) }) }).end();
      const as = url.searchParams.getAll("como"), person = inventedPerson(as[0] ?? "vera");
      if (as.length > 1 || !person) return notFound();
      const row = await mine(session, id, file === "index.html");
      if (!row || !page && (row.displayed !== version || files.find(id, version, opening)?.person !== session.user.id)) return notFound();
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const frame = page ? files.open(session, row) : opening;
      const folder = "~draft-" + id + "/" + row.displayed + "/" + frame;
      let html;
      if (page) {
        const manifest = { id, nombre: NAME, titulo: row.title, version: row.displayed, ruta: "/m/" + folder + "/", capacidades: capabilities };
        const known = await catalogue(), mine = { ...boxConfig(manifest, known), acceso: access(id) };
        const top = req.headers["sec-fetch-dest"] === "document";
        const active = top && !url.search && await personal?.open(req, session, row);
        if (req.method === "POST" && !active) return res.writeHead(303, { location: draftPath(id) + "?como=vera" }).end();
        const offer = top && !active && req.method === "GET" && await personal?.offer(session, row);
        const viewing = active ? { alias: "mine" } : person;
        const own = inventedBox(mine, known, row.displayed, viewing, access(id));
        own.draftFrame = frame;
        for (const read of row.details) own.capacidades[read] = {
          version: "1", ruta: [access(id), row.displayed, viewing.alias, read].join("/"), query: [], patrones: {},
        };
        if (active) own.draftView = active.key;
        // This opening renews the term. A page used with personal data has sixty days left.
        const until = !active && row.expires - row.opened <= WEEK ? now() + WEEK : null;
        res.setHeader("Content-Security-Policy", toolPageCsp(CSP, origin, folder));
        // The installed proxy sets no-referrer. Like the connection consent form,
        // this outer form needs its own origin on POST. Never send it off-site.
        html = await render(session, built => {
          if (offer) built = built.replace("<head>", '<head><meta name="referrer" content="same-origin">');
          built = built.replace("<body ", `<body data-draft-print="${esc(words.printHelp)}" `);
          return toolInFrame(built, manifest, own, notice(row, person, offer, active, until));
        });
      } else {
        if (file === PAPER) return sheet(req, res, folder, draftPaper);
        if (!row.script || !row.style) return notFound();
        const style = row.style + "\n" + type;
        const scriptHash = hash(row.script);
        html = documentOf({ ...row, style }, scriptHash);
        if (!html) return notFound();
        res.setHeader("Content-Security-Policy", draftCsp(origin, folder, scriptHash, hash(style)));
        for (const [header, value] of Object.entries(NO_LOOKUPS)) res.setHeader(header, value);
      }
      if (!html) return notFound();
      // Only a top-level navigation to the author's page, never a request by the box or the print sheet.
      // Keep the first opening stable across reloads. A concurrent build must not mark the new version.
      if (page && req.method === "GET" && req.headers["sec-fetch-dest"] === "document") {
        const at = now();
        const [opened] = await db.query(`UPDATE oiksys_private_pages SET opened=$4, first_opened=coalesce(first_opened,$4)
          WHERE person_id=$1 AND id=$2 AND displayed=$3 AND expires>$4 RETURNING id`,
          [session.user.id, id, row.displayed, at]);
        if (!opened) return notFound();
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(html) });
      return res.end(req.method === "HEAD" ? undefined : html);
    },

    async list(session) {
      if (!author(session)) return null;
      const rows = await db.query(`SELECT id, revision, displayed, title, source, expires, state FROM oiksys_private_pages
        WHERE person_id=$1 AND expires>$2 ORDER BY opened DESC, id`, [session.user.id, now()]);
      return { pages: rows.map(row => {
        const { title, purpose } = JSON.parse(row.source);
        return { id: row.id, revision: row.revision, title: row.title ?? title, purpose, expires: row.expires,
          ...(row.displayed ? { href: draftPath(row.id) } : {}), state: row.state };
      }) };
    },

    async erase(session, id, revision) {
      if (!author(session) || !UUID.test(id) || !UUID.test(revision)) return false;
      // Do not remove a new revision that arrived while its author decided. Build costs stay spent.
      return await db.run("DELETE FROM oiksys_private_pages WHERE person_id=$1 AND id=$2 AND revision=$3 AND expires>$4",
        [session.user.id, id, revision, now()]) === 1;
    },

    async answer(session, path, search, key, offer) {
      const [, id, version, alias, capability] = /^\/api\/bff\/v1\/private-pages\/([a-f0-9-]+)(?:\/([a-f0-9-]+)\/(vera|leo|mine)\/([a-z0-9._@-]+))?$/.exec(path) ?? [];
      const row = id && await mine(session, id);
      if (!row || version && version !== row.displayed) return null;
      const extra = row.details.includes(capability);
      const frame = !version && /^\?frame=([a-f0-9-]+)$/.exec(search)?.[1];
      if (version && !extra && !capabilities.some(one => one.id === capability)) return null;
      if (alias === "mine" || key !== undefined) {
        if (search && !frame || version && alias !== "mine") return null;
        const allowed = await personal?.read(session, row, key, capability);
        if (!allowed) return null;
        if (version) return { status: 200, body: allowed };
      }
      if (extra) return search ? { status: 400, body: { error: { code: "invalid_request" } } } : { status: 200, body: exampleRead(capability, alias, lists[alias], now(), TIME_ZONE) };
      if (!version) {
        const body = { id, nombre: NAME, version: row.displayed };
        if (frame) {
          const opening = files.find(id, row.displayed, frame);
          if (opening?.person !== session.user.id) return null;
          if (opening.limited) body.limited = true;
        }
        // The tab may have stayed open into the last week or another tab renewed the page.
        if (row.expires - now() <= WEEK) body.expiry_notice = words.until(date.format(row.expires));
        if (offer) body.offered = Boolean(await personal?.offered(session, row, offer));
        return { status: 200, body };
      }
      const answer = inventedAnswer({ manifest: { capacidades: capabilities }, person: inventedPerson(alias), capability, catalogue: await catalogue(), search, now: new Date(now()) });
      if (answer.status === 200 && capability === "bff.my-clients") answer.body.clients = lists[alias];
      return answer;
    },
  };
}
