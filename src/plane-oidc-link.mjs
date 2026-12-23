// Vínculo del login de OikSys con la persona de Plane (oidc-link.v1, Plane-v2 docs/contracts/oidc-link-v1.md; L3 de
// #506). El BFF es el único que lo escribe, de forma explícita y nunca por correo: al enlazar o adoptar a una persona
// lo crea en Plane, y al retirar su login o darla de baja lo retira. Solo por el canal TLS de Equipo
// (OIKSYS_BFF_PLANE_LINK_URL, TLS 1.3, la CA privada del canal y SAN IP), con el principal oiksys-bff-oidc-link y su
// token, que se relee del fichero en cada petición (rotación sin reiniciar).
//
// El `sub` de Authentik es el UUID de la persona en los dos clientes (`sub_mode="user_uuid"`), así que el subject
// del vínculo de Plane es el del login de OikSys App; el issuer, en cambio, es el del cliente oiksys-plane.
import { request as httpsRequest } from "node:https";
import { INSTALLATION } from "./installation.mjs";

export const PRINCIPAL = "oiksys-bff-oidc-link";
export const SCHEMA = "oidc-link.v1";
export const PLANE_ISSUER = INSTALLATION.planeLoginIssuer;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SUBJECT = /^[\x20-\x7e]{1,255}$/;
const MAX_BODY = 1 << 20;

export class PlaneLinkError extends Error {
  constructor(code, status = null) { super(code); this.code = code; this.status = status; }
}

export const validLink = link => Boolean(link) && typeof link.subject === "string" && SUBJECT.test(link.subject)
  && link.subject.trim() !== "" && typeof link.plane_user_id === "string" && UUID.test(link.plane_user_id);

export class PlaneOidcLink {
  // `token()`: devuelve el token (lo relee de su fichero). `requestImpl`: node:https request, sustituible en tests.
  constructor({ url, workspace, issuer = PLANE_ISSUER, ca, token, requestImpl = httpsRequest, timeoutMs = 15_000 }) {
    const base = new URL(url);
    if (base.protocol !== "https:" || base.pathname !== "/" || base.search || base.username) throw new Error("URL de Plane inválida");
    if (typeof workspace !== "string" || !/^[\w-]+$/.test(workspace)) throw new Error("Workspace de Plane inválido");
    if (typeof issuer !== "string" || !/^https:\/\/[^/]+\/.*\/$/.test(issuer)) throw new Error("Issuer de Plane inválido: https y con barra final");
    if (!ca || typeof token !== "function") throw new Error("Falta la CA o el token del canal de Plane");
    Object.assign(this, { base, workspace, issuer, ca, token, requestImpl, timeoutMs });
  }

  async call(method, body) {
    const token = String(await this.token()).trim();
    if (!token || /[\r\n]/.test(token)) throw new PlaneLinkError("token_unavailable");
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    return new Promise((resolve, reject) => {
      const req = this.requestImpl({
        protocol: "https:", hostname: this.base.hostname, port: this.base.port || 443, method,
        path: `/api/v1/workspaces/${this.workspace}/oidc-links/`,
        // Solo la CA del canal; el nombre se comprueba contra la SAN (IP) del certificado. Sin agente compartido.
        ca: this.ca, minVersion: "TLSv1.3", rejectUnauthorized: true, agent: false,
        headers: { accept: "application/json", "x-service-principal": PRINCIPAL, "x-service-token": token,
          ...(payload ? { "content-type": "application/json", "content-length": payload.length } : {}) }
      }, res => {
        const chunks = []; let size = 0;
        res.on("data", chunk => {
          size += chunk.length;
          if (size > MAX_BODY) { req.destroy(new PlaneLinkError("response_too_large")); return; }
          chunks.push(chunk);
        });
        res.on("end", () => {
          let value = null;
          try { value = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* sin JSON */ }
          if (!value || typeof value !== "object" || value.schema !== SCHEMA) return reject(new PlaneLinkError("invalid_response", res.statusCode));
          resolve({ status: res.statusCode, body: value });
        });
        res.on("error", reject);
      });
      req.setTimeout(this.timeoutMs, () => req.destroy(new PlaneLinkError("timeout")));
      req.on("error", error => reject(error instanceof PlaneLinkError ? error : new PlaneLinkError("unreachable")));
      req.end(payload ?? undefined);
    });
  }

  // Crear: 201 created, 200 exists. Lo demás (409 subject_bound/user_bound, 404, 422…) es un error con su código.
  async create(link) {
    if (!validLink(link)) throw new PlaneLinkError("invalid_link");
    const { status, body } = await this.call("POST", { issuer: this.issuer, subject: link.subject, plane_user_id: link.plane_user_id });
    if ((status === 201 && body.status === "created") || (status === 200 && body.status === "exists")) return body.status;
    throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
  }

  // Retirar: 200 deleted o absent (idempotente). 409 link_mismatch: el subject es de otra persona; no se toca.
  async remove(link) {
    if (!validLink(link)) throw new PlaneLinkError("invalid_link");
    const { status, body } = await this.call("DELETE", { issuer: this.issuer, subject: link.subject, plane_user_id: link.plane_user_id });
    if (status === 200 && ["deleted", "absent"].includes(body.status)) return body.status;
    throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
  }

  // Todos los vínculos del issuer de Plane en el workspace, para comparar antes y después del relleno.
  async list() {
    const { status, body } = await this.call("GET");
    if (status !== 200 || body.issuer !== this.issuer || !Array.isArray(body.links) || !body.links.every(validLink)) {
      throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
    }
    return body.links.map(({ subject, plane_user_id, created_at, eligible, link_id }) => ({ subject, plane_user_id, created_at, eligible,
      ...(link_id !== undefined ? { link_id } : {}) }));
  }
}

// El vínculo que Plane debería tener para cada persona del mapa: activa, con UUID de Plane y con su login del
// issuer de OikSys App. Una persona sin Plane (creada sin cuenta) o desactivada no tiene vínculo en Plane.
export function wanted(rows, appIssuer) {
  const links = new Map();
  for (const row of rows) {
    if (row.status !== "active" || !row.plane_user_id || row.issuer !== appIssuer) continue;
    const link = { subject: row.subject, plane_user_id: row.plane_user_id };
    if (validLink(link)) links.set(row.id, link);
  }
  return links;
}

const same = (a, b) => a?.subject === b?.subject && a?.plane_user_id === b?.plane_user_id;

// Lo que hay que hacer en Plane tras un cambio del mapa, para las personas tocadas: retirar lo que ya no debe
// estar y crear lo que debe. Primero los retiros: así un cambio de subject de la misma persona no da user_bound.
export function diff(before, after) {
  const ops = [];
  for (const [id, link] of before) if (!same(link, after.get(id))) ops.push({ op: "remove", user_id: id, link });
  for (const [id, link] of after) if (!same(link, before.get(id))) ops.push({ op: "create", user_id: id, link });
  return ops;
}

// Aplica las operaciones una a una; un fallo no para las demás. Devuelve el resultado de cada una, sin el token.
export async function apply(client, ops) {
  const results = [];
  for (const { op, user_id, link } of ops) {
    try { results.push({ op, user_id, ok: true, result: await client[op](link) }); }
    catch (error) { results.push({ op, user_id, ok: false, error: error instanceof PlaneLinkError ? error.code : "unexpected" }); }
  }
  return results;
}
