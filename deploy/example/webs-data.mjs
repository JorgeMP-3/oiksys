// Webs in the example company (docs/contracts/nexo-webs-v1.md): four invented websites with their versions, and what the
// real server does not do yet. The rest of /api/webs is the real one, with its rules and its database.
//
// What is answered here and not there:
//   · «cambios», a third decision beside «aprobada» and «descartada». It is kept as one more decision of the version, whose
//     state stays «propuesta» for the real server, and it is written over the answers.
//   · `actor_name`: who decided. The real answer only has an identifier.
//   · The previews: in a company they have an address of their own; here, this same one under /__vista/, in a box that
//     has neither the cookies nor the origin of the portal.
import { request as httpRequest } from "node:http";
import { gzipSync } from "node:zlib";
import { INSTALLATION } from "../../src/installation.mjs";
import { OAuthError } from "../../src/oauth-client.mjs";
import { VISTA_HOST } from "../../src/webs.mjs";
import { onWorkday } from "../calendar.mjs";
import { demoOrigin } from "../demo.mjs";
import { site } from "./webs-sites.mjs";

const HOUR = 3600_000, VISTA = "/__vista/", CHANGES = "cambios";

// `ago`: hours before now. `said`: what somebody decided of that version, and when. The first web is the newest.
const WEBS = [
  { slug: "escapada-salina", name: "Escapada Salina", project: 0, versions: [
    { label: "v1", ago: 77, note: "Primera propuesta con el fin de semana día a día.", said: { who: "luis", state: CHANGES, ago: 52, comment: "En el móvil cuesta encontrar cómo reservar. Pon las fechas y el precio arriba." } },
    { label: "v2", ago: 3, note: "La reserva y el precio ya se ven en portada." }] },
  { slug: "citas", name: "Citas de la óptica", project: 1, versions: [
    { label: "v1", ago: 28, note: "Horarios y testimonio de Elena.", said: { who: "bea", state: CHANGES, ago: 5, comment: "Pon los horarios antes del testimonio y añade un teléfono para pedir cita." } }] },
  { slug: "desayunos", name: "Desayunos de equipo", project: 2, versions: [
    { label: "v1", ago: 220, note: "Con calculadora de desayunos.", said: { who: "luis", state: "descartada", ago: 196, comment: "El precio depende del pedido. Mejor explicar qué incluye cada desayuno y cómo pedirlo." } },
    { label: "v2", ago: 150, note: "Hemos sustituido el cálculo por el contenido de cada caja.", said: { who: "luis", state: "aprobada", ago: 126, comment: "Así sí. Se entiende a la primera." } }] },
  { slug: "empresa-ejemplo", name: "Nuestra web", project: null, versions: [] },
];
// Estudio prepares and Gerencia and Cuentas decide, besides whoever administers.
const RULES = { create: ["workspace_admin", "studio"], publish: ["workspace_admin", "studio"], decide: ["workspace_admin", "management", "accounts"] };

