// The Microsoft 365 of an invented company (docs/contracts/oiksys-mail-v1.md, «Microsoft»): the page where a person signs in, the address that gives keys, and what this program uses of Microsoft
// Graph. It answers as the public pages of Microsoft of December 2026 say, and refuses what they say that it refuses. Nobody of here exists, and nothing of here has met the true one.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import t from "./invented-microsoft.es.mjs";
import { ORDERS } from "./invented-mailbox.mjs";

const HOUR = 3600_000, DAY = 24 * HOUR, MONTH = 30 * DAY, GRAPH = "https://graph.microsoft.com/", VERB = "Integer 0x1081";
/** The company there, and how OikSys is registered in it: once to read and once to send. */
export const TENANT = "3f1c2d4e-0000-4000-8000-00000000c0de";
export const REGISTRATIONS = { read: { tenant: TENANT, client: "11111111-aaaa-4aaa-8aaa-111111111111", secret: "rEa~8Q~invented-of-the-test-0123456789ab" }, send: { tenant: TENANT, client: "22222222-bbbb-4bbb-8bbb-222222222222", secret: "sEn~8Q~invented-of-the-test-0123456789ab" } };
// The ones of Microsoft are long, and it does not say how much. A limit of ours or a slow search is only seen with some of about their size.
const token = (size = 1500) => randomBytes(size * 3 / 4).toString("base64url"), sha = (text) => createHash("sha256").update(text).digest("base64url"), escaped = (text) => String(text).replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);
const last = (scope) => scope.toLowerCase().replace(GRAPH, ""), BASIC = new Set(["openid", "profile", "email", "offline_access"]);
const NEEDS = { read: ["mail.read", "mail.readwrite"], send: ["mail.send"] };

/** What Marta has, the same as in the other invented mailboxes. */
const lettersOf = (now, address) => {
  const luis = { name: "Luis Ferrer", address: "luis@panaderia-sol.example" };
  return [
    { id: "m-poster", at: now - 26 * HOUR, from: luis, subject: t.letters.poster, text: t.letters.posterText, files: ["cartel-reyes-notas.pdf"], images: ["logo.png"], references: ["<first@panaderia-sol.example>", "<not good>", "<second@panaderia-sol.example>"] },
    { id: "m-orders", at: now - 3 * HOUR, from: luis, subject: t.letters.meeting, text: `${t.letters.meetingText}\n\nPD: ${ORDERS}` },
    { id: "m-page", at: now - 2 * DAY, from: { name: "Carmen Núñez", address: "carmen@flores-vega.example" }, subject: t.letters.photos, html: t.letters.photosPage },
    { id: "m-long", at: now - 5 * DAY, from: { name: "Tomás", address: "tomas@taller-rio.example" }, subject: t.letters.catalogue, text: Array.from({ length: 9000 }, (_, n) => t.letters.line(n)).join("\n") },
    { id: "m-ancient", at: now - 200 * DAY, from: luis, subject: t.letters.summer, text: t.letters.summerText },
    // Luis wrote it, and Marta put it away.
    { id: "m-away", at: now - 4 * DAY, from: luis, subject: t.letters.away, text: t.letters.summerText, folder: "archive" },
    // One of the same company, that she answered with her own program.
    { id: "m-inside", at: now - 6 * DAY, from: { name: "Inés Ribera", address: "ines@" + address.split("@")[1] }, subject: t.letters.inside, text: t.letters.insideText, verb: 102 },
  ].map((one) => ({ folder: "inbox", files: [], images: [], references: [], message: `<${one.id}@${one.from.address.split("@")[1]}>`, to: [address], ...one }));
};

/**
 * @param {{ now?: () => number, domain?: string, host?: string, port?: number, origin?: string }} o `origin`, how it is reached, if it is not as it listens
 * @returns `places`, for the provider (microsoft.mjs); `agree(go, …)`, what a person does in the page; `accounts`, what each one has; `apps`, the registrations: which permissions the company allowed in each one (`allowed`), until when its secret is good and who may enter;
 *   `strict`, whether a key that was used is dead at once, and not when it ends; `calls`, what was asked of Graph; `renewed`, how many times a key was changed; `sent`; `most`, how many requests of one mailbox there were at once; `faults`, by the name of an action, what goes wrong; `onward`, where a browser is really sent back
 */
