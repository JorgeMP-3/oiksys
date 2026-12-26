// Invented clinic, written only from docs/contracts. Used to review the installer.
import { createServer } from "node:http";
import { createPublicKey, verify } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { page } from "./page.mjs";
const app = process.env.OIKSYS_APPLICATION, issuer = process.env.OIKSYS_ORIGIN;
const jwk = JSON.parse(readFileSync("/run/identity.jwk", "utf8")), key = createPublicKey({ key: jwk, format: "jwk" });
const bearer = "Bearer " + readFileSync("/run/secrets/service", "utf8");
const file = "/data/citas.json", load = () => existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const json = part => JSON.parse(Buffer.from(part, "base64url"));
const ask = async (path, headers) => { const r = await fetch("http://proxy:8081/internal/" + path, { headers, signal: AbortSignal.timeout(2000) }); return { status: r.status, body: await r.json().catch(() => null) }; };
async function who(token) {
  const [h, c, s] = (token ?? "").split("."), head = json(h), pass = json(c), now = Date.now() / 1000;
  if (head.alg !== "RS256" || head.typ !== "oiksys.identity.v1+jwt" || head.kid !== jwk.kid || pass.aud !== app || pass.iss !== issuer
    || pass.member_type !== "team" || pass.exp <= now || !verify("RSA-SHA256", Buffer.from(h + "." + c), key, Buffer.from(s, "base64url"))) throw Error("pass");
  const me = await ask("identity/v1/me", { "X-Oiksys-Identity": token });
  if (me.status !== 200 || me.body.user.id !== pass.sub) throw Error("me " + me.status);
  return me.body;
}
const can = async (person, action, client) => (await ask("permisos/v1/comprobar?" + new URLSearchParams({ persona: person, app, accion: action, cliente: client }), { authorization: bearer })).body?.permitido === true;
createServer(async (q, r) => {
  const send = (status, body) => r.writeHead(status, { "content-type": "application/json", "set-cookie": "cita=1", "x-oiksys-test": "1" }).end(JSON.stringify(body));
  try {
    const path = q.url.split("?")[0];
    if (path === "/api/citas/salud" && q.method === "GET") return send(200, { ok: true });
    const me = await who(q.headers["x-oiksys-identity"]);
    if (path === "/citas/") return r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
    if (path === "/api/citas/v1/cabeceras") return send(200, Object.keys(q.headers).sort());
    if (path === "/api/citas/v1/lento") return;
    if (path === "/api/citas/v1/cae") process.exit(1);
    if (path !== "/api/citas/v1/lista") return send(404, {});
    const mine = [];
    for (const { id } of me.clientes) if (await can(me.user.id, "leer", id)) mine.push(id);
    if (q.method === "GET") return send(200, { clientes: mine, citas: load().filter(c => mine.includes(c.cliente)) });
    let text = ""; for await (const part of q) text += part;
    const { cliente, texto } = JSON.parse(text);
    if (!await can(me.user.id, "confirmar", cliente)) return send(403, { error: "sin permiso para ese cliente" });
    writeFileSync(file, JSON.stringify([...load(), { cliente, texto }]));
    send(200, { ok: true });
  } catch (error) { send(503, { error: error.message }); }
}).listen(8080);
