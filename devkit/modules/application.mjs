// oiksys-modulo.v1, installation application. No module code is imported or run.
// The same reader can be used by the standalone kit with a copy of the installation.
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BUILT_INS, RESERVED } from "./catalogue.mjs";

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const plain = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
const id = value => typeof value === "string" && /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(value) && !Object.hasOwn(Object.prototype, value);
const check = (ok, field) => { if (!ok) throw new Error(field); };
function fields(value, name, required, optional = []) {
  check(object(value), name || "manifest");
  const prefix = name ? name + "." : "";
  for (const key of required) check(Object.hasOwn(value, key), prefix + key);
  for (const key of Object.keys(value)) check(required.includes(key) || optional.includes(key), prefix + JSON.stringify(key));
}
const unique = (values, valid, max = 50) => Array.isArray(values) && values.length <= max
  && values.every(valid) && new Set(values).size === values.length;

// A root path also owns /api/<path>/. Never let an application take an existing
// route, an identity purpose or a built-in permission even when it has no page.
const reserved = new Set([...RESERVED, ...BUILT_INS.flatMap(m => [m.id, m.path]),
  "bff", "proxy", "oiksys", "oiksys-home", "oiksys-activity", "oiksys-pages", "oiksys-sonda", "oiksys-mcp-connect", "oiksys-plane-mcp-credential", "herramienta",
  "capacidades", "whatsapp-binding", "kit", "inicio", "movil", "bienvenida", "art", "ads", "boards",
  "next", "apps", "clients", "clientes", "sections", "views", "company", "conectar", "conexiones", "brand", "vendor", "webs", "app-webs", "guia-webs",
  "login", "logout", "healthz", "herramientas", "shell", "aplicaciones", "guias", "noticias", "incidencias", "tu-proyecto",
  "problems", "profile", "roles", "tools", "tray", "bandeja", "paid-media", "estudio", "piezas", "planificador", "resultados", "home", "plan", "administration", "permisos", "identity", "auth", "admin", "administracion", "studio", "results", "paid"]);

const titleKey = title => title.trim().normalize("NFKC").toLowerCase();
const builtInTitles = new Set([...BUILT_INS.flatMap(m => [m.id, m.label].filter(Boolean)), "Administración", "Incidencias", "Correo", "Clientes"].map(titleKey));

export const availableName = name => id(name) && !reserved.has(name);

