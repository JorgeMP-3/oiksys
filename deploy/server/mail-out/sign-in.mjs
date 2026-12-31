// How one signs in with the page of a provider and comes back (docs/contracts/oiksys-mail-v1.md, «With the page of the provider»): OAuth 2.0 with a code and PKCE,
// and an identity token that says whose account it was. It is the same for any provider that has a page of its own. What is only of one is in its file (google.mjs, microsoft.mjs).
import { createHash, randomBytes } from "node:crypto";
import { textOf } from "../mcp-out/client.mjs";
import { Failure } from "./failure.mjs";

const OVER = 10 * 60_000, BEGUN = 5, MOST = 64 * 1024, MARK = /^[A-Za-z0-9_-]{43}$/, KEY = /^[\x21-\x7e]{1,16384}$/;
const sha = (text) => createHash("sha256").update(text).digest("base64url"), made = () => randomBytes(32).toString("base64url");
const words = (text) => String(text ?? "").split(" ").filter(Boolean);
// Who somebody is, and that a key lasts. They open nothing.
const HARMLESS = /^(?:openid|email|profile|offline_access|https:\/\/www\.googleapis\.com\/auth\/userinfo\.(?:email|profile)|user\.read)$/;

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
// nobody's key is to blame, and none is given up as lost. A provider that says more (`why`) is asked first.
const REFUSED = { invalid_grant: "reconnect", ...Object.fromEntries(["invalid_client", "unauthorized_client", "deleted_client", "disabled_client"].map((one) => [one, "registration_expired"])),
  ...Object.fromEntries(["access_denied", "admin_policy_enforced", "org_internal", "invalid_scope"].map((one) => [one, "not_allowed"])) };

/**
 * @param {{ authorize: string, token: string, at?: Function, revoke?: string, userinfo?: string, sameAs?: (claims: object) => string | null, issuers?: string[], whose?: Function, does: { read: string, send: string }, basic?: string, word?: Function, client: RegExp, more?: Record<string, string>, why?: Function, apart?: boolean, tries?: boolean, wants?: string[], wrongIn?: Function, written?: Function, fetchImpl?: Function, now?: () => number }} o
 *   the addresses of the provider, or `at`, that gives them for a registration, if each company has its own; `issuers`, how it calls itself in an identity token, or `whose`, the address that such a token says for a registration, or null;
 *   `userinfo`, the one that says whose a key for now is; `sameAs`, how the provider knows an account, that stays when its address changes, or null if it does not say it;
 *   `does`, the permission for each thing that is done; `basic`, what goes with it, to know who it is; `word`, how a permission is written to be compared, if it is not always in the same way; `client`, how an identifier of a registration is written there;
 *   `more`, what else goes in the address of its page; `why`, what a refusal means, if it says more than its name;
 *   `tries`, that it can be asked whether it takes a registration before that is kept;
 *   `apart`, that the company is registered there once for each thing that is done; `wants`, what else a registration has besides its identifier and its secret; `wrongIn`, the part of one that is not right, or null; `written`, how one is kept, if it can be written in more than one way
 */
