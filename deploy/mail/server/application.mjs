// Buzón, a reviewed application of the standalone server (docs/contracts/oiksys-mail-v1.md). It has neither a key nor a way to a mail server:
// it sends whoever opens it to the page of their mailbox, and gives the agent of a person what the way out of the mail has read for them.
import { createPublicKey, verify } from "node:crypto";
import t from "./es.mjs";

const PAGE = "/buzon/", LETTERS = "/api/buzon/v1/cartas", HOME = "/api/buzon/v1/inicio", OPERATION = "mail.written-by@1", HOMES = "mail.home@1";
const MESSAGES = "/api/buzon/v1/mensajes", RECENT = "mail.recent@1";
// What an agent prepares and its person sends: the answer to a letter, and a new one. Each has the three addresses of its card (oiksys-modulo.json).
const SENDS = { "mail.reply@1": ["propuesta", "aprobada", "hecha"], "mail.write@1": ["carta", "carta-aprobada", "carta-hecha"] };
// The gateway and the portal wait twelve seconds.
const READ = 11_500;
const part = (text) => JSON.parse(Buffer.from(text, "base64url")), refuse = (status, code) => { throw Object.assign(Error(code), { status, code }); };
/** The day and the hour in the time zone of the company, which the installer gives to each container. */
const when = (iso) => { const at = new Date(iso), two = (n) => String(n).padStart(2, "0"); return { date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, time: `${two(at.getHours())}:${two(at.getMinutes())}` }; };
const joined = (names, most) => { const text = names.join(", "); return !text ? null : text.length <= most ? text : text.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, "") + "…"; };

const checkOf = (check, by) => check === "passed" && by ? t.passed(by) : check === "failed" ? t.failed : t.unknown;

/** A letter as the agent gets it. What somebody from outside wrote says so in the manifest, and the portal puts it apart. */
export const itemOf = ({ ref, mailbox, at, secret, from, sender_check, signed_by, subject, text, attachments, answered, answered_at }) => ({
  id: ref, mailbox, ...when(at), ...(secret ? { sender_check: t.unknown, note: t.secret, name: null, address: null, subject: null, text: null, attachments: null }
    : { sender_check: checkOf(sender_check, signed_by), note: [text?.truncated && t.truncated, answered && t.answered[answered](answered_at && when(answered_at))].filter(Boolean).join(" ") || null, name: from.name || null, address: from.address || null,
      subject: subject || null, text: text?.body || null, attachments: joined(attachments, 2048) }) });

/** What Inicio shows to whoever administers, while there is something: a registration of the company that ends in less than a month, or that its provider does not take any more. */
export const rowOf = ({ provider, name, what, until, stopped }) => ({ id: `aviso.registro.${provider}.${what}`, title: t.registration[stopped ? "stopped" : "ends"][what](name), due: stopped ? null : until, context: t.registration[stopped ? "again" : "about"](name) });