// What an application needs from outside (oiksys.way-out.v1, section 1). The routes are whole: what is not written here does not go out.
const outRoute = (value, fixed) => typeof value === "string" && value.length <= 200 && /^(?:\/(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*|\{espacio\}|\{proyecto\}|\*))+\/?$/.test(value)
  && value.split("{proyecto}").length === (fixed ? 1 : 2) && value.split("{espacio}").length <= 2 && (!fixed || !/[{*]/.test(value));
const field = value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value) && !Object.hasOwn(Object.prototype, value);
// The only company reader so far. The entire query is part of the approval, including nested fields.
// The way out supplies the account, dates and the continuation cursor. No caller supplies a query.
const companyReads = [
  ["/act_{cuenta}", "fields=id,account_id,currency"],
  ["/act_{cuenta}/ads", "fields=id,account_id,campaign{id,name},adset_id,effective_status,creative{id,title,body,image_url}&limit=1"],
  ["/act_{cuenta}/insights", "fields=account_id,ad_id,date_start,date_stop,spend,impressions,clicks,actions,action_values&level=ad&time_increment=1&limit=20&time_range={fechas}"],
  ["/act_{cuenta}/ads", "fields=id,account_id,campaign{id,name},adset_id,adset{start_time,end_time},effective_status,creative{id,title,body,image_url,video_id,object_story_spec}&limit=4"],
  ["/act_{cuenta}/insights", "fields=account_id,ad_id,date_start,date_stop,spend,impressions,clicks,actions,action_values&level=ad&time_increment=1&limit=100&time_range={fechas}"],
];
function wayOut(out, actions, application) {
  const at = "servidor.salida";
  fields(out, at, ["programa", "rutas", "clave"]);
  check(plain(out.programa, 60) && !/oiksys|nexo/i.test(out.programa), at + ".programa");
  check(Array.isArray(out.rutas) && out.rutas.length >= 1 && out.rutas.length <= 20, at + ".rutas");
  if (out.clave?.de === "empresa") {
    fields(out.clave, at + ".clave", ["de", "cabecera", "red", "imagenes"]);
    check(application === "adverts" && actions.includes("leer") && out.clave.cabecera === "Authorization"
      && out.clave.red === "Meta" && out.clave.imagenes === "/pictures/", at + ".clave");
    // The portal is updated before the application. Keep the three original queries intact.
    check(out.rutas.length === 3 || out.rutas.length === companyReads.length, at + ".rutas");
    for (const [i, route] of out.rutas.entries()) {
      fields(route, at + ".rutas", ["metodo", "ruta", "accion", "query"]);
      const [path, query] = companyReads[i];
      check(route.metodo === "GET" && route.accion === "leer" && route.ruta === path && route.query === query, at + ".rutas");
    }
    return out;
  }
  for (const route of out.rutas) {
    const reads = route?.metodo === "GET";
    fields(route, at + ".rutas", ["metodo", "ruta", reads ? "accion" : "campos"]);
    check(["GET", "POST", "PUT", "PATCH", "DELETE"].includes(route.metodo) && outRoute(route.ruta), at + ".rutas");
    check(reads ? actions.includes(route.accion) : object(route.campos) && Object.keys(route.campos).length > 0
      && Object.entries(route.campos).every(([name, action]) => field(name) && actions.includes(action)), at + ".rutas");
  }
  check(new Set(out.rutas.map(route => route.metodo + route.ruta)).size === out.rutas.length, at + ".rutas");
  const key = out.clave;
  fields(key, at + ".clave", ["de", "cabecera", "quien", "crear", "pasos"]);
  check(key.de === "persona", at + ".clave.de");
  check(typeof key.cabecera === "string" && /^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key.cabecera)
    && !/^(?:accept|connection|content-.*|cookie|expect|host|keep-alive|te|trailer|transfer-encoding|upgrade)$/i.test(key.cabecera), at + ".clave.cabecera");
  // Optional: the words with which the program itself says that a key is of no use, as { field: text }.
  const { rechazo, ...whose } = key.quien ?? {}, words = rechazo === undefined ? null : object(rechazo) ? Object.entries(rechazo) : [];
  check(!words || words.length === 1 && field(words[0][0]) && plain(words[0][1], 200), at + ".clave.quien.rechazo");
  fields(words ? whose : key.quien, at + ".clave.quien", ["ruta", "id", "nombre", "correo"]);
  check(outRoute(key.quien.ruta, true) && [key.quien.id, key.quien.nombre, key.quien.correo].every(field), at + ".clave.quien");
  check(outRoute(key.crear, true), at + ".clave.crear");
  check(unique(key.pasos, step => plain(step, 280), 6) && key.pasos.length, at + ".clave.pasos");
  return out;
}
/** Whether whoever installs may accept this address for what is declared. The installer only takes `http:` in a rehearsal. */
// The mail of a person, or of the company (oiksys.mail.v1, section 1). What is read of it is written in that contract, and not here.
const MAIL_STATUSES = ["not_connected", "reconnect", "not_allowed", "registration_expired", "try_later", "needs_confirmation", "unreachable"];
function mailbox(out) {
  const at = "servidor.correo";
  fields(out, at, ["programa", "pasos"]);
  check(plain(out.programa, 60) && !/oiksys|nexo/i.test(out.programa), at + ".programa");
  check(unique(out.pasos, step => plain(step, 280), 6) && out.pasos.length, at + ".pasos");
}
// A program with an MCP of its own (oiksys.outside-mcp.v1, section 1). The card names each action and says where each thing is in an answer.
const MCP_STATUSES = ["no_match", "several", "not_connected", "reconnect", "not_ready", "action_closed", "try_later", "unreachable"];
const inside = value => typeof value === "string" && value.length <= 200 && /^[A-Za-z_]\w{0,63}(?:\.[A-Za-z_]\w{0,63}){0,3}$/.test(value);
const toolName = value => typeof value === "string" && /^[A-Za-z0-9_.-]{1,128}$/.test(value) && !Object.hasOwn(Object.prototype, value);
function outsideMcp(out) {
  const at = "servidor.mcp";
  fields(out, at, ["programa", "place", "everybody", "sign_in", "actions", "steps"], ["adds", "somebody"]);
  check(plain(out.programa, 60) && !/oiksys|nexo/i.test(out.programa), at + ".programa");
  check(plain(out.place, 30), at + ".place");
  check(!("adds" in out) || plain(out.adds, 200), at + ".adds");
  for (const name of ["everybody", "somebody"]) check(!(name in out) || unique(out[name], word => plain(word, 40) && word === word.trim(), 12), at + "." + name);
  fields(out.sign_in, at + ".sign_in", ["authorize", "token", "scope", "answer"], ["resource", "fixed", "optional_account"]);
  // Only these literal additions to the authorization request. A card cannot override the return, state, PKCE or client.
  if ("fixed" in out.sign_in) {
    fields(out.sign_in.fixed, at + ".sign_in.fixed", ["access_type"]);
    check(out.sign_in.fixed.access_type === "offline", at + ".sign_in.fixed.access_type");
  }
  check(!("resource" in out.sign_in) || out.sign_in.resource === "name", at + ".sign_in.resource");
  check([out.sign_in.authorize, out.sign_in.token].every(path => typeof path === "string" && path.length <= 200 && /^(?:\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)+\/?$/.test(path)), at + ".sign_in");
  check(typeof out.sign_in.scope === "string" && /^[\x21-\x7e](?:[\x20-\x7e]{0,1998}[\x21-\x7e])?$/.test(out.sign_in.scope), at + ".sign_in.scope");
  fields(out.sign_in.answer, at + ".sign_in.answer", ["access"], ["refresh", "expires", "account", "name"]);
  check(Object.values(out.sign_in.answer).every(inside), at + ".sign_in.answer");
  check(!("optional_account" in out.sign_in) || out.sign_in.optional_account === true && out.sign_in.answer.account, at + ".sign_in.optional_account");
  check(object(out.actions) && Object.keys(out.actions).length >= 1 && Object.keys(out.actions).length <= 12, at + ".actions");
  for (const [name, action] of Object.entries(out.actions)) {
    check(toolName(name), at + ".actions");
    fields(action, at + ".actions", ["words", "writes"]);
    check(plain(action.words, 120) && typeof action.writes === "boolean", at + ".actions");
  }
  check(unique(out.steps, step => plain(step, 280), 6) && out.steps.length, at + ".steps");
}
// A bot of the company, that a person links with theirs (oiksys.telegram.v1, section 1). What is asked of it is written in that contract, and not here.
function companyBot(out) {
  const at = "servidor.bot";
  fields(out, at, ["programa", "steps"]);
  check(plain(out.programa, 60) && !/oiksys|nexo/i.test(out.programa), at + ".programa");
  check(unique(out.steps, step => plain(step, 280), 6) && out.steps.length, at + ".steps");
}
/** An answer that is written for an agent (section 1, «An answer in prose»): the lines that the program writes, with a blank where each thing is. Gives the names of what is in a row.
 *  Every line begins with something of the program, and between two blanks there is something of it too. If not, what a person typed could pass for one of its lines. */
function prose(how, at) {
  // `{who:U}` is the blank `who`, that begins with U.
  const pieces = one => one.split(/\{([a-z]*(?::[A-Za-z0-9]{1,8})?)\}/), names = one => pieces(one).filter((_, n) => n % 2).map(blank => blank.split(":")[0]).filter(Boolean);
  const template = one => plain(one, 200) && one === one.trimEnd() && !/[{}]/.test(pieces(one).filter((_, n) => n % 2 === 0).join("")) && pieces(one)[0].trim().length >= 3
    && pieces(one).slice(1, -1).every((part, n) => n % 2 === 0 || part !== "") && new Set(names(one)).size === names(one).length;
  const templates = (values, least, most) => check(unique(values, template, most) && values.length >= least, at);
  const starts = one => plain(one, 40) && one.length >= 3 && !/[{}]/.test(one);
  if (object(how) && "quoted" in how) {
    fields(how, at, ["row", "then", "quoted"], ["before", "also", "end"]);
    check(typeof how.quoted === "string" && /^[!-~]{1,4} ?$/.test(how.quoted) && unique(how.also ?? [], starts, 6), at);
    templates(how.before ?? [], 0, 4);
    // The line where a row begins, or one under it, would be taken for something else.
    check([...how.row ?? [], ...how.then ?? []].every(one => typeof one === "string" && [how.quoted.trim(), ...how.also ?? []].every(mark => !one.startsWith(mark) && !mark.startsWith(pieces(one)[0]))), at);
  } else {
    fields(how, at, ["row", "then", "count"], ["more", "end", "none"]);
    templates(how.count, 1, 4);
    check(how.count.every(one => ["count", "count,total"].includes(names(one).join())) && (!("more" in how) || template(how.more) && names(how.more).join() === "next") && (!("none" in how) || starts(how.none)), at);
    // Without a way of saying that these are all, no name would ever say which one.
    check("end" in how || how.count.some(one => names(one).includes("total")), at);
  }
  // The first cards had one alone in a list with `count`.
  const ends = typeof how.end === "string" && "count" in how ? [how.end] : how.end;
  check(!("end" in how) || unique(ends, starts, 4) && ends.length, at);
  templates(how.row, 1, 4);
  templates(how.then, 1, 4);
  // Two lines that begin the same could be taken one for the other.
  const [heads, others] = [how.row, [...how.then, ...how.count ?? []]].map(all => all.map(one => pieces(one)[0]));
  check(heads.every(head => others.every(one => !one.startsWith(head) && !head.startsWith(one))), at);
  const under = how.then.flatMap(names), all = [...names(how.row[0]), ...under];
  check(how.row.every(one => names(one).join() === names(how.row[0]).join()) && new Set(all).size === all.length && !all.includes("text") && !all.includes("added"), at);
  return "quoted" in how ? [...all, "text"] : all;
}
const pagination = step => inside(step.more) && (!("incomplete" in step)
  || unique(step.incomplete, inside, 4) && step.incomplete.length && !step.incomplete.includes(step.more));

