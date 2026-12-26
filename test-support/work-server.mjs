// The new pages with the invented data of one company, without the rest of the portal: to look at them and to test them
// while the server that will write them is being made. `node test-support/work-server.mjs agency 4501`. It checks nobody:
// it is not for an installation.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import PAGES from "../public/_frame/v1/pages.js";
import { frameLibraries } from "../src/frame-libraries.mjs";
import { writeFrame } from "../src/frame-person.mjs";
import { brandLockup } from "../src/render-frame.mjs";
import { homePage } from "../src/render-layout.mjs";
import { PEOPLE, workDemo } from "../deploy/work-demo.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)), at = (path) => join(root, path);
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'";
const id = (n) => "cl_" + String(n).padStart(26, "0");
const entry = (name, label, href, icon, about = "") => ({ id: name, label, href, icon, about });

const HOME = entry("home", "Inicio", PAGES.home, "home"), CLIENTS = entry("clients", "Clientes", PAGES.clients, "clients");
const FOOT = [entry("all", "Menú completo", "/next/todo/", "all"), entry("help", "Ayuda", PAGES.guias, "help"), entry("administration", "Administración", "/equipo/", "administration")];
export const COMPANIES = {
  agency: {
    site: { installation: { name: "Empresa Ejemplo" } }, role: "Administrador", plane: "http://plane.example.test",
    clients: ["Hotel Cala Surna", "Óptica Nortelia", "Panadería Calamiga", "Academia Trazal", "Gimnasio Ritmara"].map((name, i) => ({ id: id(i + 1), name })),
    menu: [HOME, CLIENTS, entry("studio", "Piezas", PAGES.studio, "studio"), entry("results", "Resultados", PAGES.results, "results"), entry("plan", "Plan", PAGES.plan, "plan"), entry("webs", "Webs", PAGES.webs, "webs")],
    data: { sources: ["tasks", "pieces", "reception", "signals", "notifications", "agents"], can: ["later", "approve", "clients", "tools"] },
  },
  workshop: {
    site: { installation: { name: "Taller Veta" } }, role: "Encargada", plane: null,
    clients: ["Librería Papel de Río", "Café de la Plazuela", "Hostal Las Balconadas"].map((name, i) => ({ id: id(i + 11), name })),
    menu: [HOME, CLIENTS, entry("tool:cortes", "Lista de cortes", "/m/cortes/", "tool")],
    // Nothing sends rows here. Its to-dos are kept by the portal: tests/work-installed.test.mjs has them, with the real one.
    data: { sources: [], can: ["later", "clients", "tools"] },
  },
};

/** `more`: what this one has different from its company, in `installation` and in `data`. */
export async function workServer(name, more = {}) {
  const libraries = new Map(await frameLibraries());
  const own = COMPANIES[name], company = { ...own, site: { installation: { ...own.site.installation, ...more.installation } }, data: { ...own.data, ...more.data } }, demo = workDemo({ company: name, clients: company.clients });
  const brand = async (file) => (await readFile(at(`public/_frame/v1/brand/${file}`), "utf8")).trim();
  const lockup = brandLockup({ site: company.site, mark: await brand("oiksys-mark-small.svg"), wordmark: await brand("oiksys-wordmark.svg") });
  const [me, person] = PEOPLE[name][0], pages = { [PAGES.home]: homePage };
  // What the portal keeps of «Más tarde»: only that it is kept. Its rules have their own tests (work-later.test.mjs).
  const later = new Map();
  let fails = "ok", over = false;
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost"), path = url.pathname;
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    if (url.searchParams.has("guardar")) fails = url.searchParams.get("guardar");
    // ?sesion=fin: the session has ended, and whatever is asked says so, as the BFF does; ?sesion=si, they are in again.
    if (url.searchParams.has("sesion")) over = url.searchParams.get("sesion") === "fin";
    if (over && Object.hasOwn(pages, path)) return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" }).end("<!doctype html><html lang=es><title>Entrar</title><h1>Entrar</h1></html>");
    if (over && /^\/(api|auth)\//.test(path)) return json(401, { error: "authentication_required" });
    if (path === "/") return res.writeHead(302, { location: PAGES.home }).end();
    if (Object.hasOwn(pages, path)) {
      const html = pages[path]({ site: company.site, lockup });
      const data = { schema_version: "oiksys-page.v1", person: { id: me, name: person }, plane: company.plane, workspace: "demo", catalogue: [], ...company.data };
      return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": CSP }).end(writeFrame(html, { person: { name: person, role: company.role }, menu: company.menu, foot: FOOT, search: true, data }));
    }
    if (path === "/auth/session") return json(200, { user: { id: me }, csrf_token: "example" });
    if (path === "/api/bff/v1/my-clients") return json(200, { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: true, clients: company.clients.map((own) => ({ ...own, plane_project_id: null })) });
    if (path.startsWith("/api/")) {
      let body = "";
      for await (const part of req) body += part;
      if (req.method === "POST" && fails !== "ok") {
        if (fails === "perdido") return req.socket.destroy();
        return json(Number(fails), { error: { code: { 403: "forbidden", 409: "changed", 503: "unavailable" }[fails] ?? "failed" } });
      }
      if (path === "/api/work/v1/later") return json(200, { schema_version: "oiksys-work.v1", items: [...later.values()] });
      const [, source, item] = /^\/api\/work\/v1\/([\w-]+)\/([^/]+)\/later$/.exec(path) ?? [];
      if (source && req.method === "POST") {
        const one = { source, id: decodeURIComponent(item), until: JSON.parse(body).until };
        one.until ? later.set(source + ":" + one.id, one) : later.delete(source + ":" + one.id);
        return json(200, { schema_version: "oiksys-work.v1", id: one.id, revision: null });
      }
      const answer = demo.answer(req.method, url, body ? JSON.parse(body) : undefined);
      return answer ? json(...answer) : json(404, { error: { code: "not_found" } });
    }
    // The build puts here the noun of the installation (src/build.mjs); this server has none.
    if (path === "/src/installation.mjs") return res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-cache" }).end("export const CLIENT_NOUN = null;");
    const file = normalize(path), place = at("public" + file);
    const found = libraries.get(file.replace("/_frame/v1/", "")) ?? await readFile(place).catch(() => null);
    return found ? res.writeHead(200, { "content-type": TYPES[extname(place)] ?? "application/octet-stream", "cache-control": "no-cache", "content-security-policy": CSP }).end(found) : json(404, { error: { code: "not_found" } });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name = "agency", port = "4501"] = process.argv.slice(2);
  (await workServer(name)).listen(Number(port), "0.0.0.0", () => console.log(`${name}: http://127.0.0.1:${port}/`));
}
