// The round trip of the OIDC sign-in, without HTTP: the hook in server.mjs signs the flow in its cookie with
// store.signFlow, like the other sign-in, and calls these two functions.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { OidcError, SKEW } from "./client.mjs";

export const FLOW_TTL = 300_000;
const token = () => randomBytes(32).toString("base64url");
// Length in bytes, not in characters: a state with Unicode cannot reach timingSafeEqual with different sizes.
const same = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function startLogin(client, now = Date.now(), reauthenticate = false, preferFace = false) {
  const flow = { v: "oidc1", state: token(), nonce: token(), verifier: token(), expires: now + FLOW_TTL, ...(reauthenticate ? { reauthenticate: true } : {}) };
  return { flow, location: client.authorizationUrl({ ...flow, reauthenticate, preferFace }) };
}

// `flow` is the one that came back signed in the cookie; `params`, those of the callback. An error of the identity
// provider or a cancel is told apart from a false callback, and neither creates a session.
export async function finishLogin(client, flow, params, now = Date.now()) {
  if (!flow || flow.v !== "oidc1" || !Number.isSafeInteger(flow.expires) || flow.expires <= now
      || ["state", "code", "error", "iss"].some(k => params.getAll(k).length > 1)
      || !same(flow.state, params.get("state"))
      || (params.has("iss") && params.get("iss") !== client.issuer)) throw new OidcError(400, "invalid_callback");
  if (params.has("error") || !params.get("code")) throw new OidcError(400, "login_cancelled");
  const claims = await client.exchange({ code: params.get("code"), verifier: flow.verifier, nonce: flow.nonce });
  // What asks for the password travels in the browser's address, where it can be taken out. Only the signed time of the
  // sign-in says that it was typed for this flow; without it, the person comes in all the same but it does not count.
  const at = claims.authenticated_at, skew = SKEW * 1000;
  const again = flow.reauthenticate === true && at !== null && at >= flow.expires - FLOW_TTL - skew && at <= now + skew;
  return { ...claims, reauthenticated_at: again ? Math.min(at, now) : null };
}