/** A list without a place. Nobody may supply an argument. Dates and amounts are checked before being returned as outside text. */
function columnsOf(op, step, at) {
  const { read } = op.mcp, row = op.output.fields;
  fields(op.mcp, at, ["read"]);
  const args = step(read, "read", ["list", "columns", "more"], ["incomplete", "unique"]);
  check(args.every(value => !/[{}]/.test(value)) && inside(read.list) && pagination(read), at + ".read");
  check(object(read.columns) && Object.keys(read.columns).length > 0 && row.note?.type === "string"
    && row.note.nullable && !row.note.outside && row.note.maxLength >= 200, at + ".read.columns");
  fields(row, at + ".read.fields", ["note", ...Object.keys(read.columns)]);
  if ("unique" in read) check(field(read.unique) && read.columns[read.unique]?.type === "text" && !row[read.unique].nullable, at + ".read.unique");
  for (const [name, column] of Object.entries(read.columns)) {
    fields(column, at + ".read.columns", ["from", "type"], ["equals"]);
    check(row[name].type === "string" && row[name].outside && inside(column.from) && ["text", "date", "decimal"].includes(column.type)
      && (!("equals" in column) || column.type === "text" && plain(column.equals, row[name].maxLength) && !row[name].nullable), at + ".read.columns");
  }
}

/** Unless the operation lists rows directly, `find` turns the words of a person into a place. */
function recipe(m, op, fillers) {
  const at = "agent_operations.mcp", reads = op.tipo === "lectura", step = (one, name, required, optional) => {
    fields(one, at + "." + name, ["action", "say", ...required], optional);
    const action = m.servidor.mcp.actions[one.action];
    check(toolName(one.action) && action && action.writes === (name === "send"), at + "." + name + ".action");
    check(object(one.say) && Object.keys(one.say).length <= 12 && Object.entries(one.say).every(([key, value]) => field(key) && (Number.isSafeInteger(value) || typeof value === "boolean"
      || typeof value === "string" && value.length <= 200 && (!/[{}]/.test(value) || fillers[name].includes(value)
        || name === "read" && week && ["{weekStart}", "{weekEnd}", "{timeZone}"].includes(value)))), at + "." + name + ".say");
    return Object.values(one.say);
  };
  const week = reads && object(op.mcp?.read) && "week" in op.mcp.read;
  if (reads && object(op.mcp?.read) && ["document", "week", "columns"].some(key => key in op.mcp.read))
    check(m.servidor.mcp.sign_in.answer.account, at + ".account");
  if (op.id === "slack.recent") {
    fields(op.mcp, at, ["channel", "members"]);
    const channel = m.agent_operations.find(one => one.id === "slack.channel" && one.version === "1");
    check(op.version === "1" && op.por_cliente && op.mcp.channel === "slack.channel@1" && channel?.tipo === "lectura" && channel.mcp?.read?.by && m.servidor.mcp.sign_in.answer.account && !m.servidor.mcp.sign_in.optional_account
      && ["users:read", "users:read.email"].every(scope => m.servidor.mcp.sign_in.scope.split(" ").includes(scope))
      && channel.mcp.find?.action === "slack_list_user_channels" && channel.mcp.read.action === "slack_read_channel"
      && op.mcp.members?.action === "slack_list_channel_members" && step(op.mcp.members, "members", []).includes("{id}"), at);
    return;
  }
  if (reads && object(op.mcp?.read) && "columns" in op.mcp.read) return columnsOf(op, step, at);
  fields(op.mcp, at, ["find", reads ? "read" : "send"]);
  // In an answer in prose, each thing is one of its blanks.
  const known = (one, name, paths) => { const blanks = "prose" in one ? prose(one.prose, at + "." + name + ".prose") : null; return paths.every(path => inside(path) && (!blanks || blanks.includes(path))); };
  const { find, read } = op.mcp;
  const document = reads && object(read) && "document" in read;
  const search = document || week ? ["more", "next", "equals", "incomplete"] : ["prose", "next"];
  step(find, "find", ["list", "id", "name"], document ? [...search, "owned", "trashed"] : search);
  if ("equals" in find) {
    fields(find.equals, at + ".find.equals", ["argument", "field"]);
    check(field(find.equals.argument) && field(find.equals.field) && !Object.hasOwn(find.say, find.equals.argument)
      && find.next !== find.equals.argument && !Object.values(find.say).includes("{where}"), at + ".find.equals");
  }
  // What the program gives to ask for the rest, and where it is said to it: one without the other is of no use.
  if (document || week) check(pagination(find), at + ".find.more");
  check("next" in find === Boolean(find.prose?.more || find.more) && (!("next" in find) || field(find.next) && !Object.hasOwn(find.say, find.next)), at + ".find.next");
  check(inside(op.mcp.find.list) && known(op.mcp.find, "find", [op.mcp.find.id, op.mcp.find.name]), at + ".find");
  // Without `sent` nobody knows that a message is there: the card is good, and each one ends as unknown.
  if (!reads) return check(["{id}", "{text}"].every(one => step(op.mcp.send, "send", [], ["sent"]).includes(one)) && (!("sent" in op.mcp.send) || inside(op.mcp.send.sent)), at + ".send");
  const row = op.output.fields;
  if (document || week) {
    check(row.where?.type === "string" && row.where.maxLength === 200 && row.where.outside && !row.where.nullable
      && row.note?.type === "string" && row.note.nullable && !row.note.outside && row.note.maxLength >= 200, at + ".read.fields");
    if (document) {
      check(["owned", "trashed"].every(key => !(key in find) || inside(find[key])), at + ".find");
      check(step(read, "read", ["document", "title"], ["id", "unsupported", "more"]).includes("{id}")
        && ["document", "title", "id", "unsupported", "more"].every(key => !(key in read) || inside(read[key])), at + ".read.document");
      fields(row, at + ".read.fields", ["where", "note", "text"]);
      check(op.output.maxItems === 1 && row.text.type === "string" && row.text.outside && row.text.nullable, at + ".read.document");
      return;
    }
    const args = step(read, "read", ["week", "list", "fields", "more"], ["incomplete", "cancelled"]);
    check(["{id}", "{weekStart}", "{weekEnd}", "{timeZone}"].every(key => args.includes(key))
      && inside(read.list) && pagination(read), at + ".read.week");
    fields(read.week, at + ".read.week", ["date", "time", "endDate", "endTime"]);
    check(Object.values(read.week).every(inside) && new Set(Object.values(read.week)).size === 4
      && ["date", "endDate"].every(key => row[key]?.type === "date" && !row[key].nullable)
      && ["time", "endTime"].every(key => row[key]?.type === "time" && row[key].nullable), at + ".read.week");
    const given = Object.keys(row).filter(name => !["note", "where", ...Object.keys(read.week)].includes(name));
    check(object(read.fields) && given.length && given.length === Object.keys(read.fields).length
      && given.every(name => Object.hasOwn(read.fields, name) && inside(read.fields[name]) && row[name].type === "string" && row[name].outside), at + ".read.fields");
    check(!("cancelled" in read) || read.fields.status && plain(read.cancelled, row.status.maxLength), at + ".read.cancelled");
    return;
  }
  check(step(read, "read", ["days", "list", "at", "fields"], ["more", "prose", "by"]).includes("{id}"), at + ".read.say");
  check(Number.isInteger(read.days) && read.days >= 1 && read.days <= 90 && inside(read.list) && known(read, "read", [read.at]) && (!("more" in read) || inside(read.more)), at + ".read");
  // Beside a text, a sentence says whether this is all: the card has how it begins.
  check(!("prose" in read) || "more" in read === "end" in read.prose, at + ".read.more");
  check(object(read.fields) && known(read, "read", Object.values(read.fields)), at + ".read.fields");
  if ("by" in read) {
    fields(read.by, at + ".read.by", ["field", "id"], ["bots"]);
    check(Object.hasOwn(read.fields, read.by.field) && known(read, "read", [read.by.id]) && (!("bots" in read.by) || typeof read.by.bots === "string" && /^[A-Za-z0-9_-]{1,8}$/.test(read.by.bots)), at + ".read.by");
  }
  // What the program wrote is always text of others. The day, the hour, the place and the note are given by the way out.
  const own = ["date", "time", "note", "where"], given = Object.keys(row).filter(name => !own.includes(name));
  check(row.date?.type === "date" && row.time?.type === "time" && row.note?.type === "string" && row.note.nullable && !row.note.outside && row.note.maxLength >= 200
    && row.where?.type === "string" && row.where.outside && row.where.maxLength === 200, at + ".read.fields");
  check(object(read.fields) && given.length >= 1 && given.length === Object.keys(read.fields).length && given.every(name => Object.hasOwn(read.fields, name) && inside(read.fields[name])
    && row[name].type === "string" && row[name].outside && row[name].nullable), at + ".read.fields");
}
const FILLERS = { find: ["{where}"], read: ["{where}", "{id}"], members: ["{id}"], send: ["{where}", "{id}", "{text}"] };
/** The address of the MCP, whole, and the names where people sign in: where the browser goes, and where the keys are asked for if it is another one. */
const mcpAddress = value => typeof value === "string" && value.length <= 200 && /^https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::[1-9]\d{0,4})?(?:\/[A-Za-z0-9_-]+)*\/?$/.test(value)
  && URL.canParse(value) && !/(?:^|\.)\d+$/.test(new URL(value).hostname);
