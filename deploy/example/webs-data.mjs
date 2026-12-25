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
import { VISTA_HOST } from "../../src/webs.mjs";
import { demoOrigin } from "../demo.mjs";
import { site } from "./webs-sites.mjs";

const HOUR = 3600_000, VISTA = "/__vista/", CHANGES = "cambios";
const api = /^\/api\/webs(?:\/([a-z0-9-]+)(?:\/versions\/([a-z0-9-]+)(\/decisions)?)?)?$/;

// `ago`: hours before now. `said`: what somebody decided of that version, and when. The first web is the newest.
const WEBS = [
  { slug: "brisa-line", name: "Lanzamiento Brisa Line", project: 0, versions: [
    { label: "v1", ago: 77, note: "Primera propuesta.", said: { who: "luis", state: CHANGES, ago: 52, comment: "El precio casi no se ve y en el teléfono hay que bajar demasiado para pedir la prueba. Sube los dos, y quita la entrada de la cabecera." } },
    { label: "v2", ago: 3, note: "El precio y la prueba, arriba. En el teléfono el botón va siempre a mano." }] },
  { slug: "cita-taller", name: "Cita de taller", project: 1, versions: [
    { label: "v1", ago: 28, note: "Cita en tres pasos, con el testimonio de Elena.", said: { who: "bea", state: CHANGES, ago: 5, comment: "Falta el teléfono del taller: la mitad de la gente llama. Y el cliente quiere el horario antes que el testimonio." } }] },
  { slug: "renting-lumen", name: "Renting Lumen para empresas", project: 2, versions: [
    { label: "v1", ago: 220, note: "Con calculadora de cuota.", said: { who: "luis", state: "descartada", ago: 196, comment: "La calculadora promete cuotas que no podemos sostener. Mejor explicar qué incluye y que pidan la oferta." } },
    { label: "v2", ago: 150, note: "Sin calculadora: qué incluye y un formulario corto.", said: { who: "luis", state: "aprobada", ago: 126, comment: "Así sí. Se entiende a la primera." } }] },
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
  const at = async (hours, write) => { store.now = () => new Date(Date.now() - hours * HOUR).toISOString(); try { return await write(); } finally { store.now = clock; } };
  const askChanges = (version, who, comment, q = db) => q.run("INSERT INTO webs_decisions(actor_id,created_at,version_id,from_state,to_state,comment) VALUES($1,$2,$3,$4,$5,$6)", [who, store.now(), version.id, version.state, CHANGES, comment]);

  async function restart() {
    await db.run("TRUNCATE webs_decisions, webs_versions, webs, webs_admin_audit");
    const { revision, permissions, storage_warning_bytes } = await store.settings();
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
    const last = await lastOf(), one = (version) => ({ ...version, state: last.get(version.id) === CHANGES ? CHANGES : version.state, preview_url: version.preview_url.replace(INSTALLATION.vista + "/", origin + VISTA) });
    return { ...body, ...(body.version ? { version: one(body.version) } : {}), ...(body.versions ? { versions: body.versions.map(one) } : {}),
      ...(body.decisions ? { decisions: body.decisions.map((said) => ({ ...said, actor_name: names[said.actor_id] ?? null })) } : {}) };
  }

  /** A decision that «cambios» has something to do with: the rest is the real server's, which checks the same. */
  async function decide(req, res, slug, label) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    const cookie = transport().upstreamCookie(req.headers.cookie), path = `/api/webs/${slug}/versions/${label}`;
    const [mine, now] = await Promise.all(["/auth/session", path].map(async (at) => { const answer = await fetch(base + at, { headers: { cookie } }); return { status: answer.status, body: await answer.json().catch(() => null) }; }));
    if (mine.status !== 200 || now.status !== 200) return json(now.status === 200 ? mine.status : now.status, now.body);
    let body;
    try { body = JSON.parse(Buffer.concat(chunks)); } catch { return json(400, { error: { code: "invalid_json" } }); }
    if (!now.body.capabilities.can_decide || req.headers["x-csrf-token"] !== mine.body.csrf_token) return json(403, { error: { code: "forbidden" } });
    const { version } = now.body, state = (await lastOf()).get(version.id) === CHANGES ? CHANGES : version.state;
    if (typeof body.comment !== "string" || !body.comment.trim() || body.comment.length > 1000) return json(400, { error: { code: "invalid_request" } });
    if (body.expected_state !== state || body.state === state) return json(409, { error: { code: "state_conflict" } });
    if (body.state === CHANGES) {
      await db.tx(async (tx) => { await tx.run("UPDATE webs_versions SET state='propuesta' WHERE id=$1", [version.id]); await askChanges(version, mine.body.user.id, body.comment.trim(), tx); });
    } else {
      await store.decide(await store.get(slug), label, { ...body, expected_state: version.state }, mine.body.user);
    }
    const after = await (await fetch(base + path, { headers: { cookie } })).json(), { version: changed, decisions } = await dressed(after, demoOrigin(req));
    return json(200, { version: changed, decision: decisions.at(-1) });
  }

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
    restart,
    /** @returns {Promise<boolean>} whether it was answered here */
    async answer(req, res, url) {
      if (url.pathname.startsWith(VISTA)) return await preview(req, res, url.pathname.slice(VISTA.length)), true;
      if (!url.pathname.startsWith("/api/webs")) return false;
      const [, slug, label, decisions] = api.exec(url.pathname) ?? [], failure = req.method !== "GET" && transport().failure(req);
      // «Al guardar», in the strip of the proposal.
      if (failure === "perdido") return res.destroy(), true;
      if (["403", "409", "503"].includes(failure)) return res.writeHead(Number(failure), { "content-type": "application/json" }).end(JSON.stringify({ error: { code: { 403: "forbidden", 409: "state_conflict", 503: "webs_unavailable" }[failure] } })), true;
      if (decisions && req.method === "POST") return await decide(req, res, slug, label), true;
      return false;
    },
    /** What the real server answered, with what it lacks; and the page, which may frame the previews of this address. */
    async after(req, res, url, upstream, headers) {
      const origin = demoOrigin(req);
      if (url.pathname === "/next/webs/" && upstream.status === 200) {
        headers["content-security-policy"] = headers["content-security-policy"].replace("frame-src " + INSTALLATION.vista, `frame-src ${origin}${VISTA}`);
        return false;
      }
      if (!url.pathname.startsWith("/api/webs/") || !upstream.ok || !/json/.test(headers["content-type"] ?? "")) return false;
      res.writeHead(upstream.status, headers).end(JSON.stringify(await dressed(await upstream.json(), origin)));
      return true;
    },
    /** The page says where the previews are when it is not where the installation has them. */
    page: (text, origin) => text.replace(/(<script type="application\/json" id="ok-data">\{)/, (whole) => `${whole}"vista":${JSON.stringify(origin + VISTA.slice(0, -1))},`),
  };
}
