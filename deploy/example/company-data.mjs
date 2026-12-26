// «Tu empresa» in the example (public/_frame/v1/company.js): what the server would keep of a company, here in memory and
// for whoever opens it, until it stops. It goes around the example's server: each answer leaves with the names, the logo,
// the word, the colour, the menus and the applications saved at that moment, and the page of the company has its reads and
// writes here. The files of the build do not change. What a real server needs for this: docs/contracts/oiksys-company-v1.md.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { clientText, originalCopy } from "../../public/_frame/v1/client-words.js";
import { changedParts, coloursOf, LOGO, problemOf, tidy } from "../../public/_frame/v1/company-model.js";
import PAGES from "../../public/_frame/v1/pages.js";
import { RETIRED } from "../../src/frame-pages.mjs";
import { stillEntry } from "../../src/company-pages.mjs";
import { writeFrame } from "../../src/frame-person.mjs";
import { installationFile } from "../../src/installation.mjs";
import { demoOrigin } from "../demo.mjs";
import { presentWork, workPage } from "../work-routes.mjs";

const API = "/api/company/v1", LOGOS = "/brand/company/", COLOURS = LOGOS + "colours.css", PAGE = "/next/empresa/", MARK = "\u0000page:";
const VERSIONS = 20, DRAFTS = 60, BODY = 600_000;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const refused = (status, code, more) => Object.assign(new Error(code), { status, code, more });
// What Inicio brings of an application, besides its place in the menu and in the page of a client.
const SOURCES = { studio: ["pieces"], results: ["signals"] };

/**
 * A logo is a file that one person sends and everybody sees, so only pixels stay: a PNG whose picture opens, of a size that
 * fits, without any of its other parts (texts, profiles, dates). The page has already drawn what the person chose, whatever
 * it was, as a PNG: an SVG, which can carry scripts, never gets here.
 */