const signInNames = value => unique(value, one => mcpAddress(one) && new URL(one).origin === one, 2) && value.length >= 1;
/** The server of the mail: its name and its port, with nothing behind. `imap:` has no encryption, and the installer only takes it in a rehearsal. */
const mailAddress = (value, scheme = "imap") => {
  const found = typeof value === "string" && value.length <= 200 && /^(imap|smtp)s?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::([1-9]\d{0,4}))?$/.exec(value);
  return found?.[1] === scheme && !/(?:^|\.)\d+$/.test(found[2]) && Number(found[3] ?? 993) < 65536;
};
/** More servers of mail, each with the name that the people read when they choose: two with the same one could not be told apart. */
function moreMail(value, outside, field) {
  check(Array.isArray(value) && value.length >= 1 && value.length <= 8, field);
  for (const one of value) {
    fields(one, field, ["name", "read"], ["send"]);
    // It is encrypted from the first byte, both to read and to send.
    check(plain(one.name, 40) && one.name === one.name.trim() && mailAddress(one.read) && one.read.startsWith("imaps:") && (!("send" in one) || mailAddress(one.send, "smtp") && one.send.startsWith("smtps:")), field);
  }
  check(unique(value.map(({ name }) => titleKey(name)), Boolean) && unique([outside, ...value.map(({ read }) => read)], Boolean), field);
}
export function outsideAddress(value, out) {
  const found = typeof value === "string" && value.length <= 200 && /^(https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::[1-9]\d{0,4})?)(\/[A-Za-z0-9_-]{1,64})?$/.exec(value);
  // A name and not a number: with a number there is no certificate that says whose it is.
  if (!found || /(?:^|\.)\d+$/.test(found[2]) || !URL.canParse(value) || new URL(value).origin !== found[1]) return false;
  if (out.clave?.de === "empresa" && !found[2].endsWith(".test")) return false;
  return Boolean(found[3]) === out.rutas.some(({ ruta }) => ruta.includes("{espacio}"));
}

