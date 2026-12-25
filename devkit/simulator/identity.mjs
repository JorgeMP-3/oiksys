// A test identity in the shape of `oiksys.identity.v1`: what the core signs in OikSys and each module checks. The key
// is generated on start, only lives in memory and is useless outside the simulator.
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { ORIGIN } from "../installation.mjs";

export const ISS = ORIGIN;
export const TYP = "oiksys.identity.v1+jwt";
export const VIDA_SEGUNDOS = 15; // as in OikSys: an assertion lasts 15 s at most

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const json = (x) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));

export function crearFirmante({ ahora = () => Math.floor(Date.now() / 1000) } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = `simulador-${randomUUID().slice(0, 8)}`;
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };

  /** The assertion the proxy passes to the module in X-Oiksys-Identity. */
  function firmar(persona, aud, extra = {}) {
    const iat = ahora();
    const claims = {
      ...extra, iss: ISS, aud, sub: persona.id, member_type: persona.member_type,
      email: null, email_verified: false, language: "es",
      authorization_version: persona.authorization_version,
      iat, nbf: iat, exp: iat + VIDA_SEGUNDOS, jti: randomUUID(),
    };
    const cabecera = { alg: "RS256", typ: TYP, kid };
    const datos = `${b64(cabecera)}.${b64(claims)}`;
    return `${datos}.${sign("sha256", Buffer.from(datos), privateKey).toString("base64url")}`;
  }

  /** What a module does when it receives it: fix algorithm, type, key, issuer and audience, and look at the times. */
  function verificar(jwt, audEsperada) {
    const partes = typeof jwt === "string" ? jwt.split(".") : [];
    if (partes.length !== 3) return { ok: false, motivo: "formato" };
    let cabecera, claims;
    try {
      cabecera = json(partes[0]);
      claims = json(partes[1]);
    } catch {
      return { ok: false, motivo: "formato" };
    }
    if (cabecera.alg !== "RS256" || cabecera.typ !== TYP || cabecera.kid !== kid) return { ok: false, motivo: "cabecera" };
    if (!verify("sha256", Buffer.from(`${partes[0]}.${partes[1]}`), publicKey, Buffer.from(partes[2], "base64url")))
      return { ok: false, motivo: "firma" };
    if (claims.iss !== ISS || claims.aud !== audEsperada) return { ok: false, motivo: "audiencia" };
    const t = ahora();
    const enteros = ["iat", "nbf", "exp"].every((k) => Number.isInteger(claims[k]));
    if (!enteros || claims.nbf !== claims.iat || claims.exp - claims.iat > VIDA_SEGUNDOS) return { ok: false, motivo: "tiempos" };
    if (t < claims.nbf || t >= claims.exp) return { ok: false, motivo: "caducada" };
    if (typeof claims.sub !== "string" || typeof claims.jti !== "string") return { ok: false, motivo: "sujeto" };
    return { ok: true, claims };
  }

  return { firmar, verificar, jwks: { keys: [jwk] } };
}