export function cleanPng(bytes, limit = LOGO, code = "logo_invalid") {
  const bad = () => { throw refused(422, code); };
  if (bytes.length > limit.bytes || bytes.length < 57 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a) bad();
  const kept = [bytes.subarray(0, 8)], picture = [];
  let head = null, at = 8, ended = false;
  while (at + 12 <= bytes.length && !ended) {
    const size = bytes.readUInt32BE(at), type = bytes.toString("latin1", at + 4, at + 8), end = at + 12 + size;
    if (end > bytes.length || (!head && type !== "IHDR")) bad();
    if (type === "IHDR") head = { width: bytes.readUInt32BE(at + 8), height: bytes.readUInt32BE(at + 12), depth: bytes[at + 16], kind: bytes[at + 17], woven: bytes[at + 20] };
    if (type === "IDAT") picture.push(bytes.subarray(at + 8, at + 8 + size));
    if (["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(type)) kept.push(bytes.subarray(at, end));
    ended = type === "IEND";
    at = end;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[head?.kind];
  if (!ended || !channels || head.depth !== 8 || head.woven || !head.width || !head.height || head.width > limit.width || head.height > limit.height) bad();
  const size = (head.width * channels + 1) * head.height;
  try { if (inflateSync(Buffer.concat(picture), { maxOutputLength: size }).length !== size) bad(); } catch { bad(); }
  return { png: Buffer.concat(kept), width: head.width, height: head.height };
}

/** What the installation already brings: its logo, an SVG with the size it says, and the colour its own theme gives to what is pressed. */
function firstLogo(src) {
  const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(readFileSync(installationFile("public" + src), "utf8")) ?? [null, 160, 40];
  return { id: "first", src, width: Number(width), height: Number(height), on: "light" };
}
const firstColour = () => /--ok-accent:\s*(#[0-9a-f]{6})\b/i.exec(readFileSync(installationFile("theme.css"), "utf8"))?.[1].toLowerCase() ?? null;

/**
 * @template Person
 * @param {{ kind: "agency" | "workshop" | "clinic", site: object, matrix: object, server: object, base: string, transport: object, accounts: Record<string, Person>,
 *   session: (person: Person) => Promise<string>, configure: (page: object) => object, links?: (html: string, origin: string) => string }} o
 */
export function companyDemo({ kind, site, matrix, server, base, transport, accounts, session, configure, links = html => html }) {
  const own = site.installation, roles = matrix.roles.filter(({ id }) => id !== "client" && accounts[id]), logos = new Map(), drafts = new Map(), scope = new AsyncLocalStorage(), tokens = new Map();
  const FIRST = Object.freeze({ name: own.name, logo: own.logo ? firstLogo(own.logo) : null, colour: own.theme === "company" ? firstColour() : null, noun: own.clientNoun ?? null,
    roles: Object.fromEntries(roles.map(({ id, label, menu }) => [id, { label, menu: menu ?? null }])), off: [] });
  let revision, versions;
  const restart = () => { revision = 1; versions = [{ id: 1, company: FIRST, at: null, by: null, parts: [] }]; drafts.clear(); };
  restart();
  /** The company this answer is written with: the one being tried in a preview, or the saved one. */
  const now = () => scope.getStore()?.company ?? versions[0].company;

  // ── What leaves the server ──
  const original = originalCopy(FIRST.noun);
  const word = (text, { noun } = now()) => noun === FIRST.noun ? text : clientText(original(text), noun);
  /** The words of a document of the build: what is between its tags, and what its labels say. Nothing of a person is there yet. */
  const words = (html) => html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/g, (part, block) => (block ? part : part[0] !== "<" ? word(part)
    : part.replace(/\b(aria-label|placeholder|title|alt|content)="([^"]*)"/g, (_, name, value) => `${name}="${word(value)}"`)));
  function dress(html) {
    const company = now(), { name, logo } = company, chosen = company.colour !== FIRST.colour;
    let out = (company.noun !== FIRST.noun ? words(html) : html).replaceAll(esc(own.name), () => esc(name));
    if (logo?.id !== "first") out = out.replace(/<svg class="ok-company-logo"[\s\S]*?<\/svg>/, () => (logo ? `<img class="ok-company-logo" data-on="${logo.on}" src="${esc(logo.src)}" alt="${esc(name)}">` : `<div class="ok-inst"><span class="ok-inst-mark" aria-hidden="true"></span><span>${esc(name)}</span></div>`));
    // The theme an installation brings is whole, grounds included: with another colour, what is under it is the look of OikSys.
    if (chosen) out = out.replace('data-ok-theme-default="company"', 'data-ok-theme-default="oiksys"');
    return out.replace("</head>", () => `<link rel="stylesheet" href="/_frame/v1/company-brand.css">\n${chosen && company.colour ? `<link rel="stylesheet" href="${COLOURS}?c=${company.colour.slice(1)}">\n` : ""}</head>`);
  }
  /** The menu of a person: the entries of their role, among those they may open, without the applications that are off. */
  function dressPage(page) {
    const company = now(), { data, person } = page, role = company.roles[person.roleId], off = new Set(company.off);
    const said = (item) => (item.id.startsWith("tool:") ? item : { ...item, label: word(item.label), about: word(item.about ?? "") });
    const stays = (list) => list.filter(({ id }) => !off.has(id)).map(said);
    data.catalogue = data.catalogue.map((group) => ({ ...group, items: stays(group.items) }));
    const all = new Map(data.catalogue.flatMap((group) => group.items).map((item) => [item.id, item])), first = FIRST.roles[person.roleId];
    page.menu = role && JSON.stringify(role.menu) !== JSON.stringify(first.menu) ? role.menu.map((id) => all.get(id)).filter(Boolean) : stays(page.menu);
    page.foot = page.foot.map(said);
    if (role) person.role = role.label;
    data.blocks = data.blocks.filter(({ id }) => !off.has(id) && !off.has(id.replace(/^app:/, ""))).map((block) => (block.id.startsWith("tool:") ? block : { ...block, label: word(block.label) }));
    const gone = company.off.flatMap((id) => SOURCES[id] ?? []);
    data.sources = data.sources.filter((id) => !gone.includes(id) && !off.has(id.replace(/^app:/, "")));
    if (gone.includes("pieces")) data.can = data.can.filter((id) => id !== "approve");
    return page;
  }
  /** The document of the person, with everything of the company in it. A preview has no strip of the proposal over it. */
  function present(html, page) {
    if (scope.getStore()?.preview) return writeFrame(html, page);
    const roles = matrix.roles.map(role => now().roles[role.id] ? { ...role, label: now().roles[role.id].label } : role);
    return presentWork(kind, { ...matrix, roles }, html, page);
  }
  const writeOwn = (html, page) => present(html, dressPage(configure(workPage(kind, page))));
  const addressOf = (id) => (id.startsWith("tool:") ? `/m/${id.slice(5)}/` : matrix.sections.find((section) => section.id === id && section.status === "module")?.href ?? PAGES[id]);
  const colours = ({ colour }) => (colour ? Object.entries(coloursOf(colour)).map(([mode, values]) => `:root[data-ok-theme][data-ok-mode="${mode}"] { ${Object.entries(values).map(([name, value]) => `--ok-${name}: ${value};`).join(" ")} }`).map((rule, i) => (i ? `@media screen { ${rule} }` : rule)).join("\n") : "");
  /**
   * The scripts say the name and the word too. Their addresses carry which ones, in the page and from one script to
   * another, so a browser that keeps a script (Safari does it whatever it is told) never writes the words of before.
   */
  const spoken = () => { const { name, noun } = now(); return name === FIRST.name && noun === FIRST.noun ? "" : "&c=" + createHash("sha256").update(JSON.stringify([name, noun])).digest("hex").slice(0, 10); };
  const keyed = (text) => { const key = spoken(); return key ? text.replace(/(\/_frame\/v1\/|\.\/)([\w./-]+\.js\?v=\w+)(?=["'`])/g, (_, from, file) => from + file + key) : text; };
  /** Each file of the build that says the name or the word. */
  const FILES = {
    "/_frame/v1/client-words.js": (text) => text.replace(/const CLIENT_NOUN = [^;]*;/, () => `const CLIENT_NOUN = ${JSON.stringify(now().noun)};`),
    "/_frame/v1/es.js": (text) => text.replaceAll(own.name, () => JSON.stringify(now().name).slice(1, -1)),
    "/_frame/v1/frame.json": (text) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(text)).map(([key, value]) => [key, typeof value === "string" ? dress(value) : value]))),
    "/manifest.webmanifest": (text) => { const own = JSON.parse(text); return JSON.stringify({ ...own, name: `${now().name} OikSys`, description: word(own.description) }); },
    "/roles.json": (text) => { const own = JSON.parse(text); return JSON.stringify({ ...own, roles: own.roles.map((role) => (now().roles[role.id] ? { ...role, ...now().roles[role.id], menu: now().roles[role.id].menu ?? undefined } : role)) }); },
  };

  // ── What the page of the company asks and sends ──
  const personOf = async (cookie) => { const answer = await fetch(base + "/auth/session", { headers: { cookie } }); if (!answer.ok) throw refused(answer.status, answer.status === 401 ? "authentication_required" : "forbidden"); return answer.json(); };
  const tokenOf = async (person) => { if (!tokens.has(person)) tokens.set(person, await session(person)); return tokens.get(person); };
  /** What each role may open, as the person of the example who has it: the menu only orders what is there. */
  let asked = null;
  const open = () => { if (!asked) { asked = readOpen(); asked.catch(() => {}).then(() => setTimeout(() => { asked = null; }, 5000).unref()); } return asked; };
  async function readOpen() {
    const people = await Promise.all(roles.map(async ({ id }) => {
      const page = configure(workPage(kind, await server.pageFor(await personOf("__Host-nexo=" + await tokenOf(accounts[id]))))), items = page.data.catalogue.flatMap((group) => group.items);
      return { role: id, name: page.person.name, may: items.filter((item) => !item.out && item.id !== "administration").map((item) => item.id), sources: page.data.sources, blocks: page.data.blocks.map((block) => block.id), items };
    }));
    const every = new Map(people.flatMap((person) => person.items).map((item) => [item.id, item]));
    const places = new Set(["home", "clients", ...matrix.sections.filter(({ id, status }) => status !== "soon" && id !== "administration").map(({ id }) => id), ...[...every.keys()].filter((id) => id.startsWith("tool:"))]);
    return { people: people.map(({ items, may, ...person }) => ({ ...person, may: may.filter((id) => places.has(id)) })),
      entries: [...places].filter((id) => every.has(id)).map((id) => { const { label, icon, about } = every.get(id); return { id, label: id.startsWith("tool:") ? label : original(label), icon, about: original(about ?? ""), application: !["home", "clients"].includes(id), brings: SOURCES[id] ?? [] }; }) };
  }
  const body = async () => { const { company, at, by, parts } = versions[0]; return { schema_version: "oiksys-company.v1", trial: true, revision, company, last: at && { at, by, parts },
    versions: versions.slice(1).map((one, i) => ({ id: one.id, name: one.company.name, parts: changedParts(one.company, company), changed: changedParts(one.company, versions[i].company), until: versions[i].at })), ...await open() }; };
  function logoOf(sent) {
    if (sent == null) return null;
    if (typeof sent.png !== "string") return logos.get(sent.id)?.logo ?? (sent.id === "first" ? FIRST.logo : (() => { throw refused(422, "logo_invalid"); })());
    const { png, width, height } = cleanPng(Buffer.from(sent.png, "base64")), id = createHash("sha256").update(png).digest("hex").slice(0, 24);
    const logo = { id, src: `${LOGOS}${id}.png`, width, height, on: ["light", "dark"].includes(sent.on) ? sent.on : "any" };
    logos.set(id, { png, logo });
    return logo;
  }
  /** The company as it is kept, from what the page sends: only the parts that are known, each one checked again. */
  function companyOf(sent, entries, { strict = true } = {}) {
    if (!sent || typeof sent !== "object") throw refused(422, "invalid_request");
    const known = new Set(entries.map(({ id }) => id)), applications = new Set(entries.filter((entry) => entry.application).map(({ id }) => id));
    const list = (value, among) => (Array.isArray(value) ? [...new Set(value)].filter((id) => among.has(id)) : null);
    const company = { name: tidy(sent.name), logo: logoOf(sent.logo), colour: sent.colour == null ? null : String(sent.colour).toLowerCase(),
      noun: sent.noun == null ? null : { singular: tidy(sent.noun.singular), plural: tidy(sent.noun.plural), gender: sent.noun.gender },
      roles: Object.fromEntries(roles.map(({ id }) => { const one = sent.roles?.[id] ?? FIRST.roles[id], menu = list(one.menu, known), before = versions[0].company.roles[id].menu;
        // A menu nobody has touched stays as the installation wrote it.
        return [id, { label: tidy(one.label), menu: JSON.stringify(one.menu) === JSON.stringify(before) ? before : menu && ["home", ...menu.filter((entry) => entry !== "home")] }]; })),
      off: list(sent.off, applications) ?? [] };
    const problem = problemOf(company);
    if (problem && strict) throw refused(422, "company_invalid", problem);
    // What is half written is shown as it was saved: the preview is always of something that could be saved.
    if (problem) return companyOf({ ...sent, [problem.part]: versions[0].company[problem.part] }, entries);
    return company;
  }
  const keep = (company, by, request) => { const parts = changedParts(versions[0].company, company); versions = [{ id: ++revision, company, at: new Date().toISOString(), by, parts, request }, ...versions].slice(0, VERSIONS); };

  async function answerApi(req, path) {
    const me = await personOf(transport.upstreamCookie(req.headers.cookie)), write = req.method !== "GET";
    if (me.user.is_guest !== false || !me.user.can_manage_roles) throw refused(403, "forbidden");
    if (!write) { if (path !== API) throw refused(404, "not_found"); return body(); }
    if (req.headers["x-csrf-token"] !== me.csrf_token || (req.headers.origin && req.headers.origin !== demoOrigin(req))) throw refused(403, "forbidden");
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > BODY) throw refused(413, "too_large"); chunks.push(chunk); }
    let sent;
    try { sent = JSON.parse(Buffer.concat(chunks)); } catch { throw refused(422, "invalid_request"); }
    const { entries } = await open();
    if (path === API + "/preview") {
      const id = randomUUID(), company = companyOf(sent.company, entries, { strict: false });
      drafts.set(id, company);
      for (const old of [...drafts.keys()].slice(0, -DRAFTS)) drafts.delete(old);
      return { id, company };
    }
    const failure = transport.failure(req);
    if (failure === "403") throw refused(403, "forbidden");
    if (failure === "503") throw refused(503, "unavailable");
    if (sent.request_id && sent.request_id === versions[0].request) return body();
    if (sent.revision !== revision || failure === "409") throw refused(409, "version_conflict", { by: failure === "409" ? "" : versions[0].by ?? "" });
    if (path === API) keep(companyOf(sent.company, entries), me.user.display_name, sent.request_id);
    else if (path === API + "/back") {
      const to = versions.find((one) => one.id === sent.version);
      if (!to) throw refused(404, "not_found");
      keep(to.company, me.user.display_name, sent.request_id);
    } else throw refused(404, "not_found");
    if (failure === "perdido") throw refused(0, "lost");
    return body();
  }

  /** Where a preview is asked for: in the address of its page, or in the page that asks. `<draft>.<role>`, or `<draft>` for the sign-in page. */
  function previewOf(req, url) {
    let from = url;
    if (!url.searchParams.has("vista")) { try { from = new URL(req.headers.referer); } catch { return null; } if (from.host !== req.headers.host) return null; }
    const asked = from.searchParams.get("vista"), [draft, role] = asked?.split(".") ?? [];
    return drafts.has(draft) && (role === undefined || Object.hasOwn(FIRST.roles, role)) ? { asked, company: drafts.get(draft), person: accounts[role] ?? null } : null;
  }
  /** The sign-in page of a preview, as a server gives it: without scripts, so nobody is asked who they are. */
  async function entryOf(preview, url, res) {
    const built = await fetch(base + "/next/"), policy = built.headers.get("content-security-policy") ?? "", text = await built.text();
    const html = scope.run({ preview, company: preview.company }, () => stillEntry(dress(text), url.searchParams.get("modo")));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "same-origin", "content-security-policy": policy.replace("frame-ancestors 'none'", "frame-ancestors 'self'") }).end(html);
  }
  const json = (res, status, value) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(value));

  /** The example's server, with the company around it. */
  // Old bookmarks, role choices and previews follow the work to its current page.
  const moved = new Map([[PAGES.paid, PAGES.results + "?cliente=todos"], ...Object.entries(RETIRED).map(([key, [to, query]]) => [PAGES[key], PAGES[to] + query])]);
  const around = (answer) => async (req, res) => {
    const url = new URL(req.url, "http://localhost"), path = url.pathname;
    if (moved.has(path) && ["GET", "HEAD"].includes(req.method)) {
      const next = new URL(moved.get(path), url);
      for (const [key, value] of url.searchParams) if (!next.searchParams.has(key)) next.searchParams.set(key, value);
      return res.writeHead(302, { location: next.pathname + next.search, "cache-control": "no-store" }).end();
    }
    if (path.startsWith(LOGOS) && logos.has(path.slice(LOGOS.length, -4)))
      return res.writeHead(200, { "content-type": "image/png", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, max-age=86400, immutable" }).end(logos.get(path.slice(LOGOS.length, -4)).png);
    if (path === API || path.startsWith(API + "/")) return answerApi(req, path).then((value) => json(res, 200, value), (error) => {
      if (error.status === 0) return res.destroy();
      if (!error.status) throw error;
      json(res, error.status, { error: { code: error.code, ...error.more } });
    });
    const preview = previewOf(req, url);
    if (preview) {
      // Nothing is saved from a preview, and a link of it opens inside it. It is read as the person who has that role.
      if (!["GET", "HEAD"].includes(req.method) && path !== "/api/bff/v1/csp-informes") return json(res, 503, { error: { code: "preview" } });
      if (req.headers["sec-fetch-dest"] === "iframe" && !url.searchParams.has("vista")) { url.searchParams.set("vista", preview.asked); return res.writeHead(302, { location: path + url.search, "cache-control": "no-store" }).end(); }
      if (preview.person) req.headers.cookie = transport.cookieOf(await tokenOf(preview.person));
      else if (path === "/next/") return entryOf(preview, url, res);
      // The example has consumed its own draft. The portal only recognizes
      // private drafts created in the current administrator session.
      url.searchParams.delete("vista");
      req.url = path + url.search;
    }
    if (Object.hasOwn(FILES, path)) delete req.headers["if-none-match"];
    return scope.run({ preview, company: preview?.company ?? versions[0].company }, () => {
      if (path === COLOURS) return res.writeHead(200, { "content-type": "text/css", "cache-control": "no-store" }).end(colours(now()));
      // An application that is off is not there for anybody, also by its address.
      if (now().off.some((id) => path.startsWith(addressOf(id)))) return res.writeHead(302, { location: PAGES.all, "cache-control": "no-store" }).end();
      // Webs streams the site's bytes and its sandbox policy. Never hold its headers or brand its HTML.
      if (path.startsWith("/__vista/")) return answer(req, res);
      const head = res.writeHead.bind(res), end = res.end.bind(res);
      let kept = null;
      res.writeHead = (status, headers = {}) => { kept = { status, headers: { ...headers } }; return res; };
      res.end = (bytes) => {
        if (!kept) return end(bytes);
        // Once only: whoever fails after having answered ends it again (listenDemo), and its headers have already gone.
        const { status, headers } = kept; kept = null;
        const html = /^text\/html/.test(headers["content-type"] ?? ""), policy = headers["content-security-policy"];
        const own = status === 200 && Object.hasOwn(FILES, path);
        // The address of a script says which words it was written with, and then it is kept as the rest are.
        if (own) { bytes = FILES[path](String(bytes)); delete headers.etag; if (!path.endsWith(".js") || url.search !== `?v=${url.searchParams.get("v")}${spoken()}`) headers["cache-control"] = "no-store"; }
        if (status === 200 && /^\/_frame\/v1\/.*\.js$/.test(path)) { bytes = keyed(String(bytes)); if (spoken()) delete headers.etag; }
        else if (html && bytes) {
          const [text, page] = String(bytes).split(MARK);
          // What is inside the box of a tool is the tool's.
          bytes = page ? links(writeOwn(dress(text), JSON.parse(page)), demoOrigin(req)) : path.startsWith("/m/") ? text : dress(text);
          bytes = keyed(bytes);
          headers["cache-control"] = "private, no-store";
          if (preview && policy) Object.assign(headers, { "content-security-policy": policy.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), "referrer-policy": "same-origin" });
          if (path === PAGE && policy) headers["content-security-policy"] = policy.replace(/frame-src [^;]*/, "frame-src 'self'");
        }
        if (preview) delete headers["set-cookie"]; // who looks goes on being who they are
        if (path === "/demo/restart" && status === 200) restart();
        head(status, headers);
        return end(bytes);
      };
      return answer(req, res);
    });
  };
  return { around, present, configure: (page) => dressPage(configure(page)) };
}
/** What the server that writes the pages leaves here for later: the document and what this person may open. */
export const laterPage = (html, page) => html + MARK + JSON.stringify(page);
export const companyFrame = (kind, configure) => (html, page, module) => module
  ? writeFrame(html, configure(workPage(kind, page)), module)
  : laterPage(html, page);