// What the agent of a person may ask an application for: reads (oiksys.app-reads.v1) and changes it only prepares (oiksys.proposals.v1).
function agentOperations(m, endpoint) {
  const at = "agent_operations", operations = m.agent_operations;
  check(Array.isArray(operations) && operations.length <= 16, at);
  const keys = new Set();
  for (const op of operations) ({ accion: agentAction, busqueda: agentSearch, inicio: agentHome, activity: agentActivity }[op?.tipo] ?? agentRead)(m, op, keys, endpoint);
}
// oiksys.agent-search.v1: the search of the portal for an agent looks here too, at the address where the search of a person already does.
function agentSearch(m, op, keys) {
  const at = "agent_operations";
  fields(op, at, ["id", "version", "dueno", "tipo", "purpose", "permisos", "por_cliente", "datos_personales", "method", "path"]);
  check(operation(m, op, keys) === m.nombre + ".search@1" && op.por_cliente, at + ".id");
  check(op.permisos[0] === m.nombre + ":leer" && m.interfaz.busqueda?.includes("leer"), at + ".permisos");
  check(op.method === "GET" && op.path === "/api" + m.ruta + "v1/buscar", at + ".path");
}
// oiksys.agent-home.v1: an agent reads the rows that this application sends to Inicio of its person, at the address where the page asks for them.
function agentHome(m, op, keys) {
  const at = "agent_operations", leaves = m.servidor.salida?.clave.de === "persona";
  fields(op, at, ["id", "version", "dueno", "tipo", "purpose", "permisos", "por_cliente", "datos_personales", "method", "path", ...leaves ? ["salida"] : []]);
  // By client or, with nothing personal in it, of the company: whoever administers is told it, as Buzón says that a registration ends.
  check(operation(m, op, keys) === m.nombre + ".home@1" && (op.por_cliente || !op.datos_personales), at + ".id");
  check(op.permisos[0] === m.nombre + ":leer", at + ".permisos");
  check(op.method === "GET" && op.path === "/api" + m.ruta + "v1/inicio" && op.path === m.interfaz.inicio, at + ".path");
  if (leaves) goesOut(m, op.salida, at + ".salida", false);
}
// Only the company activity tool can ask these three programs. It has no operation in read_app.
function agentActivity(m, op, keys) {
  const at = "agent_operations", tasks = m.nombre === "plane-tasks";
  fields(op, at, ["id", "version", "dueno", "tipo", "purpose", "permisos", "por_cliente", "datos_personales", "method", "path", ...tasks ? ["salida"] : []]);
  check(["campaigns", "appointments", "plane-tasks"].includes(m.nombre) && operation(m, op, keys) === m.nombre + ".activity@1", at);
  check(op.por_cliente && op.datos_personales && op.permisos[0] === m.nombre + ":leer" && op.method === "GET" && op.path === "/api" + m.ruta + "v1/activity", at);
  if (tasks) {
    const out = op.salida;
    fields(out, at + ".salida", ["metodo", "ruta", "accion", "query", "maxPages"]);
    check(out.metodo === "GET" && out.accion === "leer" && out.maxPages === 40
      && out.ruta === "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/"
      && out.query === "per_page=250&order_by=state__group&expand=state,assignees,project&fields=id,name,completed_at,state,assignees,project,sequence_id"
      && m.servidor.salida?.clave.de === "persona" && m.servidor.salida.rutas.some(r => r.metodo === out.metodo && r.ruta === out.ruta && r.accion === out.accion), at + ".salida");
  }
}
// The identity of an operation, and the permission of the application that it uses.
function operation(m, op, keys) {
  const at = "agent_operations";
  check(op.dueno === m.nombre && plain(op.id, 90) && op.id.startsWith(m.nombre + ".")
    && /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(op.id) && typeof op.version === "string" && /^[1-9]\d{0,3}$/.test(op.version), at + ".id");
  const key = op.id + "@" + op.version;
  check(!keys.has(key), at + ".id");
  keys.add(key);
  // A personal change is a reply to one letter or a new letter in a personal mailbox, what a person writes in a program with an MCP, or to somebody of the company by its bot.
  // The account is personal. Its recent exchange with one client additionally needs access to that client.
  const recent = key === "mail.recent@1" || key === "slack.recent@1";
  if (recent) check((m.nombre === "slack" ? m.servidor.mcp : m.servidor.correo) && op.tipo === "lectura" && op.datos_personales && op.path === m.interfaz.cliente && op.input?.client, at);
  check(plain(op.purpose, 160) && op.por_cliente === (recent || m.acceso.por_cliente) && (op.por_cliente || ["lectura", "inicio"].includes(op.tipo) || m.servidor.mcp || m.servidor.bot || ["mail.reply@1", "mail.write@1"].includes(key) && m.servidor.correo) && typeof op.datos_personales === "boolean", at);
  check(Object.hasOwn(m.acceso.acciones, "leer") && Array.isArray(op.permisos) && op.permisos.length === 1, at + ".permisos");
  return key;
}
/** What an agent may ask of the letters of its person (oiksys-mail-v1.md, section 4): both can be left out, and the portal wants one at least. */
function mailInput(input, at) {
  fields(input, at, ["who", "since"]);
  fields(input.who, at + ".who", ["type", "maxLength", "optional", "help"]);
  fields(input.since, at + ".since", ["type", "values", "optional", "help"]);
  check(input.who.type === "string" && input.who.maxLength === 200, at + ".who");
  check(input.since.type === "choice" && JSON.stringify(input.since.values) === JSON.stringify(["today", "yesterday", "week"]), at + ".since");
  for (const name of ["who", "since"]) check(input[name].optional === true && plain(input[name].help, 200), at + "." + name);
}
function appointmentInput(input, at) {
  const days = ["week", "today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  fields(input, at, ["client", "period", "from_date", "to_date"]);
  for (const [name, spec] of Object.entries(input)) {
    const extra = name === "client" ? ["maxLength"] : name === "period" ? ["values"] : [];
    fields(spec, at + "." + name, ["type", ...extra, "optional", "help"]);
    check(spec.optional === true && plain(spec.help, 200), at + "." + name);
  }
  check(input.client.type === "string" && input.client.maxLength === 200, at + ".client");
  check(input.period.type === "choice" && JSON.stringify(input.period.values) === JSON.stringify(days), at + ".period");
  check(input.from_date.type === "date" && input.to_date.type === "date", at);
}
// Closed, flat records. The portal supplies the client name.
function agentRead(m, op, keys, endpoint) {
  const at = "agent_operations";
  fields(op, at, ["id", "version", "dueno", "tipo", "purpose", "permisos", "por_cliente", "datos_personales",
    "method", "path", "input", "output", ...m.servidor.mcp ? ["mcp"] : []], ["salida"]);
  const key = operation(m, op, keys);
  // Nobody reads anything by a bot: what is written to it stays in it.
  check(op.tipo === "lectura" && !m.servidor.bot, at);
  check(op.permisos[0] === m.nombre + ":leer", at + ".permisos");
  check(op.method === "GET" && endpoint(op.path) && op.path !== m.servidor.salud, at + ".path");
  const team = key === "plane-tasks.team@1";
  if (team) check(op.por_cliente && op.datos_personales && op.path === "/api/tareas/v1/equipo" && !Object.keys(op.input).length, at);
  const says = op.por_cliente ? "client" : m.servidor.mcp ? "where" : "who";
  if (m.servidor.mcp && object(op.mcp?.read) && "columns" in op.mcp.read) fields(op.input, at + ".input", []);
  else if ("correo" in m.servidor && object(op.input) && "since" in op.input) mailInput(op.input, at + ".input");
  else if (key === "appointments.next@1" && op.por_cliente && object(op.input) && "period" in op.input) appointmentInput(op.input, at + ".input");
  else {
    fields(op.input, at + ".input", m.servidor.mcp ? [says] : [], [says]);
    if (says in op.input) {
      fields(op.input[says], at + ".input." + says, ["type", "maxLength", ...m.servidor.mcp ? ["help"] : []]);
      check(!m.servidor.mcp || plain(op.input[says].help, 200), at + ".input." + says);
      check(op.input[says].type === "string" && op.input[says].maxLength === 200, at + ".input." + says);
    }
  }
  fields(op.output, at + ".output", ["maxItems", "statuses", "fields"]);
  const { maxItems, statuses, fields: row } = op.output;
  check(Number.isInteger(maxItems) && maxItems >= 1 && maxItems <= 200
    && unique(statuses, s => ["complete", "incomplete", "no_key", ..."correo" in m.servidor ? MAIL_STATUSES : m.servidor.mcp ? MCP_STATUSES : []].includes(s)) && statuses.includes("complete")
    && object(row) && Object.keys(row).length >= 1 && Object.keys(row).length <= 16, at + ".output");
  for (const [name, spec] of Object.entries(row)) {
    check(field(name) && name !== "client", at + ".output.fields");
    // `outside`: whoever wrote it is not of the company. The agent gets it apart, and with that said.
    fields(spec, at + ".output.fields", spec?.type === "string" ? ["type", "maxLength"] : ["type"], spec?.type === "string" ? ["nullable", "outside"] : ["nullable"]);
    check((["string", "date", "time", "project-item"].includes(spec.type) || team && name === "assignees" && spec.type === "names") && (!("nullable" in spec) || spec.nullable === true) && (!("outside" in spec) || spec.outside === true)
      && name !== "written_outside" && (spec.type !== "project-item" || op.por_cliente)
      && (spec.type !== "string" || Number.isInteger(spec.maxLength) && spec.maxLength >= 1 && spec.maxLength <= 4096), at + ".output.fields");
  }
  if (m.servidor.mcp) {
    check(statuses.length === MCP_STATUSES.length + 2 && !statuses.includes("no_key") && !("salida" in op) && op.datos_personales, at + ".output");
    recipe(m, op, FILLERS);
  }
  if ("salida" in op) {
    const out = op.salida;
    fields(out, at + ".salida", ["metodo", "ruta", "accion", "query", "maxPages"]);
    const query = team ? "per_page=250&order_by=state__group&expand=state,assignees,project&fields=id,name,target_date,state,assignees,project,sequence_id"
      : "per_page=250&order_by=state__group&expand=state&fields=id,name,target_date,priority,state,assignees,updated_at";
    check((team || key === "plane-tasks.mine@1") && out.metodo === "GET" && out.accion === "leer"
      && out.ruta === "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/"
      && out.query === query
      && out.maxPages === 40 && m.servidor.salida?.rutas.some(r => r.metodo === out.metodo && r.ruta === out.ruta && r.accion === out.accion), at + ".salida");
  } else check(!team && key !== "plane-tasks.mine@1", at + ".salida");
}

// oiksys.proposals.v1, section 1. What an agent may leave prepared, and what its person reads before the yes.
const INPUTS = { string: ["maxLength"], date: [], person: [], client: ["action"], "project-item": ["action"], list: ["maxItems", "fields"] };
const whole = (value, most) => Number.isInteger(value) && value >= 1 && value <= most;
/** Checks what an agent has to say, and gives how many clients or tasks it always names: each one is looked at with the action it says. */
function actionInput(given, own, at, { bot = false, depth = 0 } = {}) {
  check(object(given) && Object.keys(given).length >= 1 && Object.keys(given).length <= 12 && depth < 3, at);
  let named = 0;
  for (const [name, spec] of Object.entries(given)) {
    check(field(name) && Object.hasOwn(INPUTS, spec?.type), at);
    fields(spec, at, ["type", ...INPUTS[spec.type]], ["optional", "help"]);
    // The agent reads it, and before it whoever installs.
    check(!("help" in spec) || plain(spec.help, 200), at);
    check(!("optional" in spec) || spec.optional === true, at);
    if (spec.type === "string") check(whole(spec.maxLength, 2048), at);
    if ("action" in spec) check(["leer", own].includes(spec.action) && spec.optional === undefined, at);
    if (spec.type === "list") check(whole(spec.maxItems, 40), at);
    // Whoever is named has to reach the client that is named beside them, so there has to be one. By a bot they are written to, and there is none.
    // Where there is no name it is for whoever asks. Of a list, or of somebody who is written to, that would say nothing.
    if (spec.type === "person") check((spec.optional === undefined || !bot && !depth) && (bot || Object.values(given).some(one => object(one) && "action" in one)), at);
    // What may be missing is no answer to «in which client».
    const inside = spec.type === "list" ? actionInput(spec.fields, own, at, { bot, depth: depth + 1 }) : "action" in spec ? 1 : 0;
    named += spec.optional ? 0 : inside;
  }
  return named;
}
function agentAction(m, op, keys, endpoint) {
  const at = "agent_operations";
  fields(op, at, ["id", "version", "dueno", "tipo", "purpose", "permisos", "por_cliente", "datos_personales",
    "input", "prepare", "do", "check", "leaves", "undo", "shows", "maxItems"], ["mail.reply", "mail.write"].includes(op.id) ? ["smtp"] : m.servidor.mcp ? ["mcp"] : ["salida"]);
  const key = operation(m, op, keys);
  const own = Object.keys(m.acceso.acciones).find(action => action !== "leer" && op.permisos[0] === m.nombre + ":" + action);
  check(own, at + ".permisos");
  const named = actionInput(op.input, own, at + ".input", { bot: Boolean(m.servidor.bot) });
  const paths = [op.prepare, op.do, op.check];
  check(paths.every(path => endpoint(path) && path !== m.servidor.salud) && new Set(paths).size === 3, at + ".prepare");
  // Undoing is not offered yet. It has its place, so that saying yes to it later is only one more value.
  check(op.undo === false, at + ".undo");
  check(unique(op.shows, what => ["title", "who", "due", "labels", "text"].includes(what)) && op.shows.includes("title"), at + ".shows");
  check(whole(op.maxItems, 40), at + ".maxItems");
  if (m.servidor.mcp) {
    const words = (name, most) => op.input[name]?.type === "string" && op.input[name].maxLength <= most && !op.input[name].optional;
    check("mcp" in op && op.datos_personales && op.leaves === true && op.maxItems === 1 && op.shows.includes("text")
      && Object.keys(op.input).length === 2 && words("where", 200) && words("text", 2048), at);
    return recipe(m, op, FILLERS);
  }
  if (m.servidor.bot) return check(op.datos_personales && op.leaves === true && op.maxItems === 1 && !("salida" in op) && op.shows.includes("text") && op.shows.includes("who")
    && Object.keys(op.input).length === 2 && op.input.to?.type === "person" && op.input.text?.type === "string" && !op.input.text.optional, at);
  if (key === "mail.reply@1") {
    const field = (name, length) => op.input[name]?.type === "string" && op.input[name].maxLength === length && !op.input[name].optional;
    check(!("smtp" in op) || op.smtp === 465, at + ".smtp");
    check(!op.por_cliente && m.servidor.correo && own === "responder" && op.datos_personales && op.leaves === true && !("salida" in op)
      && op.maxItems === 1 && op.shows.includes("text") && Object.keys(op.input).length === 2 && field("ref", 1000) && field("text", 2048)
      && m.agent_operations.some(one => one.id === "mail.written-by" && one.version === "1" && one.tipo === "lectura"), at);
    return;
  }
  // Who it is for is a contact, by name, or whoever wrote a letter: the portal asks for one of the two, and finds the address.
  if (key === "mail.write@1") {
    const field = (name, length, optional) => op.input[name]?.type === "string" && op.input[name].maxLength === length && op.input[name].optional === optional;
    check(op.smtp === 465, at + ".smtp");
    check(!op.por_cliente && m.servidor.correo && own === "escribir" && op.datos_personales && op.leaves === true && !("salida" in op)
      && op.maxItems === 1 && op.shows.includes("text") && Object.keys(op.input).length === 5 && field("to", 200, true) && field("client", 200, true) && field("ref", 1000, true)
      && field("subject", 200) && field("text", 2048) && m.agent_operations.some(one => one.id === "mail.written-by" && one.version === "1" && one.tipo === "lectura"), at);
    return;
  }
  check(!("smtp" in op) && named >= 1, at + ".input");
  check(typeof op.leaves === "boolean" && op.leaves === ("salida" in op)
    && (!op.leaves || m.servidor.salida?.clave.de === "persona"), at + ".leaves");
  if (!op.leaves) return;
  fields(op.salida, at + ".salida", ["prepare", "do"]);
  // Preparing changes nothing outside.
  for (const [when, routes] of Object.entries(op.salida)) goesOut(m, routes, at + ".salida." + when, when === "do");
}
/** The routes of one operation: each one is of the ones that the application has, whole and with its query. `writes`: whether some of them may change something outside. */
function goesOut(m, routes, at, writes) {
  check(Array.isArray(routes) && routes.length >= 1 && routes.length <= 12, at);
  for (const route of routes) {
    const reads = route?.metodo === "GET";
    check(reads || writes, at);
    fields(route, at, ["metodo", "ruta", ...(reads ? ["accion", "query"] : ["campos"])]);
    check(reads ? route.query === "" || outQuery(route.query) : unique(route.campos, field) && route.campos.length, at);
    check(m.servidor.salida.rutas.some(one => one.metodo === route.metodo && one.ruta === route.ruta
      && (reads ? one.accion === route.accion : route.campos.every(name => Object.hasOwn(one.campos, name)))), at);
  }
  check(new Set(routes.map(({ metodo, ruta, query }) => [metodo, ruta, query].join(" "))).size === routes.length, at);
}
// The whole query, as it leaves. Only a page, `{n}`, and the identifier of something OikSys created, `{id}`, are filled in.
const outQuery = value => typeof value === "string" && value.length <= 400
  && /^[a-z_]+=(?:[A-Za-z0-9_,:.-]|\{n\}|\{id\})+(?:&[a-z_]+=(?:[A-Za-z0-9_,:.-]|\{n\}|\{id\})+)*$/.test(value);

export function application(m) {
  fields(m, "", ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno",
    "capacidades", "permisos", "datos_propios", "publicacion", "servidor", "acceso", "interfaz"], ["agent_operations"]);
  check(m.schema === "oiksys-modulo.v1", "schema");
  check(m.tipo === "aplicacion", "tipo");
  check(availableName(m.nombre), "nombre");
  check(plain(m.titulo, 60) && !/oiksys|nexo/i.test(m.titulo) && !builtInTitles.has(titleKey(m.titulo)), "titulo");
  check(plain(m.descripcion, 280), "descripcion");
  check(typeof m.version === "string" && /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(m.version), "version");
  fields(m.dueno, "dueno", ["nombre", "correo"]);
  check(plain(m.dueno.nombre, 120), "dueno.nombre");
  check(plain(m.dueno.correo, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.dueno.correo), "dueno.correo");
  check(unique(m.capacidades, c => {
    fields(c, "capacidades", ["id", "version"]);
    return typeof c.id === "string" && /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(c.id)
      && typeof c.version === "string" && /^[1-9]\d{0,3}$/.test(c.version);
  }) && new Set(m.capacidades.map(c => c.id)).size === m.capacidades.length, "capacidades");
  check(unique(m.permisos, p => typeof p === "string" && /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(p))
    && m.permisos.every((p, i) => !i || p > m.permisos[i - 1]), "permisos");
  if (m.datos_propios !== null) {
    const data = m.datos_propios;
    fields(data, "datos_propios", ["base", "que", "datos_personales", "retencion_dias"]);
    check(plain(data.base, 60), "datos_propios.base");
    check(plain(data.que, 280), "datos_propios.que");
    check(typeof data.datos_personales === "boolean", "datos_propios.datos_personales");
    check(Number.isSafeInteger(data.retencion_dias) && data.retencion_dias > 0, "datos_propios.retencion_dias");
  }
  const group = m.publicacion?.nivel === "grupo";
  fields(m.publicacion, "publicacion", group ? ["nivel", "roles"] : ["nivel"]);
  check(["general", "personal", "grupo"].includes(m.publicacion.nivel), "publicacion.nivel");
  if (group) check(unique(m.publicacion.roles, r => typeof r === "string" && /^[a-z][a-z0-9_-]{0,40}$/.test(r) && r !== "client")
    && m.publicacion.roles.length, "publicacion.roles");

  const path = typeof m.ruta === "string" && m.ruta.slice(1, -1);
  check(availableName(path) && m.ruta === "/" + path + "/", "ruta");
  const endpoint = url => typeof url === "string" && url.startsWith("/api" + m.ruta)
    && url.length <= 200 && /^\/api\/[a-z0-9-]+(?:\/[a-z0-9_-]+)+$/.test(url)
    // That one is never of the application, but of the page of the key (oiksys.way-out.v1, section 5).
    && url.split("/")[3] !== "_key";
  const server = m.servidor;
  fields(server, "servidor", ["salud", "protegida", "timeout_s"], ["salida", "correo", "mcp", "bot"]);
  check(endpoint(server.salud), "servidor.salud");
  check(endpoint(server.protegida) && server.protegida !== server.salud, "servidor.protegida");
  check(Number.isInteger(server.timeout_s) && server.timeout_s >= 1 && server.timeout_s <= 60, "servidor.timeout_s");
  fields(m.acceso, "acceso", ["por_cliente", "acciones"]);
  check(typeof m.acceso.por_cliente === "boolean", "acceso.por_cliente");
  const labels = m.acceso.acciones;
  check(object(labels) && Object.keys(labels).length && Object.keys(labels).length <= 32, "acceso.acciones");
  const actions = Object.keys(labels);
  for (const action of actions) check(/^[a-z][a-z0-9-]{0,31}$/.test(action) && !Object.hasOwn(Object.prototype, action)
    && plain(labels[action], 60), "acceso.acciones." + JSON.stringify(action));
  if ("salida" in server) {
    wayOut(server.salida, actions, m.nombre);
    check(m.acceso.por_cliente, "acceso.por_cliente");
  }
  if ("correo" in server) {
    mailbox(server.correo);
    // Nobody reads a mailbox because of a client: it is of whoever connected it, or of whom it was given to.
    check(!("salida" in server) && !m.acceso.por_cliente && actions.includes("leer") && m.interfaz?.menu === true, "servidor.correo");
  }
  if ("mcp" in server) {
    outsideMcp(server.mcp);
    // The account is of whoever connected it, and of no client.
    check(!("salida" in server) && !("correo" in server) && !m.acceso.por_cliente && actions.includes("leer") && m.interfaz?.menu === true && m.datos_propios === null, "servidor.mcp");
  }
  if ("bot" in server) {
    companyBot(server.bot);
    // It is used from «Mi perfil» and from an agent: it has no page of its own in the menu.
    check(!["salida", "correo", "mcp"].some(one => one in server) && !m.acceso.por_cliente && actions.includes("leer") && m.interfaz?.menu === false && m.datos_propios === null, "servidor.bot");
  }
  if ("agent_operations" in m) agentOperations(m, endpoint);
  const ui = m.interfaz;
  fields(ui, "interfaz", ["menu"], ["inicio", "cliente", "busqueda"]);
  check(typeof ui.menu === "boolean", "interfaz.menu");
  if ("inicio" in ui) check(endpoint(ui.inicio), "interfaz.inicio");
  if ("cliente" in ui) check((m.acceso.por_cliente || (m.nombre === "mail" && server.correo || m.nombre === "slack" && server.mcp)
    && m.agent_operations?.some(op => op.id === m.nombre + ".recent" && op.version === "1")) && endpoint(ui.cliente), "interfaz.cliente");
  if ("busqueda" in ui) check(unique(ui.busqueda, a => actions.includes(a)), "interfaz.busqueda");
  return { id: m.nombre, label: m.titulo, path, page: ui.menu, perClient: m.acceso.por_cliente,
    actions, labels, health: server.salud, protected: server.protegida, timeout: server.timeout_s, wayOut: server.salida ?? null, mail: server.correo ?? null, mcp: server.mcp ?? null, bot: server.bot ?? null,
    program: (server.salida ?? server.correo ?? server.mcp ?? server.bot)?.programa ?? null, keyOf: server.correo || server.mcp || server.bot ? "persona" : server.salida?.clave.de ?? null, manifest: m };
}

