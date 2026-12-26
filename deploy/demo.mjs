// Local demos only. The real BFF owns sessions, permissions, documents and tool responses.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { API as PROBLEMS } from "../public/_frame/v1/problems-model.js";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";

// Local examples only. A tab left open overnight is still usable the following day.
export const DEMO_SESSION_MS = 48 * 3600_000;

export function demoTransport(prefix, session) {
  // Ports share a cookie jar. A separate name per start also prevents reusing a previous demo's dead session.
  const COOKIE = prefix + "-" + randomUUID();
  // The BFF's session cookie (__Host-nexo) needs https or a browser that takes http://localhost for it. This server is
  // plain http, so the browser keeps the same value under another name, without Secure.
  const OUT = "out", SIGNED_OUT = `${COOKIE}=${OUT}; Path=/; HttpOnly; SameSite=Lax`;
  const cookieOf = (header) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`).exec(header ?? "")?.[1] ?? "";
  const upstreamCookie = header => "__Host-nexo=" + cookieOf(header);
  const failureName = COOKIE + "-save";
  const failure = req => new RegExp(`(?:^|;\\s*)${failureName}=([^;]*)`).exec(req.headers.cookie ?? "")?.[1];
  const browserCookie = (line) => (!line.startsWith("__Host-nexo=") ? line : /^__Host-nexo=(?:;|$)/.test(line) ? SIGNED_OUT
    : line.replace("__Host-nexo=", `${COOKIE}=`).replace(/;\s*Secure/i, ""));
  const signedIn = async (person) => `${COOKIE}=${await session(person)}; Path=/; HttpOnly; SameSite=Lax`;

  async function enter(req, res, url, options, people) {
    if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
      const role = url.searchParams.get("rol"), saving = url.searchParams.get("guardar"), cookies = [];
      if (role && (role === "si" || Object.hasOwn(options.roles ?? {}, role))) {
        cookies.push(await signedIn(role === "si" ? options.person : options.roles[role]));
        url.searchParams.delete("rol");
      }
      if (["403", "409", "503", "perdido", "ok"].includes(saving)) {
        cookies.push(`${failureName}=${saving}; Path=/; HttpOnly; SameSite=Lax`);
        url.searchParams.delete("guardar");
      }
      // A history entry must not re-select an old account when going back.
      if (cookies.length) return res.writeHead(302, { "set-cookie": cookies, "cache-control": "private, no-store",
        location: "/" + url.pathname.replace(/^\/+/, "") + url.search }).end();
    }
    if (url.pathname === "/auth/oidc/login" || (options.plane !== false && url.pathname === "/auth/login")) return res.writeHead(302, { location: "/__entrar" }).end();
    // A new session each time: «Salir» in the page ends the session for real, and the next visit must still get in.
    if (url.pathname === "/__entrar") return res.writeHead(302, { "set-cookie": await signedIn(Object.hasOwn(people, url.searchParams.get("quien")) ? people[url.searchParams.get("quien")] : options.person), location: "/next/" }).end();
    if (url.pathname === "/__salir") return res.writeHead(302, { "set-cookie": SIGNED_OUT, location: "/next/" }).end();
    // The first visit is already signed in; after «Salir» it is not, until the person enters again.
    if (options.signIn && req.method === "GET" && !cookieOf(req.headers.cookie) && (req.headers.accept ?? "").includes("text/html"))
      return res.writeHead(302, { "set-cookie": await signedIn(options.person), location: req.url }).end();
  }

  async function forward(req, base) {
    // A write reaches the BFF as the browser would send it in production: with its body and the portal's origin.
    const writes = !["GET", "HEAD"].includes(req.method), chunks = [];
    if (writes) for await (const chunk of req) chunks.push(chunk);
    const ask = () => fetch(base + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}),
      headers: { cookie: upstreamCookie(req.headers.cookie), ...(writes ? { origin: PUBLIC_ORIGIN } : {}), ...Object.fromEntries(["x-csrf-token", "content-type", "range", "if-range", "accept", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-site"].filter((name) => req.headers[name]).map((name) => [name, req.headers[name]])) } });
    // The BFF may close a connection just when it is used again. What only reads is asked once more.
    const upstream = await ask().catch((error) => { if (writes) throw error; return ask(); });
    const headers = Object.fromEntries([...upstream.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding", "connection", "set-cookie"].includes(name)));
    const cookies = upstream.headers.getSetCookie().map(browserCookie);
    if (cookies.length) headers["set-cookie"] = cookies;
    return { upstream, headers };
  }

  return { enter, forward, upstreamCookie, failure, cookieOf: token => `${COOKIE}=${token}` };
}

export const demoOrigin = req => `${req.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${req.headers.host}`;

export async function respond(req, res, url, upstream, headers, transform) {
  if (req.method === "GET" && upstream.ok && [PROBLEMS, PROBLEMS + "/home"].includes(url.pathname)) {
    const body = await upstream.json();
    return res.writeHead(upstream.status, headers).end(JSON.stringify({ ...body, trial: true }));
  }
  // The BFF writes its public origin in the policy of a tool and of the page that frames it; here that is this address.
  if (headers["content-security-policy"] && /^\/m\//.test(url.pathname)) headers["content-security-policy"] = headers["content-security-policy"].replaceAll(PUBLIC_ORIGIN, demoOrigin(req));
  if (transform && (/^text\/html/.test(headers["content-type"]) || url.pathname === "/_frame/v1/frame.json"))
    return res.writeHead(upstream.status, headers).end(transform(await upstream.text()));
  res.writeHead(upstream.status, headers).end(Buffer.from(await upstream.arrayBuffer()));
}

export async function listenDemo(answer, port, host, closers) {
  const front = createServer((req, res) => answer(req, res).catch((error) => {
    console.error(req.method, req.url.split("?")[0], error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain" });
    res.end();
  }));
  await new Promise((resolve, reject) => front.once("error", reject).listen(port, host, resolve));
  return { address: `http://localhost:${front.address().port}`, close: async () => {
    front.closeAllConnections(); await new Promise((resolve) => front.close(resolve));
    for (const close of closers.reverse()) await close();
  } };
}
