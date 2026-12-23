// Ida y vuelta del login OIDC, sin HTTP: el enganche en server.mjs (P2/r1047) firma el flujo en su cookie
// con store.signFlow, como el login de hoy, y llama a estas dos funciones.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { OidcError } from "./client.mjs";

export const FLOW_TTL = 300_000;
const token = () => randomBytes(32).toString("base64url");
// Longitud en bytes, no en caracteres: un state con Unicode no puede llegar a timingSafeEqual con tamaños distintos.
const same = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function startLogin(client, now = Date.now(), reauthenticate = false) {
  const flow = { v: "oidc1", state: token(), nonce: token(), verifier: token(), expires: now + FLOW_TTL, ...(reauthenticate ? { reauthenticate: true } : {}) };
  return { flow, location: client.authorizationUrl({ ...flow, reauthenticate }) };
}

// `flow` es el que volvió firmado en la cookie; `params`, los del callback. Un error del IdP o un cancelar
// se distinguen de un callback falso, y ninguno de los dos crea sesión.
export async function finishLogin(client, flow, params, now = Date.now()) {
  if (!flow || flow.v !== "oidc1" || !Number.isSafeInteger(flow.expires) || flow.expires <= now
      || ["state", "code", "error", "iss"].some(k => params.getAll(k).length > 1)
      || !same(flow.state, params.get("state"))
      || (params.has("iss") && params.get("iss") !== client.issuer)) throw new OidcError(400, "invalid_callback");
  if (params.has("error") || !params.get("code")) throw new OidcError(400, "login_cancelled");
  return client.exchange({ code: params.get("code"), verifier: flow.verifier, nonce: flow.nonce });
}
