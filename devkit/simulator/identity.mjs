// A test identity in the shape of `oiksys.identity.v1`: what the core signs in OikSys and each module checks. The key
// is generated on start, only lives in memory and is useless outside the simulator.
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { ORIGIN } from "../installation.mjs";

export const ISS = ORIGIN;
export const TYP = "oiksys.identity.v1+jwt";
export const LIFE_SECONDS = 15; // as in OikSys: an assertion lasts 15 s at most

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const json = (x) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));

export function createSigner({ now = () => Math.floor(Date.now() / 1000) } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = `simulador-${randomUUID().slice(0, 8)}`;
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };

  /** The assertion the proxy passes to the module in X-Oiksys-Identity. */
  function signIdentity(person, aud, extra = {}) {
    const iat = now();
    const claims = {
      ...extra, iss: ISS, aud, sub: person.id, member_type: person.member_type,
      email: null, email_verified: false, language: "es",
      authorization_version: person.authorization_version,
      iat, nbf: iat, exp: iat + LIFE_SECONDS, jti: randomUUID(),
    };
    const header = { alg: "RS256", typ: TYP, kid };
    const signed = `${b64(header)}.${b64(claims)}`;
    return `${signed}.${sign("sha256", Buffer.from(signed), privateKey).toString("base64url")}`;
  }

  /** What a module does when it receives it: fix algorithm, type, key, issuer and audience, and look at the times. */
  function verifyIdentity(jwt, expectedAud) {
    const parts = typeof jwt === "string" ? jwt.split(".") : [];
    if (parts.length !== 3) return { ok: false, reason: "format" };
    let header, claims;
    try {
      header = json(parts[0]);
      claims = json(parts[1]);
    } catch {
      return { ok: false, reason: "format" };
    }
    if (header.alg !== "RS256" || header.typ !== TYP || header.kid !== kid) return { ok: false, reason: "header" };
    if (!verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, Buffer.from(parts[2], "base64url")))
      return { ok: false, reason: "signature" };
    if (claims.iss !== ISS || claims.aud !== expectedAud) return { ok: false, reason: "audience" };
    const t = now();
    const integers = ["iat", "nbf", "exp"].every((k) => Number.isInteger(claims[k]));
    if (!integers || claims.nbf !== claims.iat || claims.exp - claims.iat > LIFE_SECONDS) return { ok: false, reason: "times" };
    if (t < claims.nbf || t >= claims.exp) return { ok: false, reason: "expired" };
    if (typeof claims.sub !== "string" || typeof claims.jti !== "string") return { ok: false, reason: "subject" };
    return { ok: true, claims };
  }

  return { sign: signIdentity, verify: verifyIdentity, jwks: { keys: [jwk] } };
}
