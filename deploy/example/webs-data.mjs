// Webs in the example company (docs/contracts/nexo-webs-v1.md): four invented websites with their versions. Everything
// under /api/webs is answered by the real server, with its rules and its database.
//
// Only the previews are different: in a company they have an address of their own; here, this same one under /__vista/, in
// a box that has neither the cookies nor the origin of the portal.
import { request as httpRequest } from "node:http";
import { gzipSync } from "node:zlib";
import { INSTALLATION } from "../../src/installation.mjs";
import { VISTA_HOST } from "../../src/webs.mjs";
import { tar } from "../../test-support/tar.mjs";
import { demoOrigin } from "../demo.mjs";
import { site } from "./webs-sites.mjs";

const HOUR = 3600_000, VISTA = "/__vista";

// `ago`: hours before now. `said`: what somebody decided of that version, and when. The first web is the newest.
const WEBS = [
  { slug: "escapada-salina", name: "Escapada Salina", project: 0, versions: [
    { label: "v1", ago: 77, note: "Primera propuesta con el fin de semana día a día.", said: { who: "luis", state: "descartada", ago: 52, comment: "En el móvil cuesta encontrar cómo reservar. Pon las fechas y el precio arriba." } },
    { label: "v2", ago: 3, note: "La reserva y el precio ya se ven en portada." }] },
  { slug: "citas", name: "Citas de la óptica", project: 1, versions: [
    { label: "v1", ago: 28, note: "Horarios y testimonio de Elena.", said: { who: "bea", state: "descartada", ago: 5, comment: "Pon los horarios antes del testimonio y añade un teléfono para pedir cita." } }] },
  { slug: "desayunos", name: "Desayunos de equipo", project: 2, versions: [
    { label: "v1", ago: 220, note: "Con calculadora de desayunos.", said: { who: "luis", state: "descartada", ago: 196, comment: "El precio depende del pedido. Mejor explicar qué incluye cada desayuno y cómo pedirlo." } },
    { label: "v2", ago: 150, note: "Hemos sustituido el cálculo por el contenido de cada caja.", said: { who: "luis", state: "aprobada", ago: 126, comment: "Así sí. Se entiende a la primera." } }] },
  { slug: "empresa-ejemplo", name: "Nuestra web", project: null, versions: [] },
];
// Estudio prepares and Gerencia and Cuentas decide, besides whoever administers.
const RULES = { create: ["workspace_admin", "studio"], publish: ["workspace_admin", "studio"], decide: ["workspace_admin", "management", "accounts"] };

const pack = (files) => gzipSync(tar(Object.entries(files).map(([name, data]) => ({ name, data }))));

/**
 * @param {{ server: object, base: string, ids: Record<string, string>, projects: { id: string }[], owner: string }} o
 */
export async function websDemo({ server, base, ids, projects, owner }) {
  const { websStore: store } = server, boss = { id: owner, is_owner: true, is_guest: false }, clock = store.now;
  // What happened days ago is written with its date: the real store asks its clock.
  const at = async (hours, write) => { store.now = () => new Date(Date.now() - hours * HOUR).toISOString(); try { return await write(); } finally { store.now = clock; } };

  const { revision, permissions, storage_warning_bytes } = structuredClone(await store.settings());
  for (const [action, roles] of Object.entries(RULES)) permissions[action] = { all_internal: false, roles, user_ids: [] };
  await at(400, () => store.configure({ expected_revision: revision, permissions, storage_warning_bytes, comment: "Estudio las prepara. Deciden Gerencia y Cuentas." }, boss));
  for (const web of WEBS.toReversed()) {
    const { publish_token } = await at((web.versions[0]?.ago ?? 30) + 1, () => store.create({ slug: web.slug, name: web.name, project_id: projects[web.project]?.id ?? null, source: { type: "upload" } }, { ...boss, id: ids.marta }));
    for (const { label, ago, note, said } of web.versions) {
      const sent = await at(ago, () => fetch(`${base}/api/webs/${web.slug}/ingest?${new URLSearchParams({ label, source_type: "upload", source_ref: note })}`, { method: "POST",
        headers: { authorization: "Bearer " + publish_token, "content-type": "application/gzip" }, body: pack(site(web.slug, label)) }));
      if (sent.status !== 201) throw new Error(`the example web ${web.slug} ${label}: ${sent.status}`);
      if (said) await at(said.ago, async () => store.decide(await store.get(web.slug), label, { state: said.state, comment: said.comment, expected_state: "propuesta" }, { ...boss, id: ids[said.who] }));
    }
  }

  // The preview, from the real server and with its policy, plus the box: no origin, no cookies and no way out of it.
  async function preview(req, res, path) {
    const { hostname, port } = new URL(base);
    const from = await new Promise((answer, fail) => { httpRequest({ hostname, port, path, method: req.method, headers: { host: VISTA_HOST } }, answer).on("error", fail).end(); });
    const headers = { ...from.headers }, policy = headers["content-security-policy"], chunks = [];
    if (policy) headers["content-security-policy"] = policy.replace(INSTALLATION.origin, "'self'") + "; sandbox allow-scripts allow-popups";
    for await (const chunk of from) chunks.push(chunk);
    // A web is built for the root of its host: what its pages ask for from there is under this path.
    const root = path.split("/").slice(0, 3).join("/") + "/", body = Buffer.concat(chunks);
    if (!/^text\/html/.test(headers["content-type"]) || req.method === "HEAD") return res.writeHead(from.statusCode, headers).end(body);
    delete headers["content-length"];
    res.writeHead(from.statusCode, headers).end(body.toString("utf8").replaceAll(`="${root}`, `="${VISTA}${root}`));
  }

  return {
    /** @returns {Promise<boolean>} whether it was answered here */
    async answer(req, res, url) {
      if (!url.pathname.startsWith(VISTA + "/")) return false;
      await preview(req, res, url.pathname.slice(VISTA.length));
      return true;
    },
    /** The answers of the real server, with the previews at this address; and the page, which may frame them. */
    async after(req, res, url, upstream, headers) {
      const own = demoOrigin(req) + VISTA;
      if (/^\/next\/webs\/(?:index\.html)?$/.test(url.pathname) && upstream.status === 200) headers["content-security-policy"] = headers["content-security-policy"].replace("frame-src " + INSTALLATION.vista, `frame-src ${own}/`);
      if (!url.pathname.startsWith("/api/webs/") || !/json/.test(headers["content-type"] ?? "")) return false;
      res.writeHead(upstream.status, headers).end((await upstream.text()).replaceAll(INSTALLATION.vista + "/", own + "/"));
      return true;
    },
    /** The page says where the previews are when it is not where the installation has them. */
    page: (text, origin) => !text.includes("data-ok-webs") ? text : text.replace(/(<script type="application\/json" id="ok-data">\{)/, (whole) => `${whole}"vista":${JSON.stringify(origin + VISTA).replaceAll("<", "\\u003c")},`),
  };
}
