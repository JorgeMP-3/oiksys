// Link of the OikSys login with the person in Plane (oidc-link.v1, a contract of Plane-v2; #506). The BFF is the only
// one that writes it, explicitly and never by address: when a person is linked or adopted it creates it in Plane, and
// when their login is withdrawn or they are removed it withdraws it. Only through Equipo's TLS channel
// (OIKSYS_BFF_PLANE_LINK_URL, TLS 1.3, the private CA of the channel and an IP SAN), with the principal
// oiksys-bff-oidc-link and its token, which is read again from the file on each request (rotation without a restart).
// Authentik's `sub` is the UUID of the person in both clients (`sub_mode="user_uuid"`), so the subject of the Plane
// link is that of the OikSys login; the issuer, instead, is that of the client oiksys-plane.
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
  // `token()`: returns the token (it reads it again from its file). `requestImpl`: node:https request, replaceable in
  // tests.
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
        // Only the CA of the channel; the name is checked against the SAN (IP) of the certificate. No shared agent.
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

  // Create: 201 created, 200 exists. Anything else (409 subject_bound/user_bound, 404, 422…) is an error with its code.
  async create(link) {
    if (!validLink(link)) throw new PlaneLinkError("invalid_link");
    const { status, body } = await this.call("POST", { issuer: this.issuer, subject: link.subject, plane_user_id: link.plane_user_id });
    if ((status === 201 && body.status === "created") || (status === 200 && body.status === "exists")) return body.status;
    throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
  }

  // Withdraw: 200 deleted or absent (idempotent). 409 link_mismatch: the subject belongs to another person; it is not
  // touched.
  async remove(link) {
    if (!validLink(link)) throw new PlaneLinkError("invalid_link");
    const { status, body } = await this.call("DELETE", { issuer: this.issuer, subject: link.subject, plane_user_id: link.plane_user_id });
    if (status === 200 && ["deleted", "absent"].includes(body.status)) return body.status;
    throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
  }

  // Every link of Plane's issuer in the workspace, to compare before and after filling in.
  async list() {
    const { status, body } = await this.call("GET");
    if (status !== 200 || body.issuer !== this.issuer || !Array.isArray(body.links) || !body.links.every(validLink)) {
      throw new PlaneLinkError(typeof body.error === "string" ? body.error : "unexpected_response", status);
    }
    return body.links.map(({ subject, plane_user_id, created_at, eligible, link_id }) => ({ subject, plane_user_id, created_at, eligible,
      ...(link_id !== undefined ? { link_id } : {}) }));
  }
}

// The link that Plane should have for each person of the map: active, with a Plane UUID and with their login of the
// OikSys issuer. A person with no Plane (created without an account) or deactivated has no link in Plane.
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

// What has to be done in Plane after a change of the map, for the people touched: withdraw what must no longer be there
// and create what must. First the withdrawals: so a change of subject of the same person does not give user_bound.
export function diff(before, after) {
  const ops = [];
  for (const [id, link] of before) if (!same(link, after.get(id))) ops.push({ op: "remove", user_id: id, link });
  for (const [id, link] of after) if (!same(link, before.get(id))) ops.push({ op: "create", user_id: id, link });
  return ops;
}

// Applies the operations one by one; a failure does not stop the others. Returns the result of each one, without the
// token.
export async function apply(client, ops) {
  const results = [];
  for (const { op, user_id, link } of ops) {
    try { results.push({ op, user_id, ok: true, result: await client[op](link) }); }
    catch (error) { results.push({ op, user_id, ok: false, error: error instanceof PlaneLinkError ? error.code : "unexpected" }); }
  }
  return results;
}