export function pageOf({ authorize, token, at = () => ({ authorize, token }), revoke, userinfo, sameAs = ({ sub }) => sub, issuers = [], whose = (one) => (issuers.includes(one.iss) && [true, "true"].includes(one.email_verified) ? one.email : null),
  does, basic = "openid email", word = (scope) => scope, client: shape, more = {}, why = () => null, apart = false, tries = false, wants = [], wrongIn = ({ client }) => (shape.test(client) ? null : "client"), written = (one) => one, fetchImpl = fetch, now = Date.now }) {
  /** What was given, as it is compared: whether it is what was asked for, and whether there is something else. */
  const givenOf = (scope, what) => { const given = words(scope).map(word), asked = word(does[what]); return { has: given.includes(asked), extra: given.some((one) => one !== asked && !HARMLESS.test(one)) }; };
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
    if (response.ok) return said;
    const code = why(said) ?? (Object.hasOwn(REFUSED, said.error ?? "") ? REFUSED[said.error] : "unreachable");
    throw new Failure(code, { ended: said.error === "invalid_token" || said.error === "invalid_grant" && code === "reconnect" });
  }
  const keysFrom = async (form, registration, signal, may) => {
    const said = await ask(at(registration).token, { ...form, client_id: registration.client, client_secret: registration.secret }, signal, may);
    if (typeof said.access_token !== "string" || !KEY.test(said.access_token)) throw new Failure("unreachable");
    return { access: said.access_token, key: typeof said.refresh_token === "string" && KEY.test(said.refresh_token) ? said.refresh_token : null, scope: said.scope, identity: said.id_token,
      lasts: Number.isSafeInteger(said.expires_in) && said.expires_in > 0 ? said.expires_in * 1000 : 0 };
  };
  /** `{ address, id }`, whose the account is, or null: `id`, how the provider knows it. An address can pass to another account, and an account can change it. */
  const known = (address, one) => { const id = sameAs(one); return typeof address === "string" && (id === null || typeof id === "string" && id !== "" && id.length <= 255) ? { address: address.toLowerCase(), id } : null; };
  /** The same, of an identity token. It comes from the provider itself, by the same connection as the keys, so what is looked at is that it is for us, for this time and still good. */
  function accountOf(identity, registration, nonce) {
    try {
      const one = JSON.parse(Buffer.from(identity.split(".")[1], "base64url"));
      return one.aud === registration.client && one.nonce === nonce && one.exp * 1000 > now() ? known(whose(one, registration), one) : null;
    } catch { return null; }
  }
  return {
    apart, tries, wants, wrongIn, written,
    /**
     * Whether the provider refuses this registration: it is asked for a key with a code that nobody gave. Only what it says of the registration is a no. Anything else says nothing for sure:
     * it may look at the code first, or not answer.
     */
    refuses: ({ registration, back, signal }) => keysFrom({ grant_type: "authorization_code", code: made(), redirect_uri: back, code_verifier: made() }, registration, signal).then(() => false, ({ code }) => code === "registration_expired"),
    /** Whether this is an identifier, and not the secret in the place of it: an identifier is shown. */
    registers: (client) => shape.test(client),
    /** The address that their browser opens. It asks for one thing. */
    go: ({ registration, back, state, nonce, challenge, account, what }) => at(registration).authorize + "?" + new URLSearchParams({ response_type: "code", client_id: registration.client, redirect_uri: back, scope: `${basic} ${does[what]}`,
      state, nonce, code_challenge: challenge, code_challenge_method: "S256", login_hint: account, ...more }),
    /**
     * What they came back with. `key`, the one that is renewed, or null; `account`, the mailbox of whoever signed in there, and `id`, how the provider knows them; `missing`, what was asked for and they did not give:
     * `read` or `send`, `account` (who they are) or `lasting` (that it is good when they are not there); `extra`, that it opens more than what was asked for. Only one with nothing missing and nothing extra is kept.
     */
    async arrive({ registration, back, code, verifier, nonce, what, signal, may }) {
      if (typeof code !== "string" || !KEY.test(code)) throw new Failure("reconnect");
      const { key, scope, identity } = await keysFrom({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: verifier }, registration, signal, may), { has, extra } = givenOf(scope, what), account = accountOf(identity, registration, nonce);
      return { key, account: account?.address ?? null, id: account?.id ?? null, missing: [...has ? [] : [what], ...account ? [] : ["account"], ...key ? [] : ["lasting"]], extra };
    },
    /**
     * A key for now, from the one that is kept, and for how long it `lasts`, or zero. `key`: another one in its place, if the provider changes it. It is given to `write` before anything else is looked
     * at, also if this one is then refused: the one before may be of no use any more.
     */
    async renew({ registration, key, what, signal, may, write = () => {} }) {
      const said = await keysFrom({ grant_type: "refresh_token", refresh_token: key }, registration, signal, may), next = said.key === key ? null : said.key;
      if (next) write(next);
      const { has, extra } = givenOf(said.scope, what);
      // They took this permission away there, and left another. With a registration for each thing, what a key can do is what the company allowed to that registration, and nobody's key is to blame.
      if (said.scope !== undefined && !has) throw apart ? new Failure("registration_expired", { alone: true }) : new Failure("reconnect", { ended: true });
      // The company has given more to its registration than what it is for. It is of everybody, and nobody's key is to blame. `alone`: it was seen in one key, and it could be only of that one.
      if (extra) throw new Failure("registration_expired", { alone: true });
      return { access: said.access, lasts: said.lasts, key: next };
    },
    /** Whose the account of this key is now, `{ address, id }`, or null if the provider has no place that says it. */
    async who({ access, signal, may = () => true }) {
      if (!userinfo) return null;
      if (!may()) throw new Failure("unreachable");
      let response;
      try {
        response = await fetchImpl(userinfo, { redirect: "manual", signal, headers: { accept: "application/json", authorization: "Bearer " + access } });
        if (response.status !== 200) throw Error();
        const one = JSON.parse(await textOf(response, MOST));
        return known([true, "true"].includes(one.email_verified) ? one.email : null, one) ?? (() => { throw Error(); })();
      } catch { throw new Failure("unreachable"); } finally { if (response && !response.bodyUsed) await response.body?.cancel().catch(() => {}); }
    },
    /** Ends a key there, with everything that its owner allowed to this registration. Whether it is known that it is of no use any more. */
    async end({ key, signal }) {
      // Where one cannot be ended, the only copy is the one that has just been deleted here.
      if (!revoke) return true;
      try { await ask(revoke, { token: key }, signal); return true; } catch (error) { return error.ended === true; }
    },
  };
}
