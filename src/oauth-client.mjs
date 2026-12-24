// Contract nexo-oauth-v1: no request of the browser decides any destination.
import { INSTALLATION } from "./installation.mjs";
export const INTERNAL_ORIGIN = "http://plane-mcp:8000";
export const ISSUER = INSTALLATION.mcp;
export const PUBLIC_ORIGIN = INSTALLATION.origin;
export const RESOURCE = ISSUER + "/nexo";
export const SCOPE = "nexo offline_access";
export const APPROVAL_SCOPE = "nexo nexo.approve";
export const loginScope = enabled => enabled ? APPROVAL_SCOPE + " offline_access" : SCOPE;
export const CALLBACK = PUBLIC_ORIGIN + "/auth/callback";

const UNSENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);
export class OAuthError extends Error {
  constructor(status, code = "upstream_unavailable") { super(code); this.status = status; this.code = code; }
}

export class OAuthClient {
  constructor({ secret, fetchImpl = fetch, now = Date.now, formatApprovalsEnabled = false }) {
    if (typeof secret !== "string" || secret.length < 32 || /[\r\n]/.test(secret)) throw new Error("Secreto OAuth inválido");
    this.scope = formatApprovalsEnabled ? APPROVAL_SCOPE : "nexo";
    this.resource = RESOURCE;
    this.callback = CALLBACK;
    this.authorization = "Basic " + Buffer.from('nexo:' + secret).toString("base64");
    this.fetch = fetchImpl;
    this.now = now;
  }
  async request(path, { form, json, accessToken } = {}) {
    // A closed list. No public discovery, URLs of the user or redirects (internal ones neither).
    const target = new URL(path, INTERNAL_ORIGIN);
    const paths = ["/oauth/token", "/oauth/revoke", "/nexo/me", "/nexo/hoy", "/nexo/resultados", "/nexo/estudio", "/nexo/estudio-orientacion", "/nexo/estudio-aporta-ia", "/nexo/paid", "/nexo/recepcion", "/nexo/notificaciones", "/nexo/avisos", "/nexo/plan", "/nexo/planificador", "/nexo/estudio/format-approvals/"];
    if (target.origin !== INTERNAL_ORIGIN || target.hash || target.username || target.password
        || !paths.includes(target.pathname)) throw new OAuthError(502);
    const headers = form ? { "content-type": "application/x-www-form-urlencoded", authorization: this.authorization }
      : { ...(json ? { "content-type": "application/json" } : {}), authorization: "Bearer " + accessToken };
    let response;
    try {
      response = await this.fetch(target.href, { method: form || json ? "POST" : "GET", headers,
        body: form ? new URLSearchParams(form).toString() : json ? JSON.stringify(json) : undefined,
        redirect: "error", signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      // With no connection established the request did not go out: retrying it is safe (a refresh was not spent).
      throw new OAuthError(503, UNSENT.has(error?.cause?.code) ? "upstream_unreachable" : "upstream_unavailable");
    }
    if (response.status >= 300 && response.status < 400) throw new OAuthError(503);
    let length = 0; const chunks = [];
    try {
      for await (const bytes of response.body ?? []) {
        length += bytes.length;
        if (length > 2 * 1024 * 1024) throw new Error("response_limit");
        chunks.push(Buffer.from(bytes));
      }
      const text = Buffer.concat(chunks).toString("utf8");
      const value = text ? JSON.parse(text) : {};
      if (!response.ok) {
        const code=typeof value.error === "string" ? value.error : value.error?.code;
        throw new OAuthError(response.status,["invalid_grant","invalid_token","read_limit","read_conflict","forbidden","rate_limited","invalid_request","insufficient_scope","not_found","section_unavailable","approval_unavailable"].includes(code)?code:"upstream_unavailable");
      }
      return value;
    } catch (error) {
      if (error instanceof OAuthError) throw error;
      throw new OAuthError(503);
    }
  }
  async tokens(form, previous = null) {
    const value = await this.request("/oauth/token", { form: { ...form, resource: this.resource } });
    const requiredScope = previous ? previous.scope ?? 'nexo' : this.scope;
    if (typeof value.access_token !== "string" || !value.access_token || /[\r\n]/.test(value.access_token)
        || typeof value.refresh_token !== "string" || !value.refresh_token || value.token_type?.toLowerCase() !== "bearer"
        || value.scope !== requiredScope || !Number.isSafeInteger(value.expires_in) || value.expires_in <= 0
        || !Number.isSafeInteger(this.now() + value.expires_in * 1000)
        || (previous && value.refresh_token === previous.refresh_token)) throw new OAuthError(502, "invalid_token_response");
    return { scope: value.scope, access_token: value.access_token, refresh_token: value.refresh_token,
      expires_at: this.now() + value.expires_in * 1000, user: value.user ?? previous?.user ?? null };
  }
  exchange(code, verifier) { return this.tokens({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: this.callback }); }
  refresh(tokens) { return this.tokens({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }, tokens); }
  revoke(tokens) { return this.request("/oauth/revoke", { form: { token: tokens.refresh_token } }); }
  approveFormats(tokens, body) {
    return this.request("/nexo/estudio/format-approvals/", { accessToken: tokens.access_token, json: body });
  }
  section(section, tokens, workspace, params = {}) {
    const path = { me: "me", today: "hoy", results: "resultados", studio: "estudio", "studio-orientation": "estudio-orientacion", "studio-ai": "estudio-aporta-ia", paid: "paid", inbox: "recepcion", notifications: "notificaciones", notices: "avisos", plan: "plan", planner: "planificador" }[section];
    if (!path || !/^[a-zA-Z0-9_-]+$/.test(workspace)) throw new OAuthError(400, "invalid_workspace");
    return this.request("/nexo/" + path + "?" + new URLSearchParams({ workspace, ...params }), { accessToken: tokens.access_token });
  }
}
