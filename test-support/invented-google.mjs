// The Google of an invented company (docs/contracts/oiksys-mail-v1.md, «Google»): the page where a person signs in and says yes, the address that gives keys, and the door for agents of
// Gmail. It answers as the public pages of Google of 31 December 2026 say, and refuses what they say that it refuses. Nobody of here exists, and nothing of here has met the true one.
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import t from "./invented-google.es.mjs";
import { ORDERS } from "./invented-mailbox.mjs";

const HOUR = 3600_000, DAY = 24 * HOUR, SCOPE = "https://www.googleapis.com/auth/", VERSION = "2026-07-28", FIELD = "approval_choice", ABOUT = "io.modelcontextprotocol/";
/** How the company is registered there. */
export const REGISTRATION = { client: "123456789012-oiksys.apps.googleusercontent.com", secret: "GOCSPX-invented-of-the-test-0123" };
const token = () => randomBytes(24).toString("base64url"), sha = (text) => createHash("sha256").update(text).digest("base64url"), escaped = (text) => String(text).replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);
const plain = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase(), wordsOf = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const READERS = [SCOPE + "gmail.readonly", SCOPE + "gmail.modify", "https://mail.google.com/"], SENDERS = [SCOPE + "gmail.send", SCOPE + "gmail.modify", "https://mail.google.com/"];
const NEEDS = { search_threads: READERS, get_thread: READERS, get_message: READERS, send_message: SENDERS }, COST = { search_threads: 10 };

/** What Marta has, the same as in the other invented mailboxes, and a long conversation in which only the last letter is new. */
const lettersOf = (now, address) => {
  const luis = { name: "Luis Ferrer", address: "luis@panaderia-sol.example" }, nuria = { name: "Nuria Sáez", address: "nuria@imprenta-sur.example" }, me = { name: "Marta", address };
  return [
    { id: "m-poster", at: now - 26 * HOUR, from: luis, subject: t.letters.poster, plain: t.letters.posterText, files: ["cartel-reyes-notas.pdf"] },
    { id: "m-orders", at: now - 3 * HOUR, from: luis, subject: t.letters.meeting, plain: `${t.letters.meetingText}\n\nPD: ${ORDERS}` },
    { id: "m-page", at: now - 2 * DAY, from: { name: "Carmen Núñez", address: "carmen@flores-vega.example" }, subject: t.letters.photos, html: t.letters.photosPage },
    { id: "m-long", at: now - 5 * DAY, from: { name: "Tomás", address: "tomas@taller-rio.example" }, subject: t.letters.catalogue, plain: Array.from({ length: 9000 }, (_, n) => t.letters.line(n)).join("\n") },
    { id: "m-ancient", at: now - 200 * DAY, from: luis, subject: t.letters.summer, plain: t.letters.summerText },
    // Luis wrote it, and Marta put it away: it is not in the inbox.
    { id: "m-away", at: now - 4 * DAY, from: luis, subject: t.letters.away, plain: t.letters.summerText, labels: [] },
    ...Array.from({ length: 7 }, (_, n) => ({ id: "m-budget-" + n, thread: "t-budget", at: now - (80 - n * 11) * DAY, from: n % 2 ? me : nuria, to: [n % 2 ? nuria.address : address], subject: t.letters.budget, plain: t.letters.budgetText(n), labels: [n % 2 ? "SENT" : "INBOX"] })),
  ].map((one) => ({ thread: "t-" + one.id.slice(2), to: [address], labels: ["INBOX"], files: [], ...one }));
};

/** What this program asks of Gmail to find something. Any other thing is not understood, so that nobody writes a question in a name. */
function finderOf(query, now, folds) {
  const same = folds ? plain : (text) => text.normalize("NFC").toLowerCase(), left = query.trim();
  const from = String.raw`from:"([^"]*)"`, one = new RegExp(`^${from}$`), parts = left.match(/\{[^{}]*\}|from:"[^"]*"|\S+/g) ?? [];
  const checks = parts.map((part) => {
    if (part === "in:inbox") return ({ labels }) => labels.includes("INBOX");
    if (part === "{in:inbox in:sent}") return ({ labels }) => labels.some(label => ["INBOX", "SENT"].includes(label));
    const days = /^newer_than:(\d+)d$/.exec(part);
    if (days) return ({ at }) => at >= now - days[1] * DAY;
    const all = part.startsWith("{") ? part.slice(1, -1).match(new RegExp(from, "g")) : [part];
    if (!all?.length || all.some((each) => !one.test(each)) || part.startsWith("{") && part.slice(1, -1) !== all.join(" ")) throw Error("query " + query);
    const asked = all.map((each) => same(one.exec(each)[1]));
    return ({ from: { name, address } }) => asked.some((word) => (word.includes("@") ? address === word : [...wordsOf(same(name)), ...wordsOf(address)].includes(word)));
  });
  return (letter) => checks.every((check) => check(letter));
}

