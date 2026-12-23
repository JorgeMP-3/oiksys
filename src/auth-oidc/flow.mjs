// The round trip of the OIDC sign-in, without HTTP: the hook in server.mjs signs the flow in its cookie with
// store.signFlow, like the other sign-in, and calls these two functions.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { OidcError } from "./client.mjs";

export const FLOW_TTL = 300_000;
const token = () => randomBytes(32).toString("base64url");
// Length in bytes, not in characters: a state with Unicode cannot reach timingSafeEqual with different sizes.
const same = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function startLogin(client, now = Date.now(), reauthenticate = false) {
  const flow = { v: "oidc1", state: token(), nonce: token(), verifier: token(), expires: now + FLOW_TTL, ...(reauthenticate ? { reauthenticate: true } : {}) };
  return { flow, location: client.authorizationUrl({ ...flow, reauthenticate }) };
}

// `flow` is the one that came back signed in the cookie; `params`, those of the callback. An error of the identity
// provider or a cancel is told apart from a false callback, and neither creates a session.
export async function finishLogin(client, flow, params, now = Date.now()) {
  if (!flow || flow.v !== "oidc1" || !Number.isSafeInteger(flow.expires) || flow.expires <= now
      || ["state", "code", "error", "iss"].some(k => params.getAll(k).length > 1)
      || !same(flow.state, params.get("state"))
      || (params.has("iss") && params.get("iss") !== client.issuer)) throw new OidcError(400, "invalid_callback");
  if (params.has("error") || !params.get("code")) throw new OidcError(400, "login_cancelled");
  return client.exchange({ code: params.get("code"), verifier: flow.verifier, nonce: flow.nonce });
}
