// The three tools of the release card. The switches model open questions in docs/contracts/oiksys-outside-mcp-v1.md#canva.
// The portal test follows the redirects with agree(). The installed rehearsal calls agree() from an invented consent page.
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";

const site = "https://www.canva.com", path = "/connect/v1/mcp", resource = "https://api.canva.com" + path;
const token = () => randomBytes(32).toString("base64url");
const string = { type: "string" };
function tool(name, description, properties, required) {
  return { name, description, inputSchema: { type: "object", properties, required, additionalProperties: false } };
}

export async function inventedCanva() {
  const people = { marta: "Marta Roble", nora: "Nora Vidal", luis: "Luis Pardo" };
  const designs = [
    { id: "DA_SHARED", title: "Cartel de Brizal", who: ["marta", "nora"] },
    { id: "DA_PRIVATE", title: "Boceto privado", who: ["marta"] },
  ];
  const codes = new Map(), grants = new Map(), threads = [];
  const canva = {
    people, designs, threads, grants,
    audience: "all", httpsOnly: true, basicOnly: false, scopes: ["design:meta:read", "comment:read", "comment:write"],
    argument: "query", inspector: false, oldestFirst: false, mentions: false, receipt: "thread",
  };
  let app;
  canva.create = (back, maker = "marta") => {
    if (canva.httpsOnly && new URL(back).protocol !== "https:") throw Error("HTTPS required");
    app = { back, maker, client_id: token(), client_secret: token() };
    return { client_id: app.client_id, client_secret: app.client_secret };
  };
  canva.agree = (go, person) => {
    const { origin, pathname, searchParams: q } = new URL(go);
    if (origin !== site || pathname !== "/api/oauth/authorize" || q.get("redirect_uri") !== app.back || q.get("client_id") !== app.client_id) throw Error("Unknown registration");
    const back = new URL(app.back);
    back.searchParams.set("state", q.get("state"));
    const refuse = (error) => { back.searchParams.set("error", error); return back; };
    if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge") || q.get("resource") !== resource) return refuse("invalid_request");
    if (!Object.hasOwn(people, person) || canva.audience === "none" || canva.audience === "maker" && person !== app.maker || canva.audience === "team" && person === "luis") return refuse("access_denied");
    canva.requested = q.get("scope")?.split(" ") ?? [];
    if (!canva.scopes.every((scope) => canva.requested.includes(scope)) || canva.requested.some((scope) => !canva.scopes.includes(scope))) return refuse("invalid_scope");
    const code = token();
    codes.set(code, { person, challenge: q.get("code_challenge") });
    back.searchParams.set("code", code);
    return back;
  };
  function exchange(form, authorization, json) {
    const credentials = Buffer.from(app.client_id + ":" + app.client_secret).toString("base64");
    const body = !canva.basicOnly && form.get("client_id") === app.client_id && form.get("client_secret") === app.client_secret;
    if (!body && authorization !== "Basic " + credentials) return json(401, { error: "invalid_client" });
    if (form.get("resource") !== resource) return json(400, { error: "invalid_request" });
    const invalid = () => json(400, { error: "invalid_grant" });
    let person;
    if (form.get("grant_type") === "authorization_code") {
      const code = form.get("code"), one = codes.get(code);
      codes.delete(code);
      if (!one || form.get("redirect_uri") !== app.back || one.challenge !== createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url")) return invalid();
      person = one.person;
    } else if (form.get("grant_type") === "refresh_token") {
      const old = [...grants].find(([, one]) => one.refresh === form.get("refresh_token"));
      if (!old) return invalid();
      grants.delete(old[0]);
      person = old[1].person;
    } else return invalid();
    const access = token(), refresh = token(), seconds = 14400;
    grants.set(access, { person, refresh, until: Date.now() + seconds * 1000 });
    return json(200, { access_token: access, token_type: "Bearer", refresh_token: refresh, expires_in: seconds });
  }

  canva.write = (design_id, person, plaintext, at = Date.now()) => {
    const created_at = Math.floor(at / 1000), mentions = {};
    if (canva.mentions) for (const id of Object.keys(people)) if (plaintext.includes("@" + id)) mentions[id] = { id, display_name: people[id] };
    const thread = { id: "COMMENT_" + threads.length, design_id, thread_type: { type: "comment", content: { plaintext }, mentions },
      author: { id: person, display_name: people[person] }, created_at, updated_at: created_at };
    threads.push(thread);
    return thread;
  };
  const tools = () => [
    tool("search-designs", "Find designs by keyword", { [canva.argument]: string, continuation: string }, []),
    tool("list-comments", "List comment threads", { design_id: string, limit: { type: "integer", minimum: 1, maximum: 100 }, continuation: string }, ["design_id"]),
    tool("comment-on-design", "Start a new thread", { design_id: string, message_plaintext: { type: "string", minLength: 1, maxLength: 1000 } }, ["design_id", "message_plaintext"]),
  ];
  function call(person, name, args) {
    const mine = designs.filter(({ who }) => who.includes(person));
    if (name === "search-designs") {
      const query = args[canva.argument] ?? "";
      const found = mine.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase()));
      if (canva.inspector) return { items: found.map(({ id, title }) => ({ design_id: id, title })) };
      return { results: found.map(({ id, title }) => ({ id, title, text: title, url: site + "/d/" + id })) };
    }
    const { design_id, limit = 50, message_plaintext } = args;
    if (!mine.some(({ id }) => id === design_id)) return null;
    if (name === "list-comments") {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return null;
      const all = threads.filter((one) => one.design_id === design_id).sort((a, b) => a.created_at - b.created_at);
      if (!canva.oldestFirst) all.reverse();
      const from = Number(args.continuation ?? 0), end = from + limit;
      return { items: all.slice(from, end), ...(end < all.length ? { continuation: String(end) } : {}) };
    }
    if (!message_plaintext || message_plaintext.length > 1000) return null;
    const thread = canva.write(design_id, person, message_plaintext);
    return canva.receipt === "thread" ? { thread } : { comment_id: thread.id };
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const json = (status, data) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
    if (req.method !== "POST" || !app) return json(404, {});
    if (req.url === "/auth/v1/oauth/token") return exchange(new URLSearchParams(body), req.headers.authorization, json);
    if (req.url !== path) return json(404, {});
    const grant = grants.get(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]);
    if (!grant || grant.until <= Date.now()) return json(401, { error: "invalid_token" });
    const { id, method, params } = JSON.parse(body);
    const answer = (result) => json(200, { jsonrpc: "2.0", id, result });
    if (method === "initialize") return answer({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "Invented Canva", version: "1" } });
    if (method === "notifications/initialized") return res.writeHead(202).end();
    if (method === "tools/list") return answer({ tools: tools() });
    const spec = tools().find((one) => one.name === params?.name)?.inputSchema, args = params?.arguments;
    if (method !== "tools/call" || !spec || !args || Object.keys(args).some((key) => !Object.hasOwn(spec.properties, key)) || spec.required.some((key) => !Object.hasOwn(args, key)))
      return json(200, { jsonrpc: "2.0", id, error: { code: -32602, message: "invalid_arguments" } });
    const result = call(grant.person, params.name, args);
    if (!result) return answer({ isError: true, content: [{ type: "text", text: "invalid_request" }] });
    if (params.name === "comment-on-design" && canva.receipt === "cut") return res.destroy();
    return answer({ content: [{ type: "text", text: JSON.stringify(result) }] });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  canva.address = "http://127.0.0.1:" + server.address().port;
  canva.stop = () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return canva;
}
