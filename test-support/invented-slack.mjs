// The Slack of an invented company (docs/contracts/oiksys-outside-mcp-v1.md, «Slack»): the page where an application is registered with its manifest, the one where a person says yes, the
// address that gives keys, and its MCP. It answers as the public pages of Slack of 31 December 2026 say, and with the text that others have published of its answers. It has not met the true one.
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import t from "./invented-slack.es.mjs";

const HOUR = 3600_000, MINUTE = 60_000, VERSION = "2025-06-18";
const token = (start = "") => start + randomBytes(24).toString("base64url"), sha = (text) => createHash("sha256").update(text).digest("base64url"), escaped = (text) => String(text).replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);
const LISTS = ["channels:read", "groups:read"], READS = ["channels:history", "groups:history"];
const asks = (needed, properties) => ({ type: "object", properties: Object.fromEntries(Object.entries(properties).map(([name, [type, description]]) => [name, { type, description }])), required: needed });
/** The actions, with the permissions of which any one is enough to see each, and how many times a minute. The names, and what they ask for, are the ones of Slack. */
const ACTIONS = [
  { name: "slack_list_user_channels", scopes: LISTS, most: 20, description: "Lists the channels the current user is a member of.", inputSchema: asks([], { types: ["string", "Comma-separated conversation types"], exclude_archived: ["boolean", "Leave out archived channels"], limit: ["integer", "Number of results"], cursor: ["string", "Pagination cursor"], name_prefix: ["string", "Beginning of the name"], format: ["string", "full, ids_only or names_only"] }) },
  { name: "slack_read_channel", scopes: READS, most: 50, description: "Reads messages from a Slack channel in reverse chronological order (newest to oldest).", inputSchema: asks(["channel_id"], { channel_id: ["string", "ID of the channel"], limit: ["integer", "Number of messages, 1 to 100"], oldest: ["string", "Start of the time range"], latest: ["string", "End of the time range"], cursor: ["string", "Pagination cursor"], response_format: ["string", "detailed or concise"] }) },
  { name: "slack_list_channel_members", scopes: LISTS, most: 20, description: "List channel members.", inputSchema: asks(["channel_id"], { channel_id: ["string", "ID of the channel"], limit: ["integer", "Number of results"], response_format: ["string", "detailed or concise"] }) },
  { name: "slack_read_thread", scopes: READS, most: 50, description: "Fetches messages from a specific Slack thread conversation.", inputSchema: asks(["channel_id", "message_ts"], { channel_id: ["string", "ID of the channel"], message_ts: ["string", "Timestamp of the parent message"] }) },
  { name: "slack_send_message", scopes: ["chat:write"], most: 60, description: "Sends a message to a Slack channel identified by channel_id.", inputSchema: asks(["channel_id", "message"], { channel_id: ["string", "ID of the channel"], message: ["string", "Message in markdown"], thread_ts: ["string", "Reply in this thread"] }) },
  { name: "slack_schedule_message", scopes: ["chat:write"], most: 60, description: "Schedules a message for future delivery to a Slack channel.", inputSchema: asks(["channel_id", "message", "post_at"], { channel_id: ["string", "ID of the channel"], message: ["string", "Message in markdown"], post_at: ["integer", "Unix timestamp"] }) },
  { name: "slack_search_public", scopes: ["search:read.public"], most: 20, description: "Searches for messages and files in public Slack channels ONLY.", inputSchema: asks(["query"], { query: ["string", "Search query"] }) },
];

/**
 * @param {{ now?: () => number, host?: string, port?: number }} o
 * @returns `create(manifest)`, what whoever administers does in Slack, that gives the identifier and the secret; `agree(go, who, how)`, what a person does in the page; `app`, how the application is there, with `mcp`, its switch, that can be turned off and on;
 *   `revoke(who)`, a person takes it away there; `write`, somebody writes; `calls`, `asked` and `messages`; `faults`, by the name of an action, what goes wrong; `before`, what happens when an action arrives, and `signed`, when it has given keys
 */