/** @param {{ app: string, issuer: string, jwk: object, authorization: string, base?: string, mail?: string, now?: () => number }} o `authorization`, the credential of this application; `mail`, where its way out listens */
export function mailbox({ app, issuer, jwk, authorization, base = "http://proxy:8081/internal/", mail = "http://way-out:8082/letters", now = Date.now }) {
  const key = createPublicKey({ format: "jwk", key: jwk });
  function passOf(token = "") {
    try {
      const [header, claims, signature, ...rest] = token.split("."), { alg, kid, typ } = part(header), pass = part(claims), at = Math.floor(now() / 1000);
      if (!rest.length && alg === "RS256" && kid === jwk.kid && typ === "oiksys.identity.v1+jwt" && verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
        && pass.aud === app && pass.iss === issuer && pass.iat === pass.nbf && pass.nbf <= at && pass.exp > at && pass.exp - pass.iat <= 15) return pass.member_type === "team" ? pass : refuse(403, "forbidden");
    } catch (error) { if (error.status) throw error; }
    return refuse(401, "authentication_required");
  }
  /** What the way out of the mail has read for whoever has this pass. It asks the portal who that is and of whom they ask: from here it takes nothing. */
  async function letters(req, pass) {
    if (pass.canal !== "agent" || pass.operation !== OPERATION) refuse(403, "forbidden");
    const response = await fetch(mail, { headers: { "X-Oiksys-Identity": req.headers["x-oiksys-identity"] }, redirect: "error", signal: AbortSignal.timeout(READ) });
    if ([401, 403].includes(response.status)) refuse(response.status, "forbidden");
    if (!response.ok) throw Error();
    const { status, letters } = await response.json();
    return { operation: OPERATION, status, items: letters.map(itemOf) };
  }
  /** One live read, two presentations. No mailbox, address, name or search can be supplied here. */
  async function messages(req, pass) {
    const agent = pass.canal === "agent" && pass.operation === RECENT && req.url === MESSAGES;
    const asked = /^\?client=(cl_[0-9a-hjkmnp-tv-z]{26})$/.exec(req.url.slice(MESSAGES.length))?.[1];
    if (!agent && (pass.canal !== undefined || pass.herramienta !== undefined || !asked)) refuse(403, "forbidden");
    const response = await fetch(new URL("/recent" + (agent ? "" : "?client=" + asked), mail), {
      headers: { "X-Oiksys-Identity": req.headers["x-oiksys-identity"] }, redirect: "error", signal: AbortSignal.timeout(READ),
    });
    if ([401, 403, 404].includes(response.status)) refuse(404, "not_found");
    if (!response.ok) throw Error();
    const { client, status, letters } = await response.json();
    const messages = letters.map(({ sender_check, signed_by, ...row }) => ({
      ...row, signature: row.mine ? null : sender_check ?? "unknown", sender_check: row.mine ? null : checkOf(sender_check, signed_by),
    }));
    if (agent) return { operation: RECENT, status, items: messages.map(({ at, mine, people, about, text, opens, sender_check }) => ({
      client: { id: client }, ...when(at), direction: mine ? "sent" : "received", contact: joined(people, 200), sender_check,
      subject: about || null, text: text || null, open: opens?.href ?? null, opens: opens ? opens.exact ? "message" : "mailbox" : null,
    })) };
    if (client !== asked || status === "not_connected") refuse(404, "not_found");
    if (!["complete", "incomplete"].includes(status)) throw Error();
    return { schema_version: "oiksys-work.v1", client_id: client, messages, ...(status === "incomplete" ? { incomplete: true } : {}) };
  }
  /** Nobody else has anything here, and with nothing to say Inicio is as if Buzón gave it no rows. To an agent, that has no page, it says that there are none. */
  async function home(req, agent) {
    const response = await fetch(new URL("/home", mail), { headers: { "X-Oiksys-Identity": req.headers["x-oiksys-identity"] }, redirect: "error", signal: AbortSignal.timeout(READ) });
    if (response.status === 404) return agent ? { schema_version: "oiksys-work.v1", items: [] } : refuse(404, "not_found");
    if (!response.ok) throw Error();
    return { schema_version: "oiksys-work.v1", items: (await response.json()).registrations.map(rowOf) };
  }
  // The program never supplies the recipient, the letter or the text to the way out.
  async function send(req, pass, path) {
    const [prepared, approved, done] = SENDS[pass.operation].map((name) => "/api/buzon/v1/" + name);
    const prepare = pass.canal === "agent" && req.method === "POST" && path === prepared;
    const submit = pass.canal === "approved" && req.method === "POST" && path === approved;
    const check = pass.canal === "approved" && req.method === "GET" && req.url === done + "?id=" + pass.approved_part;
    if (!prepare && !submit && !check) refuse(403, "forbidden");
    const response = await fetch(new URL("/reply", mail), { method: req.method, headers: { "X-Oiksys-Identity": req.headers["x-oiksys-identity"] }, redirect: "error", signal: AbortSignal.timeout(READ) });
    return [response.status, await response.json()];
  }
  return async (req, res) => {
    const [path] = req.url.split("?"), json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    try {
      if (path === "/api/buzon/salud") {
        // The installer tries a new version from this network, by the name of its container and with the gateway away: there it only says that it is up.
        // From anywhere else the question comes through the gateway, and it is good only if it can also ask who is who.
        const portal = req.headers.host === `app-${app}:8080` || await fetch(base + "permisos/v1/personas/00000000-0000-4000-8000-000000000000", { headers: { authorization }, signal: AbortSignal.timeout(3000) }).then(async (one) => { await one.body?.cancel(); return one.ok; }, () => false);
        return json(portal ? 200 : 503, { ok: portal });
      }
      const pass = passOf(req.headers["x-oiksys-identity"]);
      if (Object.hasOwn(SENDS, pass.operation ?? "")) return json(...await send(req, pass, path));
      if (!["GET", "HEAD"].includes(req.method)) refuse(405, "method_not_allowed");
      if (path === LETTERS && req.method === "GET") return json(200, await letters(req, pass));
      if (path === MESSAGES && req.method === "GET") return json(200, await messages(req, pass));
      const agent = pass.canal === "agent" && pass.operation === HOMES && path === HOME;
      if (pass.canal !== undefined && !agent || pass.herramienta !== undefined) refuse(403, "forbidden");
      if (path === HOME && req.method === "GET") return json(200, await home(req, agent));
      if (path === PAGE) return res.writeHead(302, { location: PAGE + "_key/", "cache-control": "private, no-store" }).end();
      if (path === "/api/buzon/v1/buzon") return json(200, { page: PAGE + "_key/" });
      refuse(404, "not_found");
    } catch (error) { json(error.status ?? 503, { error: { code: error.status ? error.code : "unavailable" } }); }
  };
}
