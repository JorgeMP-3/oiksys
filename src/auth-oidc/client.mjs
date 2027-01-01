// Direct OIDC client of the BFF against the OikSys login (Authentik). Code + PKCE S256 + Basic. Like
// oauth-client.mjs: neither the browser nor a remote document decides any destination. There is no discovery: the
// issuer and the paths come from configuration; the exchange and the keys go over the internal network.
import { createHash, createHmac, createPublicKey, timingSafeEqual, verify } from "node:crypto";
import { INSTALLATION } from "../installation.mjs";

export const ISSUER = INSTALLATION.loginIssuer;
// Where the token exchange and the keys are asked: the login's own address, or the private one of the installation
// (OIKSYS_OIDC_INTERNAL_ORIGIN).
export const INTERNAL_ORIGIN = INSTALLATION.login;
export const CLIENT_ID = "oiksys-app";
export const CALLBACK = INSTALLATION.oidcCallback;
export const SCOPE = "openid email profile";
export const SKEW = 60;
const MAX_AGE = 600, JWKS_TTL = 3600_000, JWKS_MIN_REFRESH = 30_000;

export class OidcError extends Error {
  constructor(status, code = "upstream_unavailable") { super(code); this.status = status; this.code = code; }
}

const b64json = part => {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new OidcError(502, "invalid_id_token");
  const bytes = Buffer.from(part, "base64url");
  if (bytes.toString("base64url") !== part) throw new OidcError(502, "invalid_id_token");
  const value = JSON.parse(bytes.toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new OidcError(502, "invalid_id_token");
  return value;
};
export const challenge = verifier => createHash("sha256").update(verifier).digest("base64url");

export class OidcClient {
  #secret;
  constructor({ secret, issuer = ISSUER, internalOrigin = INTERNAL_ORIGIN, clientId = CLIENT_ID,
                redirectUri = CALLBACK, fetchImpl = fetch, now = Date.now }) {
    if (typeof secret !== "string" || secret.length < 32 || /[\r\n]/.test(secret)) throw new Error("Invalid OIDC secret");
    const iss = new URL(issuer), internal = new URL(internalOrigin), callback = new URL(redirectUri);
    const slug = iss.pathname.match(/^\/application\/o\/([a-z0-9-]+)\/$/)?.[1];
    if (iss.protocol !== "https:" || iss.href !== issuer || !slug || iss.search || iss.hash || iss.username)
      throw new Error("Invalid OIDC issuer: https://<host>/application/o/<client>/");
    if (internal.origin !== internalOrigin || !["http:", "https:"].includes(internal.protocol)) throw new Error("Invalid internal origin");
    if (callback.protocol !== "https:" || callback.href !== redirectUri || callback.search || callback.hash) throw new Error("Invalid OIDC callback");
    if (!/^[A-Za-z0-9._-]+$/.test(clientId)) throw new Error("Invalid client_id");
    Object.assign(this, { issuer, clientId, redirectUri, fetch: fetchImpl, now, internalOrigin });
    // Authentik: authorize and token are global; the keys, by provider.
    this.authorizeEndpoint = iss.origin + "/application/o/authorize/";
    this.paths = { token: "/application/o/token/", jwks: `/application/o/${slug}/jwks/` };
    this.authorization = "Basic " + Buffer.from(encodeURIComponent(clientId) + ":" + encodeURIComponent(secret)).toString("base64");
    this.keys = null; this.keysAt = 0;
    this.#secret = secret;
  }

  // Somebody is starting an account in this browser and has to leave the session it had here. The accounts service signs
  // each of these requests with the client secret, so that a link of anybody else signs nobody out.
  asksToLeave(state, proof, now = this.now()) {
    const until = /^(\d{10})\.[\w-]{43}$/.exec(state ?? "")?.[1];
    if (!until || until * 1000 <= now || !/^[0-9a-f]{64}$/.test(proof ?? "")) return false;
    return timingSafeEqual(Buffer.from(proof, "hex"), createHmac("sha256", this.#secret).update("leave:" + state).digest());
  }

  authorizationUrl({ state, nonce, verifier, reauthenticate = false, preferFace = false }) {
    for (const value of [state, nonce, verifier]) if (typeof value !== "string" || !/^[\w-]{43,128}$/.test(value)) throw new Error("Invalid state, nonce or verifier");
    const target = new URL(this.authorizeEndpoint);
    target.search = new URLSearchParams({ response_type: "code", client_id: this.clientId, redirect_uri: this.redirectUri,
      scope: SCOPE, state, nonce, code_challenge: challenge(verifier), code_challenge_method: "S256" });
    // Authentik keeps the last sign-in it asked to repeat, and from the second time on `prompt` lets the person
    // through without the password. `max_age`, in seconds, does not depend on that. It is less than SKEW, so whoever
    // passes for having just signed in is accepted by finishLogin too.
    if (reauthenticate === true) { target.searchParams.set("prompt", "login"); target.searchParams.set("max_age", "30"); }
    // Only the first page to show if the provider needs to ask. Always start at authorize, including with SSO.
    if (preferFace === true) target.searchParams.set("oiksys_face", "1");
    return target.href;
  }

  async request(name, form) {
    const target = new URL(this.paths[name], this.internalOrigin);
    let response;
    try {
      response = await this.fetch(target.href, { method: form ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15_000),
        headers: form ? { "content-type": "application/x-www-form-urlencoded", authorization: this.authorization, accept: "application/json" } : { accept: "application/json" },
        body: form ? new URLSearchParams(form).toString() : undefined });
    } catch { throw new OidcError(503); }
    let length = 0; const chunks = [];
    try {
      for await (const bytes of response.body ?? []) {
        if ((length += bytes.length) > 256 * 1024) throw new Error("response_limit");
        chunks.push(Buffer.from(bytes));
      }
      const text = Buffer.concat(chunks).toString("utf8"), value = text ? JSON.parse(text) : {};
      // A 4xx of the exchange is an invalid credential or code; anything else, unavailability (they are not mixed up).
      if (response.status >= 400 && response.status < 500) throw new OidcError(400, value.error === "invalid_grant" ? "invalid_grant" : "invalid_request");
      if (!response.ok) throw new OidcError(503);
      return value;
    } catch (error) {
      if (error instanceof OidcError) throw error;
      throw new OidcError(503);
    }
  }

  async key(kid) {
    const fresh = this.keys && this.now() - this.keysAt < JWKS_TTL;
    if (!fresh || (!this.keys.has(kid) && this.now() - this.keysAt >= JWKS_MIN_REFRESH)) {
      const value = await this.request("jwks");
      if (!Array.isArray(value.keys)) throw new OidcError(503);
      const keys = new Map();
      for (const jwk of value.keys) {
        if (jwk?.kty !== "RSA" || typeof jwk.kid !== "string" || (jwk.use && jwk.use !== "sig") || (jwk.alg && jwk.alg !== "RS256")) continue;
        try {
          const key = createPublicKey({ key: { kty: "RSA", n: jwk.n, e: jwk.e }, format: "jwk" });
          if (key.asymmetricKeyDetails.modulusLength >= 2048) keys.set(jwk.kid, key);
        } catch { /* One broken key does not bring the others down. */ }
      }
      this.keys = keys; this.keysAt = this.now();
    }
    const key = this.keys.get(kid);
    if (!key) throw new OidcError(502, "invalid_id_token");
    return key;
  }

  async verifyIdToken(token, nonce) {
    if (typeof token !== "string" || token.length > 16_384) throw new OidcError(502, "invalid_id_token");
    const parts = token.split(".");
    if (parts.length !== 3) throw new OidcError(502, "invalid_id_token");
    const header = b64json(parts[0]);
    if (header.alg !== "RS256" || typeof header.kid !== "string" || header.crit !== undefined) throw new OidcError(502, "invalid_id_token");
    const signature = Buffer.from(parts[2], "base64url");
    if (!/^[A-Za-z0-9_-]+$/.test(parts[2]) || signature.toString("base64url") !== parts[2]
        || !verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), await this.key(header.kid), signature)) throw new OidcError(502, "invalid_id_token");
    const claims = b64json(parts[1]), now = Math.floor(this.now() / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== this.issuer || !audience.includes(this.clientId) || (audience.length > 1 && claims.azp !== this.clientId)
        || (claims.azp !== undefined && claims.azp !== this.clientId)
        || typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255
        || ![claims.exp, claims.iat].every(Number.isSafeInteger) || claims.exp <= now - SKEW || claims.iat > now + SKEW
        || claims.iat < now - MAX_AGE || typeof nonce !== "string" || claims.nonce !== nonce) throw new OidcError(502, "invalid_id_token");
    return claims;
  }

  // Returns only what was verified in the ID token. Authentik's access tokens are not stored: the session is the BFF's.
  async exchange({ code, verifier, nonce }) {
    if (typeof code !== "string" || !code || code.length > 2048) throw new OidcError(400, "invalid_callback");
    const value = await this.request("token", { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: this.redirectUri });
    if (value.token_type?.toLowerCase() !== "bearer" || typeof value.id_token !== "string") throw new OidcError(502, "invalid_token_response");
    const claims = await this.verifyIdToken(value.id_token, nonce);
    return { issuer: claims.iss, subject: claims.sub,
      ...(typeof claims.sid === "string" && /^[a-f0-9]{64}$/.test(claims.sid) ? { sid: claims.sid } : {}),
      email: typeof claims.email === "string" && claims.email.length <= 320 ? claims.email.toLowerCase() : null,
      // Verified only if the identity provider says so: neither the domain nor the account implies it.
      email_verified: claims.email_verified === true,
      mfa: Array.isArray(claims.amr) && claims.amr.includes("mfa"),
      // This release of Authentik reports "user" for a passwordless WebAuthn sign-in.
      // This is a display preference only. Unknown or mixed methods keep the chooser.
      usedPasskey: Array.isArray(claims.amr) && claims.amr.length === 2 && claims.amr.includes("user") && claims.amr.includes("mfa"),
      // When the person really signed in, in milliseconds. null: the identity provider does not say.
      authenticated_at: Number.isSafeInteger(claims.auth_time) ? claims.auth_time * 1000 : null,
      name: typeof claims.name === "string" ? claims.name.slice(0, 200) : null };
  }
}