export async function inventedSlack({ now = Date.now, host = "127.0.0.1", port = 0 } = {}) {
  const people = { marta: { id: "U01MARTA01", name: "Marta Roble", mail: "marta@tejado.test" }, nora: { id: "U02NORA002", name: "Nora Vidal", mail: "nora@tejado.test" }, luis: { id: "U03LUIS003", name: "Luis Pardo", mail: "luis@tejado.test" } };
  const channels = [
    { id: "C01OBRADOR", name: "obrador-lumbre", who: ["marta", "nora", "luis"], topic: t.topics.bakery },
    { id: "C02DIRECCION", name: "dirección", who: ["marta"], hidden: true, topic: t.topics.team },
    { id: "C03GENERAL", name: "general", who: ["marta", "nora", "luis"], topic: t.topics.all },
    { id: "C04VIEJO", name: "ferias-2024", who: ["marta", "nora"], archived: true, topic: "" },
  ];
  const slack = { people, channels, messages: [], calls: [], asked: [], tools: ACTIONS.map((one) => ({ ...one })), app: null, grants: new Map(), faults: {}, limits: true, rows: 200 }, codes = new Map(), sessions = new Set(), spent = new Map();

  // ---- Whoever administers

  /** «Create New App → From a manifest». What Slack would refuse in one, it refuses. */
  slack.create = (manifest) => {
    const { display_information: about, oauth_config: oauth, settings = {} } = manifest, known = ["display_information", "oauth_config", "settings"], scopes = oauth?.scopes?.user;
    if (Object.keys(manifest).some((name) => !known.includes(name)) || !about?.name || about.name.length > 35 || (about.description ?? "").length > 140) throw Error("invalid_manifest");
    if (!oauth?.redirect_urls?.length || !oauth.redirect_urls.every((one) => one.startsWith("https://")) || !scopes?.length || scopes.some((one) => !Object.hasOwn(t.scopes, one))) throw Error("invalid_manifest");
    if (Object.keys(settings).some((name) => !["is_mcp_enabled", "token_rotation_enabled", "org_deploy_enabled", "socket_mode_enabled"].includes(name))) throw Error("invalid_manifest");
    slack.grants.clear();
    slack.app = { id: "A0" + randomBytes(4).toString("hex").toUpperCase(), name: about.name, client_id: `${Date.now()}.${randomBytes(5).readUIntBE(0, 5)}`, client_secret: randomBytes(16).toString("hex"), back: oauth.redirect_urls, scopes, mcp: settings.is_mcp_enabled === true, rotates: settings.token_rotation_enabled === true };
    return { client_id: slack.app.client_id, client_secret: slack.app.client_secret };
  };
  slack.revoke = (who) => { for (const [key, one] of slack.grants) if (one.person === who) slack.grants.delete(key); };
  slack.write = (channel, person, text, at = now()) => { const one = { channel, ts: (at / 1000).toFixed(6), user: person, text }; slack.messages.push(one); return one; };

  // ---- The page where a person says yes

  function asked(params) {
    const { app } = slack, scopes = (params.get("scope") ?? "").split(/[ ,]+/).filter(Boolean);
    const wrong = !app || params.get("client_id") !== app.client_id ? "invalid_client_id" : !app.back.includes(params.get("redirect_uri")) ? "bad_redirect_uri" : !scopes.length || scopes.some((one) => !app.scopes.includes(one)) ? "invalid_scope"
      : params.get("response_type") !== "code" || params.get("code_challenge_method") !== "S256" || !params.get("code_challenge") || !params.get("state") ? "invalid_request" : null;
    return { wrong, scopes };
  }
  slack.agree = (go, who, { no = false } = {}) => {
    const params = new URL(go).searchParams, { wrong, scopes } = asked(params), back = new URL(params.get("redirect_uri"));
    if (wrong) throw Error(wrong);
    slack.scope = scopes;
    const code = token();
    if (!no) codes.set(code, { person: who, scopes, challenge: params.get("code_challenge"), back: params.get("redirect_uri"), until: now() + 10 * MINUTE });
    for (const [name, value] of Object.entries({ ...(no ? { error: "access_denied" } : { code }), state: params.get("state") })) back.searchParams.set(name, value);
    return back;
  };
  function page(res, params, form) {
    const { wrong, scopes } = asked(params), html = (status, body) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title><style>body{font:17px/1.5 sans-serif;max-width:26rem;margin:2rem auto;padding:0 1rem}button,select{font:inherit;padding:.6rem 1rem;margin:.3rem .3rem 0 0}</style>${body}`);
    if (wrong) return html(400, `<h1>${t.wrong}</h1><p>${wrong}</p>`);
    if (form) return res.writeHead(302, { location: slack.agree("http://x/?" + params, form.get("account"), { no: form.has("no") }).href }).end();
    return html(200, `<h1>${escaped(t.wants(slack.app.name, t.space))}</h1><form method="post"><label>${t.account} <select name="account">${Object.entries(people).map(([name, one]) => `<option value="${name}">${escaped(one.name)}</option>`).join("")}</select></label><p>${t.can}</p><ul>${
      scopes.map((one) => `<li>${t.scopes[one]}</li>`).join("")}</ul><button>${t.yes}</button><button name="no" value="1">${t.no}</button></form>`);
  }

  // ---- The keys. A refusal comes inside a 200

  function keys(form) {
    const refuse = (error) => ({ ok: false, error }), { app } = slack;
    if (slack.faults.sign) return refuse(slack.faults.sign);
    if (!app || form.get("client_id") !== app.client_id) return refuse("invalid_client_id");
    if (form.get("client_secret") !== app.client_secret) return refuse("bad_client_secret");
    let one;
    if (form.get("grant_type") === "refresh_token") {
      const [key, old] = [...slack.grants].find(([, { refresh }]) => refresh && refresh === form.get("refresh_token")) ?? [];
      if (!old) return refuse("invalid_refresh_token");
      slack.grants.delete(key);
      one = old;
    } else {
      one = codes.get(form.get("code"));
      codes.delete(form.get("code"));
      if (!one || one.until <= now()) return refuse("invalid_code");
      if (one.back !== form.get("redirect_uri")) return refuse("bad_redirect_uri");
      if (one.challenge !== sha(form.get("code_verifier") ?? "")) return refuse("invalid_code_verifier");
    }
    const access = token(app.rotates ? "xoxe.xoxp-1-" : "xoxp-"), refresh = app.rotates ? token("xoxe-1-") : null;
    // A key from before the switch of the MCP is never good for it, also if it is turned on later.
    slack.grants.set(access, { person: one.person, scopes: one.scopes, access, refresh, mcp: one.mcp ?? app.mcp, until: refresh ? now() + (slack.lasts ?? 12 * HOUR) : Infinity });
    const given = { ok: true, access_token: access, token_type: "Bearer", scope: one.scopes.join(","), user_id: people[one.person].id, app_id: app.id, team: { id: "T0TEJADO01", name: t.space }, enterprise: null, is_enterprise_install: false, ...(refresh ? { refresh_token: refresh, expires_in: (slack.lasts ?? 12 * HOUR) / 1000 } : {}) };
    return slack.faults.keys?.(given) ?? given;
  }

  // ---- The MCP

  const failed = (text) => ({ isError: true, content: [{ type: "text", text }] }), said = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
  const at = (ts) => new Date(Number(ts) * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC", quoted = (text) => text.split("\n").map((line) => (line ? "> " + line : ">"));
  const seen = ({ person, scopes }) => channels.filter((one) => one.who.includes(person) && scopes.includes(one.hidden ? "groups:read" : "channels:read"));
  /** What each action does. An argument that is not of it is passed over without saying so. */
  const does = {
    slack_list_user_channels(one, { types = "public_channel,private_channel", exclude_archived = false, limit = 100, cursor = null }) {
      const from = cursor === null ? 0 : Number(/^id:(\d+)$/.exec(Buffer.from(String(cursor), "base64").toString())?.[1] ?? NaN);
      if (Number.isNaN(from)) return failed("invalid_cursor");
      const kinds = types.split(","), all = seen(one).filter(({ hidden, archived }) => kinds.includes(hidden ? "private_channel" : "public_channel") && !(exclude_archived && archived)), shown = all.slice(from, from + Math.min(limit, slack.rows)), left = all.length > from + shown.length;
      const lines = ({ id, name, hidden, topic, archived }) => [`### #${name}`, `- **ID:** ${id}`, `- **Type:** ${hidden ? "Private" : "Public"} Channel`, `- **Topic:** ${topic}`, "- **Purpose:** ", `- **Archived:** ${archived ? "Yes" : "No"}`, ""];
      const [open, old] = [false, true].map((yes) => shown.filter(({ archived = false }) => archived === yes));
      if (!all.length) return said({ result: "You are not a member of any channels." });
      return said({ result: [`## My Channels (showing ${shown.length}${left ? ", more results available" : ` of ${all.length} total`})`, "", ...open.flatMap(lines), ...(old.length ? ["---", "## Archived", "", ...old.flatMap(lines)] : []), "---", left ? `Pagination: More results available. Use cursor: "${Buffer.from("id:" + (from + shown.length)).toString("base64")}"` : "Pagination: No more results.", ""].join("\n") });
    },
    // Invented detailed profiles. The real connector may have IDs alone, tested as an unavailable source.
    slack_list_channel_members(one, { channel_id, limit = 30 }) {
      const channel = seen(one).find(({ id }) => id === channel_id);
      if (!channel) return failed("channel_not_found");
      if (!one.scopes.includes("users:read.email") || !one.scopes.includes("users:read")) return failed("missing_scope");
      return said({ members: channel.who.slice(0, limit).map(key => ({ id: people[key].id, profile: { email: people[key].mail } })), has_more: channel.who.length > limit });
    },
    slack_read_channel(one, { channel_id, limit = 100, response_format = "detailed", oldest = 0 }) {
      const channel = channels.find(({ id, who, hidden }) => id === channel_id && who.includes(one.person) && one.scopes.includes(hidden ? "groups:history" : "channels:history"));
      if (!channel) return failed("channel_not_found");
      const all = slack.messages.filter(({ channel: where, ts }) => where === channel_id && +ts >= +oldest).sort((a, b) => b.ts - a.ts), shown = all.slice(0, limit), line = ({ user }) => (people[user] ? `${people[user].name} <${people[user].mail}> (${people[user].id})` : `${user} (B0BOT00001)`);
      if (response_format !== "detailed") return said({ messages: shown.map(({ text, user }) => `${people[user]?.name ?? user}: ${text}`).join("\n"), pagination_info: "" });
      return said({ reader_note: 'Slack starts each line that someone typed with "> ".', pagination_info: all.length > limit ? "There are more messages available. To view the next page, use cursor: `bmV4dF90czox`\n" : "There are no more messages available.\n",
        messages: [`Channel: #${channel.name} (${channel_id})`, "", ...shown.flatMap((each) => [`=== Message from ${line(each)} at ${at(each.ts)} === `, `Message TS: ${each.ts}`, ...(each.files ? [`Files: ${each.files}`] : []), ...(each.text ? quoted(each.text) : []), ""])].join("\n") });
    },
    slack_send_message(one, { channel_id, message }) {
      const channel = channels.find(({ id, who }) => id === channel_id && who.includes(one.person));
      if (!channel) return failed("channel_not_found");
      if (channel.shared) return { error: { code: -32602, message: "mcp_externally_shared_channel_restricted" } };
      const sent = slack.write(channel_id, one.person, `${message}\n${t.sent(slack.app.name)}`);
      return said({ message_link: `https://tejado.slack.example/archives/${channel_id}/p${sent.ts.replace(".", "")}`, message_context: { message_ts: sent.ts, channel_id } });
    },
  };
  async function mcp(req, res, body) {
    const json = (status, value, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(value === undefined ? "" : JSON.stringify(value)), wrong = (status, code, message, headers) => json(status, { jsonrpc: "2.0", id: null, error: { code, message } }, headers);
    const key = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1], one = slack.grants.get(key), known = { "www-authenticate": 'Bearer resource_metadata="https://mcp.slack.com/.well-known/oauth-protected-resource"' };
    if (!key) return wrong(401, -32001, "missing_token", known);
    if (!one || one.until <= now()) return wrong(401, -32001, "invalid_token", known);
    if (!slack.app.mcp || !one.mcp) return wrong(400, -32600, `App is not enabled for Slack MCP server access. Please enable it here: https://api.slack.com/apps/${slack.app.id}/app-assistant`);
    if (req.method !== "POST") return wrong(405, -32600, "Method not allowed");
    const { id, method, params = {} } = JSON.parse(body), session = req.headers["mcp-session-id"], answer = (result) => (result.error ? json(200, { jsonrpc: "2.0", id, error: result.error }) : json(200, { jsonrpc: "2.0", id, result }));
    if (method === "initialize") { slack.capabilities = params.capabilities; const mine = token(); sessions.add(mine); return json(200, { jsonrpc: "2.0", id, result: { protocolVersion: VERSION, capabilities: { tools: {} }, serverInfo: { name: "Slack MCP", version: "1.0.0" } } }, { "mcp-session-id": mine }); }
    if (!sessions.has(session)) return wrong(404, -32001, "Session not found");
    if (method === "notifications/initialized") return res.writeHead(202).end();
    const mine = slack.tools.filter(({ scopes }) => scopes.some((scope) => one.scopes.includes(scope)));
    if (method === "tools/list") return answer({ tools: mine.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    if (method !== "tools/call") return answer({ error: { code: -32601, message: "Method not found" } });
    const { name, arguments: given = {} } = params, tool = mine.find((each) => each.name === name);
    if (!tool) return answer({ error: { code: -32602, message: "Unknown tool" } });
    await slack.before?.(name, one.person);
    const fault = slack.faults[name], times = (spent.get(one.person + name) ?? []).filter((time) => now() - time < MINUTE);
    spent.set(one.person + name, [...times, now()]);
    const limited = () => json(429, { jsonrpc: "2.0", id, result: failed("ratelimited") }, { "retry-after": "1" });
    if (typeof fault === "number") return fault === 429 ? limited() : json(fault, {});
    if (slack.limits && times.length >= tool.most) return limited();
    if (tool.inputSchema.required.some((each) => given[each] === undefined)) return answer({ error: { code: -32602, message: "Invalid arguments" } });
    slack.calls.push([one.person, name, given]);
    const result = does[name]?.(one, given) ?? failed("not_invented");
    // `cut`: it does it, and nobody hears it. `late`: it does it, and then says that there were too many. `text`: how it writes what it answers. `error`: it says that it failed, and why.
    if (fault === "cut") return res.destroy();
    if (fault === "late") return limited();
    if (fault?.error) return answer(failed(fault.error));
    return answer(fault?.text && result.content ? { content: [{ type: "text", text: fault.text(result.content[0].text, key) }] } : result);
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString(), { pathname, searchParams } = new URL(req.url, "http://x"), html = req.headers.accept?.includes("text/html");
    slack.asked.push(req.method + " " + pathname);
    if (pathname === "/oauth/v2_user/authorize") return page(res, searchParams, req.method === "POST" ? new URLSearchParams(body) : null);
    if (pathname === "/api/oauth.v2.user.access" && req.method === "POST") { const given = keys(new URLSearchParams(body)); await slack.signed?.(given); return res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(given)); }
    if (pathname === "/mcp") return mcp(req, res, body);
    return res.writeHead(404, { "content-type": "text/plain" }).end(html ? t.wrong : "not_found");
  });
  server.listen(port, host);
  await once(server, "listening");
  slack.address = `http://127.0.0.1:${server.address().port}`;
  slack.stop = () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return slack;
}
/** The application that whoever administers makes in Slack: the same that the page of the day of Slack says. */
export const applicationFor = (back) => ({
  display_information: { name: "OikSys" },
  oauth_config: { redirect_urls: [back], scopes: { user: ["channels:read", "groups:read", "channels:history", "groups:history", "chat:write", "users:read", "users:read.email"] } },
  settings: { is_mcp_enabled: true, token_rotation_enabled: true },
});
