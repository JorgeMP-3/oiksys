// The door of the sample «antes y después». One per company, before two servers that run at the same time: the version the
// owner has open today and the new one. The same address shows one or the other, so that changing side keeps the screen.
// Which side, and which proposals are off, travel in two cookies. It is only of the sample: the product knows nothing of it.
// PORTS are the ones the owner opens, by company; PICTURES, the folder with the ones of the guide.
// usage: PORT=8101 COMPANY=example BEFORE=http://127.0.0.1:4511 AFTER=http://127.0.0.1:4521 node gate.mjs
import { createServer, request } from "node:http";
import { readFile } from "node:fs/promises";
import t from "./texts.mjs";
import PROPOSALS from "./proposals.mjs";

const { PORT = "8101", HOST = "127.0.0.1", COMPANY = "example", BEFORE = "http://127.0.0.1:4511", AFTER = "http://127.0.0.1:4521", PICTURES = "", PORTS = "{}" } = process.env;
const SIDES = { before: new URL(BEFORE), after: new URL(AFTER) }, SIDE = "better-side", OFF = "better-off", IDS = PROPOSALS.map(({ id }) => id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cookie = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(req.headers.cookie ?? "")?.[1] ?? "";
const sideOf = (req) => (cookie(req, SIDE) === "before" ? "before" : "after");
const offOf = (req) => cookie(req, OFF).split(".").filter((id) => IDS.includes(id));
const onOf = (req) => (sideOf(req) === "after" ? IDS.filter((id) => !offOf(req).includes(id)) : []);
const keep = (name, value) => `${name}=${value}; Path=/; SameSite=Lax; Max-Age=2592000`;
const FILES = { "/better/bar.js": ["bar.js", "text/javascript"], "/better/bar.css": ["bar.css", "text/css"], "/better/guide.js": ["guide.js", "text/javascript"], "/better/guide.css": ["guide.css", "text/css"] };

/** The page with the bar of the sample in the place of the strip of the proposal, whose options it keeps. */
function dress(html, req) {
  const on = onOf(req).join(" "), marked = (text) => text.replace(/<html\b/, `<html${on ? ` data-ok-better="${on}"` : ""}`), sheet = '<link rel="stylesheet" href="/_frame/v1/better.css">\n';
  // In a box inside the page there is no bar. The pages of the portal that «Tu empresa» shows there are the ones of this
  // side; a tool of a company (docs/contracts/oiksys-herramientas) knows nothing of the changes, only its words.
  if (req.headers["sec-fetch-dest"] === "iframe") {
    if (html.includes('class="ok ok-work"')) return on ? marked(html).replace("</head>", sheet + "</head>") : html;
    return onOf(req).includes("said") ? SAID.reduce((text, [now, then]) => text.replace(now, then), html) : html;
  }
  const side = sideOf(req), off = offOf(req), roles = /<select data-role>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
  if (cookie(req, TURN)) html = turned(html);
  const shown = JSON.stringify({ side, off, company: COMPANY, proposals: PROPOSALS.map(({ id, fault, name, short, where, only, note }) => ({ id, fault, name, short, where, only, note })), t: t.bar }).replaceAll("<", "\\u003c");
  const bar = `<aside class="bt-bar" aria-label="${esc(t.bar.region)}"><script type="application/json" id="bt-data">${shown}</script><select hidden data-roles>${roles}</select></aside>`;
  return marked(html).replace(/<html\b/, `<html data-bt-side="${side}"`)
    .replace(/<aside class="pr-strip"[\s\S]*?<\/aside>\n?/, "")
    .replace(/<script src="\/demo\/choices\.js"><\/script>\n?|<link rel="stylesheet" href="\/demo\/choices\.css">\n?/g, "")
    .replace("</head>", `${side === "after" ? sheet : ""}<link rel="stylesheet" href="/better/bar.css">\n<script type="module" src="/better/bar.js"></script>\n</head>`)
    .replace(/(<body\b[^>]*>)/, (start) => start + "\n" + bar);
}

/**
 * The invented ads of the agency have one platform and always all the days asked for, so the figures that mislead are not
 * seen with them. Here one client has also Google, and of another only the last seven days have come. It is the same answer
 * for both sides: what changes is how each one says it.
 */
function platforms(answer) {
  const rows = answer?.stats?.items;
  if (!Array.isArray(rows) || rows.length < 2) return answer;
  const [first, second] = rows, days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1, { from, to } = first.period, recent = Date.now() - Date.parse(to) < 4 * 864e5;
  const leads = Math.round(days(from, to) * (recent ? 1.1 : 4)), late = new Date(Date.parse(to) - 6 * 864e5).toISOString().slice(0, 10);
  rows.push({ ...first, source: "google", leads, spend: (leads * 10).toFixed(2), cpl: "10" });
  if (recent && days(from, to) > 7) { const part = 7 / days(from, to), some = Math.round(second.leads * part), spent = second.spend * part; Object.assign(second, { period: { from: late, to }, leads: some, spend: spent.toFixed(2), cpl: some ? String(spent / some) : null }); }
  return { ...answer, platforms: ["meta", "google"] };
}
// The cut list has always saved itself; it only says so once it has done it.
const SAID = [["Escribe el largo en centímetros y cuántas piezas necesitas de cada medida.", "Escribe el largo en centímetros y cuántas piezas. Se guarda sola."], ["Lista guardada en el taller.", "Guardada en el taller. Se guarda sola."]];
/**
 * The menu as if somebody had just changed it, for whoever wants to see what happens to what they were writing: the last
 * two of the menu change places, in what is seen and in what the page reads. The server and its data stay as they were.
 */
const TURN = "better-menu", LINK = /<a\b[\s\S]*?<\/a>/g;
const swapped = (nav) => { const links = nav.match(LINK) ?? []; if (links.length < 2) return nav; const [a, b] = links.slice(-2), at = nav.lastIndexOf(a, nav.lastIndexOf(b) - 1); return nav.slice(0, at) + b + nav.slice(at + a.length, nav.lastIndexOf(b)) + a + nav.slice(nav.lastIndexOf(b) + b.length); };
const turned = (html) => html.replace(/<nav class="ok-menu"[\s\S]*?<\/nav>/, swapped)
  .replace(/(<script type="application\/json" id="ok-data">)([\s\S]*?)(<\/script>)/, (all, start, text, end) => { const data = JSON.parse(text), items = data.catalogue?.[0]?.items; if (items?.length > 1) items.push(items.splice(-2, 1)[0]); return start + JSON.stringify(data).replaceAll("<", "\\u003c") + end; });
const ODD = "better-odd";
/** What is changed in an answer of the server, on both sides: the figures that mislead, only for whoever asks for them, and the menu. */
const changeOf = (req) => (COMPANY === "example" && cookie(req, ODD) && /^\/api\/sections\/paid\?/.test(req.url) ? platforms : cookie(req, TURN) && /^\/_frame\/v1\/frame\.json/.test(req.url) ? (frame) => ({ ...frame, rail: turned(frame.rail) }) : null);

/** Whom the sample is being seen as in this company: each server has its own sessions, and changing side keeps the person. */
const ROLE = "better-role-" + COMPANY, TRIED = "better-tried", roleOf = (req) => (/^[a-z_-]{1,40}$/.test(cookie(req, ROLE)) ? cookie(req, ROLE) : "admin");
/** The cookies one side gives to that person when they enter. */
const enter = (side, role) => new Promise((done) => request({ hostname: SIDES[side].hostname, port: SIDES[side].port, path: "/next/?rol=" + encodeURIComponent(role), headers: { accept: "text/html" } }, (from) => { from.resume(); done(from.headers["set-cookie"] ?? []); }).on("error", () => done([])).end());

/** The data of the beginning on both sides, for whoever comes from the guide: what they tried a moment ago would look like a part of the change. */
const again = () => Promise.all(Object.keys(SIDES).map(async (side) => {
  try {
    const cookies = (await enter(side, "admin")).map((one) => one.split(";")[0]).join("; "), at = (path) => new URL(path, SIDES[side]);
    const { csrf_token: token } = await (await fetch(at("/auth/session"), { headers: { cookie: cookies } })).json();
    await fetch(at("/demo/restart"), { method: "POST", headers: { cookie: cookies, "content-type": "application/json", "x-csrf-token": token }, body: "{}" });
  } catch { /* it opens all the same, with the data as they are */ }
}));

function pass(req, res) {
  const target = SIDES[sideOf(req)], headers = { ...req.headers };
  // What comes back is read and written again here, so it has to come as it is.
  delete headers["accept-encoding"];
  // The words that the server of a tool writes: it knows by this what is on.
  headers["x-better"] = onOf(req).join(" ");
  const up = request({ hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers }, (from) => {
    const own = { ...from.headers }, html = /^text\/html/.test(own["content-type"] ?? "") && req.method !== "HEAD";
    // Both sides answer at the same address: what has no version in its name is always asked for again.
    if (/^\/_frame\//.test(req.url) && !/[?&]v=/.test(req.url)) own["cache-control"] = "no-cache";
    const change = from.statusCode === 200 && req.method === "GET" && changeOf(req);
    const as = /^\/next\/\?(?:.*&)?rol=([a-z_-]{1,40})(?:&|$)/.exec(req.url)?.[1];
    if (as) own["set-cookie"] = [own["set-cookie"] ?? [], keep(ROLE, as)].flat();
    // Without a session on this side, or with one of before it was started again, the same person enters once more.
    if (from.statusCode === 401 && req.headers["sec-fetch-dest"] === "document" && !cookie(req, TRIED)) {
      from.resume();
      return res.writeHead(302, { "set-cookie": `${TRIED}=1; Path=/; Max-Age=5`, "cache-control": "no-store", location: `/better/go?lado=${sideOf(req) === "before" ? "antes" : "despues"}&a=${encodeURIComponent(req.url)}` }).end();
    }
    if (!html && !change) { res.writeHead(from.statusCode, own); return from.pipe(res); }
    const parts = [];
    from.on("data", (part) => parts.push(part)).on("end", () => {
      const came = Buffer.concat(parts).toString("utf8"), body = Buffer.from(change ? JSON.stringify(change(JSON.parse(came))) : dress(came, req));
      delete own["transfer-encoding"];
      res.writeHead(from.statusCode, { ...own, "cache-control": "private, no-store", "content-length": body.length }).end(body);
    });
  });
  up.on("error", () => { if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" }); res.end(t.down); });
  req.pipe(up);
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://sample"), { pathname: path, searchParams: query } = url;
  if (Object.hasOwn(FILES, path)) return res.writeHead(200, { "content-type": FILES[path][1] + "; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" }).end(await readFile(new URL(FILES[path][0], import.meta.url)));
  // From the guide to a screen, on the side that was asked for: /better/go?lado=antes&a=/next/&solo=id&nuevo, with the data of the beginning
  if (path === "/better/go") {
    if (query.has("nuevo")) await again();
    const to = query.get("a") ?? "/next/", only = query.get("solo"), side = query.get("lado") === "antes" ? "before" : "after", role = only === null ? roleOf(req) : "admin", cookies = [keep(SIDE, side), keep(ROLE, role), ...await enter(side, role)];
    if (only !== null) cookies.push(only === "figures" ? keep(ODD, "1") : `${ODD}=; Path=/; Max-Age=0`);
    if (only !== null) cookies.push(keep(OFF, only && IDS.includes(only) ? IDS.filter((id) => id !== only).join(".") : ""));
    return res.writeHead(302, { "set-cookie": cookies, "cache-control": "no-store", location: /^\/(?!\/)[^\\]*$/.test(to) ? to : "/next/" }).end();
  }
  if (path === "/muestra" || path === "/muestra/") {
    const { guide } = await import("./guide.mjs"), ports = JSON.parse(PORTS);
    // One guide for the three companies, so that the marks are in one place.
    if (COMPANY !== "example" && ports.example) return res.writeHead(302, { location: `${req.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${String(req.headers.host).split(":")[0]}:${ports.example}/muestra/`, "cache-control": "no-store" }).end();
    return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" }).end(guide({ ports }));
  }
  if (path === "/") return res.writeHead(302, { location: "/muestra/", "cache-control": "no-store" }).end();
  const picture = /^\/muestra\/([a-z0-9-]+\.(?:webp|png|jpg))$/.exec(path)?.[1];
  if (picture && PICTURES) return readFile(`${PICTURES}/${picture}`).then((body) => res.writeHead(200, { "content-type": "image/" + picture.split(".")[1].replace("jpg", "jpeg"), "cache-control": "no-cache" }).end(body), () => res.writeHead(404).end());
  pass(req, res);
}).listen(Number(PORT), HOST, () => console.log(COMPANY, PORT));
