import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { device, opaque } from "./device.mjs";
import { es } from "./es.mjs";

const random = () => randomBytes(32).toString("base64url");

// Use only the connector's known endpoints. In particular a 401 cannot supply an OAuth server or a redirect.
async function post(url, body, headers = {}) {
  const form = body instanceof URLSearchParams;
  try {
    const response = await fetch(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json", ...headers },
      body: form ? body : JSON.stringify(body) });
    if (response.status === 403) throw es.forbidden;
    if (response.status >= 500 || response.status === 429) throw es.unavailable;
    if (!response.ok && response.status !== 400 && response.status !== 401) throw es.failed;
    return response;
  } catch (error) { throw typeof error === "string" ? error : es.network; }
}

async function consent(origin, resource, store, finish) {
  const registered = await post(origin + "/oauth/register", { client_name: "Claude Desktop",
    redirect_uris: ["http://127.0.0.1/callback"], grant_types: ["authorization_code", "refresh_token"], token_endpoint_auth_method: "none" });
  if (!registered.ok) throw es.failed;
  const { client_id } = await registered.json();
  if (!opaque(client_id)) throw es.failed;
  const state = random(), code_verifier = random(), listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const host = "127.0.0.1:" + listener.address().port, redirect_uri = "http://" + host + "/callback";
  const url = new URL("/oauth/authorize", origin);
  url.search = new URLSearchParams({ client_id, redirect_uri, response_type: "code", state, resource, scope: "plane offline_access",
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(code_verifier).digest("base64url") });
  let timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(es.cancelled), 180000);
      listener.on("request", async (req, res) => {
        res.setHeader("content-type", "text/plain; charset=utf-8");
        res.setHeader("x-content-type-options", "nosniff");
        res.setHeader("cache-control", "no-store");
        res.setHeader("referrer-policy", "no-referrer");
        res.setHeader("connection", "close");
        const query = new URLSearchParams(req.url.slice("/callback?".length));
        if (!timer || req.method !== "GET" || req.headers.host !== host || !req.url.startsWith("/callback?")
            || query.get("state") !== state || query.get("iss") !== origin) return res.writeHead(400).end();
        clearTimeout(timer);
        timer = null;
        try {
          const code = query.get("code");
          if (query.has("error") || !opaque(code)) throw es.cancelled;
          const confirmation = await finish({ client_id, grant_type: "authorization_code", code, code_verifier, redirect_uri });
          res.end(confirmation);
          resolve();
        } catch (error) {
          res.end(typeof error === "string" ? error : es.failed);
          reject(error);
        }
      });
      store.openBrowser(url);
    });
  } finally {
    clearTimeout(timer);
    listener.close();
    listener.closeIdleConnections();
    store.closePage();
  }
}

export async function connect(resource, installation, initialize) {
  const { origin, protocol, username, password, search, hash } = new URL(resource);
  if (protocol !== "https:" || username || password || search || hash || !opaque(installation)) throw es.failed;
  const { saved, ...store } = await device(resource, installation);
  let refresh, access, renewing;
  async function revoke(client_id, token) {
    const response = await post(origin + "/oauth/revoke", new URLSearchParams({ client_id, token }));
    if (!response.ok) throw es.failed;
    store.remove();
  }
  if (saved) {
    const { client_id, refresh_token } = saved;
    if (saved.installation === installation) refresh = { client_id, refresh_token };
    // Another download replaced the extension, including a version without a marker.
    // Never use the previous person's grant. Keep it only to retry a failed revocation.
    else await revoke(client_id, refresh_token);
  }
  async function exchange(fields) {
    // A refresh may have committed even if the answer never arrived. Only that exchange
    // can recover the same pair. Never repeat the one-use code or a tool call on transport loss.
    const request = async () => {
      const response = await post(origin + "/oauth/token", new URLSearchParams({ ...fields, resource }));
      const result = await response.json().catch(error => {
        if (response.ok && !(error instanceof SyntaxError)) throw es.network;
        throw es.failed;
      });
      return { response, result };
    };
    const { response, result } = await request().catch(error => {
      if (fields.grant_type !== "refresh_token" || error !== es.network) throw error;
      return request();
    });
    if (!response.ok) {
      if (result.error === "invalid_grant" || result.error === "invalid_client") {
        refresh = access = null;
        store.remove();
        throw fields.grant_type === "refresh_token" ? es.ended : es.cancelled;
      }
      throw es.failed;
    }
    const { access_token, refresh_token, token_type } = result;
    if (!opaque(access_token) || !opaque(refresh_token) || token_type !== "Bearer") throw es.failed;
    try { store.save(fields.client_id, refresh_token); }
    catch {
      refresh = access = null;
      await revoke(fields.client_id, refresh_token).catch(() => {});
      throw es.local;
    }
    refresh = { client_id: fields.client_id, refresh_token };
    access = access_token;
  }
  async function renew() {
    if (!refresh || !opaque(refresh.client_id) || !opaque(refresh.refresh_token)) throw es.ended;
    renewing ??= exchange({ grant_type: "refresh_token", ...refresh }).finally(() => { renewing = null; });
    await renewing;
  }
  // The door is stateless Streamable HTTP with JSON responses. Only retry an explicit
  // authentication refusal, once, never a request whose outcome is unknown.
  async function request(message, version) {
    const send = () => post(resource, message, { authorization: "Bearer " + access, accept: "application/json, text/event-stream",
      ...(version && { "mcp-protocol-version": version }) });
    if (!access) throw es.ended;
    const before = access;
    let response = await send();
    if (response.status === 401) {
      await response.body?.cancel();
      if (before === access) await renew();
      if (!access) throw es.ended;
      response = await send();
    }
    if (!response.ok) throw es.failed;
    if (!Object.hasOwn(message, "id")) return;
    const reply = await response.json();
    if (reply.jsonrpc !== "2.0" || reply.id !== message.id || !reply.result) throw es.failed;
    return reply.result;
  }
  if (refresh) {
    await renew();
    await initialize(request, false);
  } else {
    await consent(origin, resource, store, async fields => {
      await exchange(fields);
      return initialize(request, true);
    });
  }
}