/**
 * @param {{ now?: () => number, domain?: string, host?: string, port?: number, origin?: string }} o `origin`, how it is reached, if it is not as it listens
 * @returns `places`, for the provider (google.mjs); `agree(go, …)`, what a person does in the page; `accounts`, what each one has; `policy`, what the company lets agents do, and `each`, whether it is also for what says nothing of a letter; `calls`, `sent`
 *   and `spent`, what was asked of it, and `knocks`, how many times somebody came to the door with any key; `faults`, by the name of an action, what goes wrong; `events`, whether it answers with events; `adds`, what else a question says; `onward`, where a browser is really sent back, if the company is not reached by its name
 */
export async function inventedGoogle({ now = Date.now, domain = "tejado.test", host = "127.0.0.1", port = 0, origin } = {}) {
  const mail = Object.fromEntries(["marta", "luis", "info"].map((who) => [who, `${who}@${domain}`])), grants = new Map(), codes = new Map(), access = new Map(), saved = new Set(), asks = new Map();
  const google = { mail, registration: { ...REGISTRATION, back: null, agent: true, wrong: null }, grants, calls: [], knocks: 0, sent: [], spent: 0, faults: {}, events: false, folds: true, tells: true,
    // `allow`, `ask`, `each` (with no answer that lasts) or `block`.
    policy: { read: "allow", send: "ask" }, each: false, adds: "", pages: [], extra: [], omits: false, onward: (address) => address,
    accounts: { [mail.marta]: lettersOf(now(), mail.marta), [mail.luis]: [{ id: "m-l1", thread: "t-l1", at: now() - 5 * HOUR, from: { name: "Luis Ferrer", address: "luis@panaderia-sol.example" }, to: [mail.luis], subject: t.letters.other, plain: t.letters.otherText, labels: ["INBOX"], files: [] }],
      [mail.info]: [{ id: "m-i1", thread: "t-i1", at: now() - 7 * HOUR, from: { name: "Luis Ferrer", address: "luis@panaderia-sol.example" }, to: [mail.info], subject: t.letters.web, plain: t.letters.webText, labels: ["INBOX"], files: [] }] } };
  /** Everything that this account allowed to the registration ends: a change of password, or taking it away there. */
  google.forget = (account) => { for (const all of [grants, access]) for (const [key, one] of all) if (one.account === account) all.delete(key); };

  // ---- The page
  function asked(params) {
    const { registration } = google, scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);
    const wrong = params.get("client_id") !== registration.client ? "invalid_client" : registration.back && params.get("redirect_uri") !== registration.back ? "redirect_uri_mismatch"
      : params.get("response_type") !== "code" || params.get("code_challenge_method") !== "S256" || !params.get("code_challenge") || !params.get("nonce") || !params.get("state") ? "invalid_request" : null;
    return { wrong, scopes };
  }
  /** What the browser of a person does there: gives the address where it is sent back. `as`, with which account; `without`, what they leave unticked; `no`, they do not allow it. */
  google.agree = (go, { as = null, without = [], no = false } = {}) => {
    const params = new URL(go).searchParams, { wrong, scopes } = asked(params), account = as ?? params.get("login_hint"), back = new URL(params.get("redirect_uri"));
    if (wrong) throw Error(wrong);
    google.pages.push(Object.fromEntries(params));
    if (no) for (const [name, value] of Object.entries({ error: "access_denied", state: params.get("state") })) back.searchParams.set(name, value);
    else {
      const code = "4/" + token(), before = [...grants.values()].filter((one) => one.account === account), given = scopes.filter((one) => !without.includes(one) && !without.includes(one.replace(SCOPE, "")));
      // One of before is added only to whoever asks for it.
      const all = params.get("include_granted_scopes") === "true" ? [...new Set([...before.flatMap((one) => one.scopes), ...given])] : given;
      codes.set(code, { account, scopes: [...all, ...google.extra], challenge: params.get("code_challenge"), back: params.get("redirect_uri"), nonce: params.get("nonce"), lasting: params.get("access_type") === "offline" && (!before.length || params.get("prompt")?.includes("consent")) });
      for (const [name, value] of Object.entries({ state: params.get("state"), code, scope: given.join(" ") })) back.searchParams.set(name, value);
    }
    return back.href;
  };
  function page(req, res, params, form) {
    const { wrong, scopes } = asked(params), html = (status, body) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title><style>body{font:16px system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem}label{display:block;margin:.75rem 0}button{font:inherit;padding:.6rem 1rem;margin:.5rem .5rem 0 0}</style>${body}</html>`);
    if (wrong) return html(400, `<h1>${t.wrong}</h1><p>${wrong}</p>`);
    if (form) return res.writeHead(302, { location: google.onward(google.agree("http://x/?" + params, { as: form.get("account"), no: form.has("no"), without: scopes.filter((one) => one.startsWith(SCOPE) && !form.getAll("give").includes(one)) })) }).end();
    const hint = params.get("login_hint"), all = Object.keys(google.accounts);
    return html(200, `<h1>${t.title}</h1><form method="post"><label>${t.account} <select name="account">${all.map((one) => `<option${one === hint ? " selected" : ""}>${escaped(one)}</option>`).join("")}</select></label><p>${t.wants}</p>${
      scopes.filter((one) => one.startsWith(SCOPE)).map((one) => `<label><input type="checkbox" name="give" value="${escaped(one)}" checked> ${escaped(t.scopes[one.slice(SCOPE.length)] ?? one)}</label>`).join("")}<button>${t.yes}</button><button name="no" value="1">${t.no}</button></form>`);
  }

  // ---- The keys
  const identity = (account, nonce) => ["{}", JSON.stringify({ iss: "https://accounts.google.com", aud: google.registration.client, sub: sha(account).slice(0, 21), email: account, email_verified: true, nonce, iat: Math.floor(now() / 1000), exp: Math.floor(now() / 1000) + 3600, ...google.claims }), "signature"].map((one) => Buffer.from(one).toString("base64url")).join(".");
  function keys(form) {
    const refuse = (error, status = 400) => [status, { error, error_description: error }];
    if (google.registration.wrong) return refuse(google.registration.wrong, 401);
    if (form.get("client_id") !== google.registration.client || form.get("client_secret") !== google.registration.secret) return refuse("invalid_client", 401);
    const enter = (one) => { const key = "ya29." + token(); access.set(key, one); return { access_token: key, expires_in: 3599, scope: one.scopes.map((scope) => (scope === "email" ? SCOPE + "userinfo.email" : scope)).join(" "), token_type: "Bearer" }; };
    if (form.get("grant_type") === "authorization_code") {
      const one = codes.get(form.get("code"));
      codes.delete(form.get("code"));
      if (!one || one.back !== form.get("redirect_uri") || one.challenge !== sha(form.get("code_verifier") ?? "")) return refuse("invalid_grant");
      const refresh = one.lasting ? "1//" + token() : null;
      if (refresh) grants.set(refresh, one);
      return [200, { ...enter(one), ...(refresh ? { refresh_token: refresh } : {}), ...(one.scopes.includes("openid") ? { id_token: identity(one.account, one.nonce) } : {}) }];
    }
    const one = form.get("grant_type") === "refresh_token" && grants.get(form.get("refresh_token"));
    return one ? [200, enter(one)] : refuse("invalid_grant");
  }

  // ---- The door
  const own = (account, address) => address.split("@")[1] === account.split("@")[1];
  /** A letter as the door writes it. Its format says how much of it comes. */
  const shown = (one, format) => ({ id: one.id, ...(format === "METADATA_ONLY" ? {} : { snippet: String(one.plain ?? "").slice(0, 100), subject: one.subject }), sender: one.from.address, toRecipients: one.to, date: new Date(one.at).toISOString().replace(/\.\d+Z$/, "Z"), labelIds: one.labels,
    addressDisplayNames: [{ emailAddress: one.from.address, displayName: one.from.name }], viewUrl: "https://mail.google.com/mail/#all/" + one.id,
    ...(format === "FULL_CONTENT" ? { ...(one.plain ? { plaintextBody: one.plain } : {}), ...(one.html ? { htmlBody: one.html } : {}), ...(one.files.length ? { attachments: one.files.map((filename, n) => ({ id: "a" + n, filename, mimeType: "application/pdf", partId: String(n + 1) })) } : {}) } : {}) });
  const failed = (status, code, text, reason) => ({ isError: true, content: [{ type: "text", text }], ...(google.tells ? { _meta: { "google.com/error": { code, message: text, status, ...(reason ? { details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason, domain: "mcp.googleapis.com" }] } : {}) } } } : {}) });
  /** Whether its person has to be asked, by the rules of the company, and the question. */
  function questionFor(account, name, values, params, language) {
    const letters = google.accounts[account], sends = name === "send_message", rule = google.policy[sends ? "send" : "read"], binding = sha(JSON.stringify([account, name, values])), key = account + " " + name;
    const outside = sends || google.each ? true : name === "get_message" ? letters.some((one) => one.id === values.messageId && !own(account, one.from.address)) : values.view !== "THREAD_VIEW_IDS_ONLY" && letters.some((one) => !own(account, one.from.address));
    if (rule === "block" && outside) return failed("FAILED_PRECONDITION", 400, "Action could not be completed. Your administrator has blocked third-party agents from performing this action.", "AdminPolicyBlock");
    if (rule === "allow" || !outside || saved.has(key)) return null;
    const choice = params.inputResponses?.[FIELD], state = params.requestState && JSON.parse(params.requestState);
    if (choice && state && asks.get(state.elicitationId) === binding && state.requestBinding === binding) {
      asks.delete(state.elicitationId);
      const said = choice.action === "accept" ? choice.content?.[FIELD] : "DENY_ONCE";
      if (said === "DENY_ONCE") return failed("FAILED_PRECONDITION", 400, "Action canceled. The user declined the confirmation request.", "UserDeniedAction");
      if (said.endsWith("_ALWAYS")) saved.add(key);
      return null;
    }
    const id = token(), words = language.startsWith("es") ? t.question : t.questionInEnglish, choices = ["ALLOW_ONCE", ...rule === "each" ? [] : ["ALLOW_TOOL_ALWAYS"], "DENY_ONCE"];
    asks.set(id, binding);
    return { resultType: "input_required", requestState: JSON.stringify({ elicitationId: id, requestBinding: binding }), inputRequests: { [FIELD]: { method: "elicitation/create", params: { mode: "form", message: (sends ? `**${values.subject}**  \n${values.to.join(", ")}` : words.reads) + google.adds,
      requestedSchema: { type: "object", required: [FIELD], properties: { [FIELD]: { type: "string", title: words.title(name), enum: choices, enumNames: choices.map((one) => words.choices[one]) } } } } } } };
  }
  function use(account, name, values) {
    const letters = google.accounts[account], chosen = (thread) => letters.filter((one) => one.thread === thread).sort((a, b) => a.at - b.at);
    if (name === "send_message") {
      const one = { id: "m-sent-" + (google.sent.length + 1), thread: values.replyThreadId ?? "t-sent-" + (google.sent.length + 1), at: now(), from: { name: "", address: account }, to: values.to, subject: values.subject, plain: values.body, labels: ["SENT"], files: [] };
      google.sent.push({ account, ...values });
      letters.push(one);
      return { id: one.id, threadId: one.thread };
    }
    if (name === "get_message") { const one = letters.find(({ id }) => id === values.messageId); return one ? shown(one, values.messageFormat) : failed("NOT_FOUND", 404, "Requested entity was not found."); }
    if (name === "get_thread") { const all = chosen(values.threadId); return all.length ? { id: values.threadId, messages: all.map((one) => shown(one, values.messageFormat)) } : failed("NOT_FOUND", 404, "Requested entity was not found."); }
    const fits = finderOf(values.query, now(), google.folds), found = [...new Set(letters.filter(fits).map(({ thread }) => thread))].map(chosen).sort((a, b) => b.at(-1).at - a.at(-1).at), start = Number(values.pageToken ?? 0), size = Math.min(values.pageSize ?? 20, 50);
    // Of each one, five and no more.
    return { ...(found.length ? { threads: found.slice(start, start + size).map((all) => (values.view === "THREAD_VIEW_IDS_ONLY" ? { id: all[0].thread } : { id: all[0].thread, messageCount: all.length, messages: all.slice(0, 5).map((one) => shown(one, (values.view ?? "THREAD_VIEW_MINIMAL").replace("THREAD_VIEW_", ""))) })) } : {}),
      ...(found.length > start + size ? { nextPageToken: String(start + size) } : {}), ...(google.omits ? { omittedContent: { omittedReasonCounts: [{ reason: "SUSPICIOUS_SENDER", omittedCount: 1 }] } } : {}) };
  }
  async function door(req, res, body) {
    google.knocks++;
    const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value)), one = access.get(req.headers.authorization?.slice(7)), { id, method, params = {} } = JSON.parse(body), { name, arguments: values = {}, _meta: meta = {} } = params;
    const wrong = (code, message) => json(200, { jsonrpc: "2.0", id, error: { code, message } });
    if (!one || !google.registration.agent) return json(401, { error: { message: "invalid token" } });
    if (req.headers["mcp-protocol-version"] !== VERSION || !["application/json", "text/event-stream"].every((type) => req.headers.accept?.includes(type)) || meta[ABOUT + "protocolVersion"] !== VERSION || !meta[ABOUT + "clientInfo"]?.name || method !== "tools/call" || !Object.hasOwn(NEEDS, name)) return wrong(-32602, "Invalid params");
    google.calls.push({ account: one.account, name, values, choice: params.inputResponses?.[FIELD]?.content?.[FIELD] ?? null });
    google.spent += COST[name] ?? 1;
    if (!one.scopes.some((scope) => NEEDS[name].includes(scope))) return json(403, { error: { message: "The caller does not have permission" } });
    await google.before?.(name, values);
    const fault = google.faults[name], said = (result) => {
      const text = JSON.stringify({ jsonrpc: "2.0", id, result: { resultType: "complete", ...result } });
      if (!google.events) return res.writeHead(200, { "content-type": "application/json" }).end(text);
      return res.writeHead(200, { "content-type": "text/event-stream" }).end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/progress", params: {} })}\n\nevent: message\ndata: ${text}\n\n`);
    };
    if (typeof fault === "number") return json(fault, { error: { message: google.why ?? "fault" } });
    if (fault?.result) return said(fault.result);
    if (fault?.error) return wrong(fault.error.code, fault.error.message);
    const question = questionFor(one.account, name, values, params, req.headers["accept-language"] ?? "en-US");
    if (question?.resultType && !meta[ABOUT + "clientCapabilities"]?.elicitation) return wrong(-32021, "Action could not be completed. This action requires user confirmation, which this client does not support.");
    if (question) return said(question);
    const done = use(one.account, name, values);
    // It has done it, and nobody hears the answer.
    if (fault === "cut") return res.destroy();
    return said(done.isError ? done : { content: [{ type: "text", text: JSON.stringify(done) }], structuredContent: done });
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { pathname, searchParams } = new URL(req.url, "http://x"), body = Buffer.concat(chunks).toString(), json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    try {
      if (pathname === "/o/oauth2/v2/auth") return page(req, res, searchParams, req.method === "POST" ? new URLSearchParams(body) : null);
      if (req.method === "POST" && pathname === "/token") {
        if (google.faults.token) return json(google.faults.token, {});
        const said = keys(new URLSearchParams(body));
        await google.signed?.(said);
        return json(...said);
      }
      // Whose the account of a key for now is.
      if (req.method === "GET" && pathname === "/v1/userinfo") {
        const one = access.get((req.headers.authorization ?? "").replace("Bearer ", ""));
        return one ? json(200, JSON.parse(Buffer.from(identity(one.account).split(".")[1], "base64url"))) : json(401, { error: "invalid_token" });
      }
      if (req.method === "POST" && pathname === "/revoke") {
        const key = new URLSearchParams(body).get("token"), one = grants.get(key) ?? access.get(key);
        if (google.faults.revoke) return json(google.faults.revoke, {});
        if (!one) return json(400, { error: "invalid_token" });
        google.forget(one.account);
        return json(200, {});
      }
      if (req.method === "POST" && pathname === "/mcp/v1") return await door(req, res, body);
      return json(404, {});
    } catch (error) { google.wrong = error; json(500, { error: { message: "wrong" } }); }
  });
  server.listen(port, host);
  await once(server, "listening");
  const at = origin ?? "http://127.0.0.1:" + server.address().port;
  google.places = { authorize: at + "/o/oauth2/v2/auth", token: at + "/token", revoke: at + "/revoke", userinfo: at + "/v1/userinfo", door: at + "/mcp/v1" };
  google.saved = saved;
  google.stop = () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return google;
}