/** A tar.gz as `tar --format=ustar -czf` writes it, from { name: contents }. */
export function pack(files) {
  const blocks = [];
  for (const [name, data] of Object.entries(files)) {
    const bytes = Buffer.from(data), h = Buffer.alloc(512), octal = (n, at, size) => h.write(n.toString(8).padStart(size - 1, "0") + "\0", at);
    h.write(name, 0, 100); octal(0o644, 100, 8); octal(0, 108, 8); octal(0, 116, 8); octal(bytes.length, 124, 12); octal(0, 136, 12); h.fill(32, 148, 156); h.write("0", 156); h.write("ustar\0" + "00", 257);
    h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, bytes, Buffer.alloc((512 - bytes.length % 512) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

/**
 * @param {{ server: object, base: string, transport: () => object, ids: Record<string, string>, names: Record<string, string>, projects: { id: string }[], owner: string }} o
 */
export async function websDemo({ server, base, transport, ids, names, projects, owner }) {
  const { db, websStore: store } = server, boss = { id: owner, is_owner: true, is_guest: false }, clock = store.now;
  // What happened days ago is written with its date: the real store asks its clock.
  const at = async (hours, write) => { store.now = () => new Date(onWorkday(Date.now() - hours * HOUR)).toISOString(); try { return await write(); } finally { store.now = clock; } };
  const askChanges = (version, who, comment, q = db) => q.run("INSERT INTO webs_decisions(actor_id,created_at,version_id,from_state,to_state,comment) VALUES($1,$2,$3,$4,$5,$6)", [who, store.now(), version.id, version.state, CHANGES, comment]);

  // A key of publication does what whoever made it may do now, and the server knows their projects from their last visit.
  await db.run(`INSERT INTO identities (user_id, name, is_guest, plane_role, plane_projects) VALUES ($1,$2,false,15,$3)
    ON CONFLICT (user_id) DO UPDATE SET plane_role=excluded.plane_role, plane_projects=excluded.plane_projects`, [ids.marta, names[ids.marta], JSON.stringify(projects.map(one => one.id))]);
  const initial = await store.settings();
  async function restart() {
    await db.run("TRUNCATE webs_decisions, webs_versions, webs, webs_admin_audit");
    const { revision } = await store.settings(), { permissions, storage_warning_bytes } = structuredClone(initial);
    for (const [action, roles] of Object.entries(RULES)) permissions[action] = { all_internal: false, roles, user_ids: [] };
    await at(400, () => store.configure({ expected_revision: revision, permissions, storage_warning_bytes, comment: "Estudio las prepara. Deciden Gerencia y Cuentas." }, boss));
    for (const web of WEBS.toReversed()) {
      const { publish_token } = await at((web.versions[0]?.ago ?? 30) + 1, () => store.create({ slug: web.slug, name: web.name, project_id: projects[web.project]?.id ?? null, source: { type: "upload" } }, { ...boss, id: ids.marta }));
      for (const { label, ago, note, said } of web.versions) {
        const sent = await at(ago, () => fetch(`${base}/api/webs/${web.slug}/ingest?${new URLSearchParams({ label, source_type: "upload", source_ref: note })}`, { method: "POST",
          headers: { authorization: "Bearer " + publish_token, "content-type": "application/gzip" }, body: pack(site(web.slug, label)) }));
        if (sent.status !== 201) throw new Error(`the example web ${web.slug} ${label}: ${sent.status}`);
        const { version } = await sent.json(), who = said && ids[said.who];
        if (said?.state === CHANGES) await at(said.ago, () => askChanges(version, who, said.comment));
        else if (said) await at(said.ago, async () => store.decide(await store.get(web.slug), label, { state: said.state, comment: said.comment, expected_state: "propuesta" }, { ...boss, id: who }));
      }
    }
  }
  await restart();

  // Whose last word is «cambios» is waiting for another version.
  const lastOf = async () => new Map((await db.query("SELECT DISTINCT ON (version_id) version_id, to_state FROM webs_decisions ORDER BY version_id, id DESC")).map((row) => [row.version_id, row.to_state]));
  async function dressed(body, origin) {
    if (!body.version && !body.versions) return body;
    const named = (said) => ({ ...said, actor_name: names[said.actor_id] ?? null });
    const last = await lastOf(), one = (version) => ({ ...version, state: last.get(version.id) === CHANGES ? CHANGES : version.state, preview_url: version.preview_url.replace(INSTALLATION.vista + "/", origin + VISTA) });
    return { ...body, ...(body.version ? { version: one(body.version) } : {}), ...(body.versions ? { versions: body.versions.map(one) } : {}),
      ...(body.decision ? { decision: named(body.decision) } : {}), ...(body.decisions ? { decisions: body.decisions.map(named) } : {}) };
  }

  // Only this example store understands a third decision. Let every write take the usual route through the BFF
  // (origin, session, CSRF, size, JSON, access to the project). Serialize the check of the extra state with the write.
  const realDecision = store.decide.bind(store);
  async function decision(web, label, body, user) {
    await store.require("decide", user);
    if (!body || typeof body !== "object" || Object.keys(body).some((key) => !["state", "comment", "expected_state"].includes(key))
      || typeof body.comment !== "string" || !body.comment.trim() || body.comment.length > 1000)
      throw new OAuthError(400, "invalid_request");
    const version = await store.version(web, label), last = (await store.decisions(version)).at(-1);
    const state = last?.to_state === CHANGES ? CHANGES : version.state;
    if (body.expected_state !== state || body.state === state) throw new OAuthError(409, "state_conflict");
    if (body.state !== CHANGES) return realDecision(web, label, { ...body, expected_state: version.state }, user);
    await db.tx(async (tx) => {
      await tx.run("UPDATE webs_versions SET state='propuesta' WHERE id=$1", [version.id]);
      await askChanges(version, user.id, body.comment.trim(), tx);
    });
    return { version, decision: (await store.decisions(version)).at(-1) };
  }
  let pending = Promise.resolve(), resetting;
  store.decide = (...args) => {
    const next = pending.then(() => decision(...args));
    pending = next.catch(() => {});
    return next;
  };

  // The preview, from the real server and with its policy, plus the box: no origin, no cookies and no way out of it.
  const preview = (req, res, path) => new Promise((done) => {
    const { hostname, port } = new URL(base);
    httpRequest({ hostname, port, path: "/" + path, method: req.method, headers: { host: VISTA_HOST } }, (from) => {
      const headers = { ...from.headers };
      if (headers["content-security-policy"]) headers["content-security-policy"] = headers["content-security-policy"].replace(INSTALLATION.origin, "'self'") + "; sandbox allow-scripts allow-popups";
      res.writeHead(from.statusCode, headers);
      from.pipe(res).on("finish", done);
    }).on("error", () => { res.writeHead(502).end(); done(); }).end();
  });

  return {
    restart() { return resetting ??= restart().finally(() => { resetting = null; }); },
    /** @returns {Promise<boolean>} whether it was answered here */
    async answer(req, res, url) {
      if (resetting && (url.pathname.startsWith(VISTA) || url.pathname.startsWith("/api/webs"))) await resetting;
      if (url.pathname.startsWith(VISTA)) return await preview(req, res, url.pathname.slice(VISTA.length)), true;
      if (!url.pathname.startsWith("/api/webs")) return false;
      const failure = req.method !== "GET" && transport().failure(req);
      // «Al guardar», in the strip of the proposal.
      if (failure === "perdido") return res.destroy(), true;
      if (["403", "409", "503"].includes(failure)) return res.writeHead(Number(failure), { "content-type": "application/json" }).end(JSON.stringify({ error: { code: { 403: "forbidden", 409: "state_conflict", 503: "webs_unavailable" }[failure] } })), true;
      return false;
    },
    /** What the real server answered, with what it lacks; and the page, which may frame the previews of this address. */
    async after(req, res, url, upstream, headers) {
      const origin = demoOrigin(req);
      if (/^\/next\/webs\/(?:index\.html)?$/.test(url.pathname) && upstream.status === 200) {
        headers["content-security-policy"] = headers["content-security-policy"].replace("frame-src " + INSTALLATION.vista, `frame-src ${origin}${VISTA}`);
        return false;
      }
      if (!url.pathname.startsWith("/api/webs/") || !upstream.ok || !/json/.test(headers["content-type"] ?? "")) return false;
      res.writeHead(upstream.status, headers).end(JSON.stringify(await dressed(await upstream.json(), origin)));
      return true;
    },
    /** The page says where the previews are when it is not where the installation has them. */
    page: (text, origin) => !text.includes("data-ok-webs") ? text : text.replace(/(<script type="application\/json" id="ok-data">\{)/, (whole) => `${whole}"vista":${JSON.stringify(origin + VISTA.slice(0, -1)).replaceAll("<", "\\u003c")},`),
  };
}