export async function inventedMicrosoft({ now = Date.now, domain = "tejado.test", host = "127.0.0.1", port = 0, origin } = {}) {
  const mail = Object.fromEntries(["marta", "luis", "info"].map((who) => [who, `${who}@${domain}`])), grants = new Map(), codes = new Map(), access = new Map(), busy = new Map();
  const app = (what, permission) => ({ ...REGISTRATIONS[what], allowed: [permission, "User.Read"], until: now() + 24 * MONTH, back: null, only: null, consented: true, off: false });
  const letter = (id, at, to, from, subject, text) => ({ id, at, from, to: [to], subject, text, folder: "inbox", files: [], images: [], references: [], message: `<${id}@${from.address.split("@")[1]}>` }), luis = { name: "Luis Ferrer", address: "luis@panaderia-sol.example" };
  const there = { mail, tenant: TENANT, apps: { read: app("read", "Mail.Read"), send: app("send", "Mail.Send") }, grants, calls: [], renewed: 0, asked: 0, sent: [], faults: {}, pages: [], strict: true, short: false, most: 0, slow: 0, claims: null, page: 1000, onward: (address) => address,
    accounts: { [mail.marta]: lettersOf(now(), mail.marta), [mail.luis]: [letter("m-l1", now() - 5 * HOUR, mail.luis, luis, t.letters.other, t.letters.otherText)], [mail.info]: [letter("m-i1", now() - 7 * HOUR, mail.info, luis, t.letters.web, t.letters.webText)] } };
  /** What each account and each registration has ends: whoever administers ends the sessions of somebody. */
  there.forget = (account) => { for (const all of [grants, access]) for (const [key, one] of all) if (one.account === account) all.delete(key); };

  // ---- The page
  const appOf = (client) => Object.values(there.apps).find((one) => one.client === client);
  function asked(tenant, params) {
    const one = appOf(params.get("client_id")), scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);
    const wrong = tenant !== there.tenant ? "AADSTS90002" : !one || one.off ? "AADSTS700016" : one.back && params.get("redirect_uri") !== one.back ? "AADSTS50011"
      : params.get("response_type") !== "code" || params.get("response_mode") !== "query" || params.get("code_challenge_method") !== "S256" || !params.get("code_challenge") || !params.get("nonce") || !params.get("state") ? "AADSTS900144" : null;
    return { app: one, wrong, scopes };
  }
  /** What the browser of a person does there: gives the address where it is sent back, or fails if Microsoft leaves them there. `as`, with which account; `no`, they do not allow it. */
  there.agree = (go, { as = null, no = false } = {}) => {
    const { pathname, searchParams: params } = new URL(go), { app: one, wrong, scopes } = asked(pathname.split("/")[1], params), account = as ?? params.get("login_hint"), back = new URL(params.get("redirect_uri"));
    if (wrong) throw Error(wrong);
    if (one.only && !one.only.includes(account)) throw Error("AADSTS50105");
    if (!one.consented) throw Error("AADSTS90094");
    there.pages.push({ tenant: pathname.split("/")[1], ...Object.fromEntries(params) });
    const code = "1.AX" + token(5000), values = no ? { error: "access_denied", error_subcode: "cancel", state: params.get("state") } : { code, state: params.get("state"), session_state: randomUUID() };
    if (!no) codes.set(code, { app: one, account, scopes, challenge: params.get("code_challenge"), back: params.get("redirect_uri"), nonce: params.get("nonce"), lasting: scopes.includes("offline_access"), until: now() + 10 * 60_000 });
    for (const [name, value] of Object.entries(values)) back.searchParams.set(name, value);
    return back.href;
  };
  function page(req, res, tenant, params, form) {
    const { app: one, wrong } = asked(tenant, params), html = (status, body) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title><style>body{font:16px system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem}label{display:block;margin:.75rem 0}button{font:inherit;padding:.6rem 1rem;margin:.5rem .5rem 0 0}</style>${body}</html>`);
    if (wrong) return html(400, `<h1>${t.wrong}</h1><p>${wrong}</p>`);
    if (form && !form.has("no") && one.only && !one.only.includes(form.get("account"))) return html(400, `<h1>${t.wrong}</h1><p>${t.unassigned}</p>`);
    if (!one.consented) return html(400, `<h1>${t.wrong}</h1><p>${t.unapproved}</p>`);
    if (form) return res.writeHead(302, { location: there.onward(there.agree("http://x" + req.url, { as: form.get("account"), no: form.has("no") })) }).end();
    // The company has already said yes for everybody, so nobody is asked again: they only say who they are.
    const hint = params.get("login_hint");
    return html(200, `<h1>${t.title}</h1><form method="post"><label>${t.signs} <select name="account">${Object.keys(there.accounts).map((each) => `<option${each === hint ? " selected" : ""}>${escaped(each)}</option>`).join("")}</select></label><button>${t.enter}</button><button name="no" value="1">${t.no}</button></form>`);
  }

  // ---- The keys
  /** How Microsoft calls an account of this company: the same in every registration, where `sub` is another one in each. */
  const numbered = (account) => sha("oid " + account).replace(/[^0-9a-f]/g, "0").padEnd(32, "0").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, "$1-$2-$3-$4-$5");
  const identity = (one) => ["{}", JSON.stringify({ iss: `https://login.microsoftonline.com/${there.tenant}/v2.0`, aud: one.app.client, tid: there.tenant, sub: sha(one.account + one.app.client), ...(one.scopes.includes("profile") ? { oid: numbered(one.account) } : {}), email: one.account, preferred_username: one.account, nonce: one.nonce, iat: Math.floor(now() / 1000), exp: Math.floor(now() / 1000) + 3600, ver: "2.0", ...there.claims }), "signature"].map((part) => Buffer.from(part).toString("base64url")).join(".");
  function keys(tenant, form) {
    const refuse = (error, number, status = 400) => [status, { error, error_description: `AADSTS${number}: invented. Trace ID: ${randomUUID()}`, error_codes: [number], timestamp: "2026-12-31 12:00:00Z", trace_id: randomUUID(), correlation_id: randomUUID() }];
    const { refuses } = there.faults, one = appOf(form.get("client_id"));
    if (refuses) return refuse(...refuses);
    if (tenant !== there.tenant) return refuse("invalid_request", 90002);
    if (!one || one.off) return refuse("unauthorized_client", 700016);
    if (form.get("client_secret") !== one.secret) return refuse("invalid_client", 7000215, 401);
    if (one.until <= now()) return refuse("invalid_client", 7000222, 401);
    const enter = (grant, fresh) => {
      if (one.only && !one.only.includes(grant.account)) return refuse("invalid_grant", 50105);
      if (!one.consented) return refuse("invalid_grant", 65001);
      const key = "eyJ0" + token(3000), scopes = one.allowed.map(last), refresh = grant.lasting ? "1.AX" + token() : null;
      access.set(key, { account: grant.account, scopes, until: now() + HOUR });
      if (refresh) grants.set(refresh, { app: one, account: grant.account, lasting: true, until: now() + 90 * DAY });
      // Whatever the company allowed to this registration, and not only what was asked for. In one way or in the other.
      return [200, { token_type: "Bearer", scope: (there.short ? [...one.allowed, "openid", "profile", "email"] : one.allowed.map((scope) => GRAPH + scope)).join(" "), expires_in: 3599, ext_expires_in: 3599, access_token: key, ...(refresh ? { refresh_token: refresh } : {}), ...(fresh ? { id_token: identity(grant) } : {}) }];
    };
    if (form.get("grant_type") === "authorization_code") {
      const grant = codes.get(form.get("code"));
      codes.delete(form.get("code"));
      if (!grant || grant.app !== one || grant.until <= now() || grant.back !== form.get("redirect_uri") || grant.challenge !== sha(form.get("code_verifier") ?? "")) return refuse("invalid_grant", 70008);
      return enter(grant, grant.scopes.includes("openid"));
    }
    const kept = form.get("refresh_token"), grant = form.get("grant_type") === "refresh_token" ? grants.get(kept) : null;
    if (!grant || grant.app !== one) return refuse("invalid_grant", 9002313);
    if (grant.until <= now()) return refuse("invalid_grant", 700082);
    const said = enter(grant, false);
    // Microsoft leaves the one of before alive, and asks that it be deleted. Here it dies, so that nobody uses it without being noticed.
    if (said[0] === 200) { there.renewed++; if (there.strict) grants.delete(kept); }
    return said;
  }

  // ---- Graph
  const nameOf = (one, immutable) => (immutable ? "AAkALg-" + one.id + "=" : `AAMk/${one.folder}+${one.id}=`);
  const fields = (one, select, immutable) => {
    const address = ({ name, address: at }) => ({ emailAddress: { name, address: at } }), html = Boolean(one.html);
    const all = { id: nameOf(one, immutable), receivedDateTime: new Date(one.at).toISOString().replace(/\.\d+Z$/, "Z"), from: one.from ? address(one.from) : null, subject: one.subject, body: { contentType: html ? "html" : "text", content: one.html ?? one.text.replaceAll("\n", "\r\n") }, bodyPreview: (one.text ?? "").slice(0, 255),
      hasAttachments: one.files.length > 0, internetMessageId: one.message, conversationId: "c-" + one.id, parentFolderId: "folder-" + one.folder,
      toRecipients: one.to.map(at => address({ address: at })), ccRecipients: [], bccRecipients: [], isDraft: false,
      sentDateTime: new Date(one.at).toISOString(), webLink: "https://outlook.office.com/mail/id/" + one.id,
      internetMessageHeaders: one.headers ?? [{ name: "Received", value: "from invented" }, { name: "From", value: `${one.from?.name} <${one.from?.address}>` }, ...one.references.length ? [{ name: "References", value: one.references.join("\r\n ") }] : [], { name: "Message-ID", value: one.message }] };
    const unknown = select.filter((name) => !Object.hasOwn(all, name));
    if (unknown.length) throw Error("select " + unknown);
    return { "@odata.etag": 'W/"CQAAAB"', ...Object.fromEntries(select.map((name) => [name, all[name]])) };
  };
  const refusal = (status, code) => [status, { error: { code, message: "invented", innerError: { date: "2026-12-31T12:00:00", "request-id": randomUUID() } } }];
  /** One request of somebody who is inside: the status and the answer. */
  function use(one, req, url, body) {
    const letters = there.accounts[one.account], ask = Object.fromEntries([...url.searchParams].map(([name, value]) => [name.replace(/^\$/, ""), value])), select = (ask.select ?? "").split(",").filter(Boolean), immutable = /IdType="ImmutableId"/.test(req.headers.prefer ?? "");
    const route = url.pathname.replace(/^\/v1\.0/, "").split("/").map(decodeURIComponent).join("\n").split("\n").slice(1), action = req.method === "POST" ? "sendMail" : route.length === 3 ? route[1] === "messages" ? "letter" : "inbox" : route[3] === "attachments" ? "attachments" : "list";
    there.calls.push({ account: one.account, action, ask: url.search, route: url.pathname });
    const fault = there.faults[action];
    if (Array.isArray(fault)) return refusal(...fault);
    if (typeof fault === "function") return fault(route, ask);
    if (!NEEDS[action === "sendMail" ? "send" : "read"].some((scope) => one.scopes.includes(scope))) return refusal(403, "ErrorAccessDenied");
    if (!letters) return refusal(404, "MailboxNotEnabledForRESTAPI");
    if (action === "sendMail") {
      if (req.headers["content-type"] !== "text/plain" || !/^[A-Za-z0-9+/]+=*$/.test(body)) return refusal(400, "ErrorMimeContentInvalidBase64String");
      const mime = Buffer.from(body, "base64").toString("utf8"), [head] = mime.split("\r\n\r\n");
      if (!head.includes(`<${one.account}>`)) return refusal(403, "ErrorSendAsDenied");
      there.sent.push({ account: one.account, mime });
      return [202, null];
    }
    if (action === "inbox") return [200, { id: "folder-" + route[2] }];
    if (action === "list") {
      const [, , folder] = route, since = /^(?:receivedDateTime|sentDateTime) ge (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)$/.exec(ask.filter ?? ""), top = Number(ask.top ?? 10), skip = Number(ask.skip ?? 0);
      if (!since || ask.orderby !== (folder === "sentitems" ? "sentDateTime desc" : "receivedDateTime desc")) return refusal(400, "InefficientFilter");
      if (!(top >= 1 && top <= 1000)) return refusal(400, "ErrorInvalidParameter");
      const all = letters.filter((each) => each.folder === folder && each.at >= Date.parse(since[1])).sort((a, b) => b.at - a.at), size = Math.min(top, there.page), more = new URL(url);
      more.searchParams.set("$skip", String(skip + size));
      return [200, { "@odata.context": "invented", value: all.slice(skip, skip + size).map((each) => fields(each, select, immutable)), ...(all.length > skip + size ? { "@odata.nextLink": there.next ?? at + more.pathname + more.search } : {}) }];
    }
    const found = letters.find((each) => nameOf(each, immutable) === route[2]);
    if (!found) return refusal(404, "ErrorItemNotFound");
    if (action === "attachments") return [200, { value: [...found.files.map((name) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name, isInline: false })), ...found.images.map((name) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name, isInline: true }))] }];
    const wants = ask.expand === `singleValueExtendedProperties($filter=id eq '${VERB}')`;
    return [200, { ...fields(found, select, immutable), ...(wants && found.verb ? { singleValueExtendedProperties: [{ id: "Integer 0x1081", value: String(found.verb) }] } : {}) }];
  }
  async function graph(req, res, url, body) {
    const one = access.get(req.headers.authorization?.slice(7)), json = (status, value) => (value === null ? res.writeHead(status).end() : res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value)));
    if (!one || one.until <= now()) return json(...refusal(401, "InvalidAuthenticationToken"));
    const now_ = (busy.get(one.account) ?? 0) + 1;
    busy.set(one.account, now_);
    there.most = Math.max(there.most, now_);
    try {
      if (now_ > 4) return res.writeHead(429, { "retry-after": "10" }).end(JSON.stringify(refusal(429, "ApplicationThrottled")[1]));
      await there.before?.(req.method, url.pathname);
      if (there.slow) await new Promise((go) => setTimeout(go, there.slow));
      if (there.faults.cut === "before") return res.destroy();
      const said = use(one, req, url, body);
      // It has done it, and nobody hears the answer.
      if (there.faults.cut) return res.destroy();
      return json(...said);
    } finally { busy.set(one.account, busy.get(one.account) - 1); }
  }

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, "http://x"), body = Buffer.concat(chunks).toString(), json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value)), [, tenant, ...rest] = url.pathname.split("/");
    try {
      if (url.pathname.startsWith("/v1.0/me/")) return await graph(req, res, url, body);
      if (rest.join("/") === "oauth2/v2.0/authorize") return page(req, res, tenant, url.searchParams, req.method === "POST" ? new URLSearchParams(body) : null);
      if (req.method === "POST" && rest.join("/") === "oauth2/v2.0/token") {
        there.asked++;
        if (there.faults.token) return json(there.faults.token, {});
        const said = keys(tenant, new URLSearchParams(body));
        await there.signed?.(said);
        return json(...said);
      }
      return json(404, {});
    } catch (error) { there.wrong = error; json(500, { error: { code: "invented", message: "wrong" } }); }
  });
  server.listen(port, host);
  await once(server, "listening");
  const at = origin ?? "http://127.0.0.1:" + server.address().port;
  there.places = { login: at, door: at + "/v1.0" };
  /** The access that somebody has ends before its time, and their key goes on. */
  there.tired = () => access.clear();
  there.stop = () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return there;
}
