// Disposable installation drill. Never echo headers, passes or service responses.
import { createServer } from "node:http";
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const app = process.env.OIKSYS_APPLICATION;
const jwk = JSON.parse(readFileSync("/run/identity.jwk"));
const publicKey = createPublicKey({ format: "jwk", key: jwk });
const authorization = "Bearer " + readFileSync("/run/secrets/service", "utf8");
const db = new DatabaseSync("/data/cuts.db");
db.exec("CREATE TABLE IF NOT EXISTS cuts (client TEXT, created INTEGER)");
const count = db.prepare("SELECT count(*) AS n FROM cuts WHERE client=?");
const record = db.prepare("INSERT INTO cuts VALUES (?,?)");
const decode = part => JSON.parse(Buffer.from(part, "base64url"));

async function lookup(path, headers) {
  const response = await fetch("http://proxy:8081/internal/" + path, { headers, signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw Error();
  return response.json();
}

async function identity(token) {
  const parts = token.split(".");
  const [header, claims, signature] = parts;
  const { alg, kid, typ } = decode(header);
  if (parts.length !== 3 || alg !== "RS256" || kid !== jwk.kid || typ !== "oiksys.identity.v1+jwt"
    || !verify("RSA-SHA256", Buffer.from(header + "." + claims), publicKey, Buffer.from(signature, "base64url"))) throw Error();
  const pass = decode(claims), now = Math.floor(Date.now() / 1000);
  if (pass.aud !== app || pass.iss !== process.env.OIKSYS_ORIGIN || pass.member_type !== "team"
    || !(pass.iat === pass.nbf && pass.nbf <= now && now < pass.exp && pass.exp - pass.iat <= 15)) throw Error();
  const me = await lookup("identity/v1/me", { "X-Oiksys-Identity": token });
  if (me.user.id !== pass.sub || me.user.member_type !== "team") throw Error();
  return me;
}

async function allowed(person, client, action) {
  const query = new URLSearchParams({ persona: person, app, accion: action, cliente: client });
  return (await lookup("permisos/v1/comprobar?" + query, { authorization })).permitido === true;
}

createServer(async ({ url, method, headers }, res) => {
  try {
    if (Object.keys(headers).some(h => !["host", "connection", "accept", "content-type", "content-length",
      "transfer-encoding", "accept-encoding", "user-agent", "x-oiksys-identity"].includes(h))) throw Error();
    const token = headers["x-oiksys-identity"];
    if (url === "/api/cortes/salud" && method === "GET" && token === undefined) return res.writeHead(200).end();
    const me = await identity(token);
    if (url === "/api/cortes/slow") return;
    if (url === "/api/cortes/broken") return res.writeHead(500).end();
    if (url === "/cortes/") return res.writeHead(200, { "content-type": "text/html", "set-cookie": "cuts=1", "x-cuts": "1" }).end(readFileSync("index.html"));
    if (!["/api/cortes/v1/lista", "/api/cortes/v1/inicio"].includes(url)) return res.writeHead(404).end();
    const results = [];
    db.prepare("DELETE FROM cuts WHERE created < ?").run(Date.now() - 30 * 86400000);
    for (const { id, nombre } of me.clientes) {
      if (!await allowed(me.user.id, id, "leer")) continue;
      if (method === "POST") {
        if (!await allowed(me.user.id, id, "editar")) return res.writeHead(403).end();
        record.run(id, Date.now());
      }
      results.push({ id, name: nombre, cuts: count.get(id).n });
    }
    // What Inicio reads of it, with the names that the portal puts to each client.
    const home = { schema_version: "oiksys-work.v1", items: results.map(({ id, cuts }) => ({ id, title: cuts + " cortes", client: { id } })) };
    res.writeHead(200, { "content-type": "application/json", "x-cuts": "1" }).end(JSON.stringify(url.endsWith("inicio") ? home : results));
  } catch {
    res.writeHead(503).end();
  }
}).listen(8080);
