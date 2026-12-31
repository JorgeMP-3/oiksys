// How one signs in with the page of a provider and comes back (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»): OAuth 2.0 with a code and PKCE,
// and an identity token that says whose account it was. It is the same for any provider that has a page of its own. What is only of one is in its file (google.mjs).
import { createHash, randomBytes } from "node:crypto";
import { textOf } from "../mcp-out/client.mjs";
import { Failure } from "./failure.mjs";

const OVER = 10 * 60_000, BEGUN = 5, MOST = 64 * 1024, MARK = /^[A-Za-z0-9_-]{43}$/, KEY = /^[\x21-\x7e]{1,4096}$/;
const sha = (text) => createHash("sha256").update(text).digest("base64url"), made = () => randomBytes(32).toString("base64url");
const words = (text) => String(text ?? "").split(" ").filter(Boolean);
// Who somebody is, and that a key lasts. They open nothing.
const HARMLESS = /^(?:openid|email|profile|offline_access|https:\/\/www\.googleapis\.com\/auth\/userinfo\.(?:email|profile))$/;

/**
 * Who has left for the page of a provider and has not come back. What comes back is good once, only for the person who left, and only in their tab: it has a
 * secret of which only the hash (`mark`) is here. It is in memory, so with a restart whoever was half way begins again, and nothing is kept.
 */
export function signIns({ now = Date.now } = {}) {
  const begun = new Map();
  return {
    /** `what`: what they were doing, that nobody can change on the way. Gives what goes in the address, or null without a good mark. */
    begin(who, mark, what) {
      if (typeof mark !== "string" || !MARK.test(mark)) return null;
      for (const [state, { until }] of begun) if (until <= now()) begun.delete(state);
      const own = [...begun].filter(([, one]) => one.who === who);
      if (own.length >= BEGUN) begun.delete(own[0][0]);
      const state = made(), verifier = made(), nonce = made();
      begun.set(state, { who, mark, what, verifier, nonce, until: now() + OVER });
      return { state, nonce, challenge: sha(verifier) };
    },
    /** `{ what, verifier, nonce }`, or null. Somebody else who tries it does not spend it. */
    end(who, { state, secret }) {
      const one = typeof state === "string" ? begun.get(state) : null;
      if (!one || one.who !== who || typeof secret !== "string" || one.mark !== sha(secret)) return null;
      begun.delete(state);
      return one.until > now() ? one : null;
    },
  };
}

// What a provider answers when it gives no key (RFC 6749, section 5.2, and the ones that Google adds). Of the registration of the company it is for everybody:
// nobody's key is to blame, and none is given up as lost.
const REFUSED = { invalid_grant: "reconnect", ...Object.fromEntries(["invalid_client", "unauthorized_client", "deleted_client", "disabled_client"].map((one) => [one, "registration_expired"])),
  ...Object.fromEntries(["access_denied", "admin_policy_enforced", "org_internal", "invalid_scope"].map((one) => [one, "not_allowed"])) };

/**
 * @param {{ authorize: string, token: string, revoke?: string, userinfo?: string, sameAs?: (claims: object) => string, issuers: string[], does: { read: string, send: string }, client: RegExp, more?: Record<string, string>, fetchImpl?: Function, now?: () => number }} o
 *   the addresses of the provider; `userinfo`, the one that says whose a key for now is; `sameAs`, how the provider knows an account, that stays when its address changes; `issuers`, how it calls itself in an identity token; `does`, the permission for each thing that is done; `client`, how an identifier of a registration is written there; `more`, what else goes in the address of its page
 */
