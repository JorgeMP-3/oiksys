// The application of GitHub that belongs to the company and only reads: exchanging the code with which it is created,
// where it is installed, and its passes of an hour. With repositories.mjs, the only files of the portal's side that know
// it is GitHub. What goes wrong comes out as one of the words below, never with an address, a code or a key in it.
import { createPrivateKey, sign } from "node:crypto";

/** The address of the API of a host: `https://github.com`, or the stand-in on this computer. */
export function apiOf(origin) {
  const { hostname, protocol } = new URL(origin);
  if (protocol !== "https:" && !(protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname))) throw new Error("invalid_address");
  return hostname === "github.com" ? "https://api.github.com" : `${new URL(origin).origin}/api/v3`;
}
export const ORGANISATION = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/;
const PASS = /^[A-Za-z0-9._-]{16,4096}$/, CODE = /^[A-Za-z0-9_-]{8,200}$/;
const READS = { contents: "read", metadata: "read" };
const MOST = 1_000_000;
export const fault = (code) => Object.assign(new Error(code), { code });
/** Reading the contents, the list that goes with it, and nothing else. */
const onlyReads = (value) => value?.contents === "read" && Object.entries(value).every(([name, level]) => READS[name] === level);
export const sameName = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

/** @param {{ host: string, fetchImpl?: typeof fetch, now?: () => number }} options `host`: `https://github.com` */
export function gitApp({ host, fetchImpl = fetch, now = Date.now }) {
  const api = apiOf(host);
  async function ask(method, route, { pass, body } = {}) {
    let response;
    try {
      response = await fetchImpl(api + route, { method, redirect: "error", signal: AbortSignal.timeout(20_000), ...(body ? { body: JSON.stringify(body) } : {}),
        headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "oiksys-collector",
          ...(pass ? { authorization: `Bearer ${pass}` } : {}), ...(body ? { "content-type": "application/json" } : {}) } });
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body ?? []) { if ((length += chunk.length) > MOST) throw new Error("too_big"); chunks.push(chunk); }
      if (response.status >= 500 || response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) throw new Error("busy");
      return { status: response.status, value: response.status < 300 ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null };
    } catch { throw fault("unreachable"); }
  }
  // It lasts nine minutes and starts one before, because the two clocks may differ.
  function pass({ client_id: issuer, pem }) {
    const at = Math.floor(now() / 1000), part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const text = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: at - 60, exp: at + 540, iss: issuer })}`;
    return `${text}.${sign("sha256", Buffer.from(text), pem).toString("base64url")}`;
  }

  return {
    /**
     * The code is worth the key for an hour, and once. It answers with what is kept of the application. Its other two
     * secrets, for calls and for people, are of no use here and end in this function.
     */
    async exchange(organisation, code) {
      if (!ORGANISATION.test(organisation) || !CODE.test(code)) throw fault("code_refused");
      const { status, value } = await ask("POST", `/app-manifests/${code}/conversions`);
      if (status !== 201) throw fault("code_refused");
      const { id, slug, client_id, pem, owner, permissions, events } = value ?? {};
      if (!Number.isSafeInteger(id) || typeof slug !== "string" || !SLUG.test(slug) || typeof client_id !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(client_id)) throw fault("strange_answer");
      try { if (createPrivateKey(pem).asymmetricKeyType !== "rsa") throw new Error(); } catch { throw fault("strange_answer"); }
      if (!sameName(owner?.login, organisation)) throw fault("other_organisation");
      if (!onlyReads(permissions) || !Array.isArray(events) || events.length) throw fault("other_permissions");
      return { organisation: owner.login, id, slug, client_id, pem };
    },
    /** Where the application is installed, asked as itself: what an address said about it is not believed. */
    async installation(app) {
      const { status, value } = await ask("GET", `/orgs/${app.organisation}/installation`, { pass: pass(app) });
      if (status === 401) throw fault("refused");
      if (status === 404) throw fault("not_installed");
      if (status !== 200 || !Number.isSafeInteger(value?.id)) throw fault(status === 403 ? "refused" : "strange_answer");
      if (value.app_id !== app.id || !sameName(value.account?.login, app.organisation)) throw fault("other_organisation");
      if (value.suspended_at) throw fault("refused");
      if (!onlyReads(value.permissions)) throw fault("other_permissions");
      return { id: value.id, all: value.repository_selection === "all" };
    },
    /** A pass of an hour, that only reads. */
    async token(app, { id }) {
      const { status, value } = await ask("POST", `/app/installations/${id}/access_tokens`, { pass: pass(app), body: { permissions: READS } });
      if (status !== 201) throw fault([401, 403, 404].includes(status) ? "refused" : "strange_answer");
      const ends = Date.parse(value?.expires_at);
      if (typeof value?.token !== "string" || !PASS.test(value.token) || !Number.isFinite(ends) || !onlyReads(value.permissions)) throw fault("strange_answer");
      return { key: value.token, ends };
    },
  };
}