function readApplication(dir, name, policy, matrix) {
  const field = "roles.json applications." + name;
  fields(policy, field, ["roles"], ["agents", "outside", "mail", "sign_in", "private_outside", "read_instances"]);
  check(unique(policy.roles, r => r !== "client" && matrix.roles.some(role => role.id === r)), field + ".roles");
  check(!("agents" in policy) || typeof policy.agents === "boolean", field + ".agents");
  const folder = join(dir, "modules", name), file = join(folder, "oiksys-modulo.json");
  check(lstatSync(join(dir, "modules")).isDirectory() && lstatSync(folder).isDirectory(), "folder");
  const stat = lstatSync(file);
  check(stat.isFile() && stat.size <= 65536, "file");
  let manifest;
  try { manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file))); }
  catch { throw new Error("JSON"); }
  const app = application(manifest);
  check(app.id === name && !matrix.sections.some(s => s.id === name), "nombre");
  check(!matrix.sections.some(s => s.href?.split("/")[1] === app.path), "ruta");
  check(!matrix.sections.some(s => s.status === "module" && titleKey(s.label) === titleKey(app.label)), "titulo");
  check(!policy.agents || (app.perClient && app.actions.includes("leer")), field + ".agents");
  // It goes out with an address that somebody accepted, or it is not installed. Without anything declared, there is no address to accept.
  // Of a bot, the first name is the one that a browser opens, and the second one its own address, that is the only one called.
  check(app.mcp ? signInNames(policy.sign_in) : app.bot ? signInNames(policy.sign_in) && policy.sign_in.length === 2 && policy.sign_in[1] === policy.outside : !("sign_in" in policy), field + ".sign_in");
  // Of the mail, `list` is only the providers that come with the release.
  check(app.mail ? policy.outside === "list" || mailAddress(policy.outside) : app.mcp || app.bot ? mcpAddress(policy.outside) : app.wayOut ? outsideAddress(policy.outside, app.wayOut) : !("outside" in policy), field + ".outside");
  if ("mail" in policy) { check(app.mail, field + ".mail"); moreMail(policy.mail, policy.outside, field + ".mail"); }
  if ("private_outside" in policy) {
    check(policy.private_outside === true && app.keyOf === "persona"
      && policy.outside?.startsWith(app.mail ? "imaps://" : "https://"), field + ".private_outside");
  }
  const instances = policy.read_instances ?? {};
  check(object(instances) && Object.entries(instances).every(([key, value]) =>
    app.manifest.agent_operations?.some(op => op.id + "@" + op.version === key)
    && typeof value === "string" && /^[a-f0-9]{32}$/.test(value)), field + ".read_instances");
  return { ...app, readInstances: instances, roles: policy.roles, agent: policy.agents === true,
    outside: policy.outside ?? null, ...(policy.private_outside ? { privateOutside: true } : {}) };
}

// The installation is an allowlist. Only open a file after validating its directory
// name. A missing, ambiguous or malformed entry never admits a partial application.
export function discover(dir, matrix, report = console.error) {
  if (matrix.applications === undefined) return [];
  if (!object(matrix.applications)) { report("Invalid " + join(dir, "roles.json") + " field applications"); return []; }
  const result = [], owners = new Map();
  const invalid = (name, field) => report("Invalid " + join(dir, "modules", name, "oiksys-modulo.json") + " field " + field);
  for (const [name, policy] of Object.entries(matrix.applications)) {
    if (!availableName(name)) { report("Invalid roles.json applications." + JSON.stringify(name)); continue; }
    try {
      const app = readApplication(dir, name, policy, matrix);
      // Installation order breaks ties. A rejected file never claims either name.
      const collision = owners.has(app.id) ? "nombre" : owners.has(app.path) ? "ruta" : null;
      if (collision) {
        const owner = owners.get(collision === "nombre" ? app.id : app.path);
        invalid(name, collision + " (already claimed by " + owner + ")");
        continue;
      }
      owners.set(app.id, app.id);
      owners.set(app.path, app.id);
      result.push(app);
    } catch (error) { invalid(name, error.code ?? error.message); }
  }
  return result;
}