export function pageOf({ authorize, token, revoke, userinfo, sameAs = ({ sub }) => sub, issuers, does, client: shape, more = {}, fetchImpl = fetch, now = Date.now }) {
  /** Sends a form with the identifier and the secret of the company, if they `may` still leave. What is refused is one of the list, and nothing of what they say goes further. */
  async function ask(address, form, signal, may = () => true) {
    let response, said;
    // There is no wait between this and the key that leaves.
    if (!may()) throw new Failure("unreachable");
    try {
      response = await fetchImpl(address, { method: "POST", redirect: "manual", signal, headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
      if (response.status === 429) throw new Failure("try_later");
      if (response.status < 200 || response.status >= 300 && response.status < 400 || response.status >= 500) throw Error();
      const text = await textOf(response, MOST);
      said = text ? JSON.parse(text) : {};
    } catch (error) { throw error instanceof Failure ? error : new Failure("unreachable"); } finally { if (response && !response.bodyUsed) await response.body?.cancel().catch(() => {}); }
    if (!said || typeof said !== "object") throw new Failure("unreachable");
    if (!response.ok) throw new Failure(Object.hasOwn(REFUSED, said.error ?? "") ? REFUSED[said.error] : "unreachable", { ended: ["invalid_grant", "invalid_token"].includes(said.error) });
    return said;
  }
  const keysFrom = async (form, { client, secret }, signal, may) => {
    const said = await ask(token, { ...form, client_id: client, client_secret: secret }, signal, may);
    if (typeof said.access_token !== "string" || !KEY.test(said.access_token)) throw new Failure("unreachable");
    return { access: said.access_token, key: typeof said.refresh_token === "string" && KEY.test(said.refresh_token) ? said.refresh_token : null, scope: said.scope, identity: said.id_token };
  };
  /** `{ address, id }`, whose the account is, or null: `id`, how the provider knows it. An address can pass to another account, and an account can change it. */
  const known = (one) => { const id = sameAs(one); return [true, "true"].includes(one.email_verified) && typeof one.email === "string" && typeof id === "string" && id !== "" && id.length <= 255 ? { address: one.email.toLowerCase(), id } : null; };
  /** The same, of an identity token. It comes from the provider itself, by the same connection as the keys, so what is looked at is that it is for us, for this time and still good. */
  function accountOf(identity, client, nonce) {
    try {
      const one = JSON.parse(Buffer.from(identity.split(".")[1], "base64url"));
      return issuers.includes(one.iss) && one.aud === client && one.nonce === nonce && one.exp * 1000 > now() ? known(one) : null;
    } catch { return null; }
  }
  return {
    /** Whether this is an identifier, and not the secret in the place of it: an identifier is shown. */
    registers: (client) => shape.test(client),
    /** The address that their browser opens. It asks for one thing: what was allowed before is not added (`include_granted_scopes`). */
    go: ({ registration, back, state, nonce, challenge, account, what }) => authorize + "?" + new URLSearchParams({ response_type: "code", client_id: registration.client, redirect_uri: back, scope: `openid email ${does[what]}`,
      state, nonce, code_challenge: challenge, code_challenge_method: "S256", login_hint: account, include_granted_scopes: "false", ...more }),
    /**
     * What they came back with. `key`, the one that is renewed, or null; `account`, the mailbox of whoever signed in there, and `id`, how the provider knows them; `missing`, what was asked for and they did not give:
     * `read` or `send`, `account` (who they are) or `lasting` (that it is good when they are not there); `extra`, that it opens more than what was asked for. Only one with nothing missing and nothing extra is kept.
     */
    async arrive({ registration, back, code, verifier, nonce, what, signal, may }) {
      if (typeof code !== "string" || !KEY.test(code)) throw new Failure("reconnect");
      const { key, scope, identity } = await keysFrom({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: verifier }, registration, signal, may), given = words(scope), account = accountOf(identity, registration.client, nonce);
      return { key, account: account?.address ?? null, id: account?.id ?? null, missing: [...given.includes(does[what]) ? [] : [what], ...account ? [] : ["account"], ...key ? [] : ["lasting"]], extra: given.some((one) => one !== does[what] && !HARMLESS.test(one)) };
    },
    /** A key for now, from the one that is kept. `key`: another one in its place, if the provider changes it, which has to be on the disk before this one is used. */
    async renew({ registration, key, what, signal, may }) {
      const said = await keysFrom({ grant_type: "refresh_token", refresh_token: key }, registration, signal, may);
      // They took this permission away there, and left another.
      if (said.scope !== undefined && !words(said.scope).includes(does[what])) throw new Failure("reconnect", { ended: true });
      return { access: said.access, key: said.key === key ? null : said.key };
    },
    /** Whose the account of this key is now, `{ address, id }`, or null if the provider has no place that says it. */
    async who({ access, signal, may = () => true }) {
      if (!userinfo) return null;
      if (!may()) throw new Failure("unreachable");
      let response;
      try {
        response = await fetchImpl(userinfo, { redirect: "manual", signal, headers: { accept: "application/json", authorization: "Bearer " + access } });
        if (response.status !== 200) throw Error();
        return known(JSON.parse(await textOf(response, MOST))) ?? (() => { throw Error(); })();
      } catch { throw new Failure("unreachable"); } finally { if (response && !response.bodyUsed) await response.body?.cancel().catch(() => {}); }
    },
    /** Ends a key there, with everything that its owner allowed to this registration. Whether it is known that it is of no use any more. */
    async end({ key, signal }) {
      if (!revoke) return false;
      try { await ask(revoke, { token: key }, signal); return true; } catch (error) { return error.ended === true; }
    },
  };
}
