import { UUID } from "./roles.mjs";
import { fail, invalid } from "./context.mjs";

const unavailable = () => fail(503, "unavailable");
export const exact = (row, fields) => row && typeof row === "object" && !Array.isArray(row)
  && Object.keys(row).length === fields.length && fields.every(field => Object.hasOwn(row, field));

/** What a read may ask for. */
export const INPUTS = ["client", "who", "where", "since", "period", "from_date", "to_date"];
/** The agent says each thing that the read declares, and no other. Of the ones with `optional`, one at least. */
export function inputOf(op, given) {
  const some = Object.keys(op.input).filter(name => op.input[name].optional);
  if (some.length && !some.some(name => Object.hasOwn(given, name))) invalid();
  for (const name of INPUTS) {
    const has = Object.hasOwn(given, name), value = given[name], spec = Object.hasOwn(op.input, name) ? op.input[name] : null;
    if (has ? !spec : spec && !spec.optional) invalid();
    if (has && spec.type === "choice") { if (!spec.values.includes(value)) invalid(); continue; }
    if (has && spec.type === "date") { if (!realDay(value) || !value.startsWith("20")) invalid(); continue; }
    if (has && (typeof value !== "string" || !value.trim() || value.length > spec.maxLength || /[\p{Cc}\p{Cf}]/u.test(value))) invalid();
  }
  if (given.from_date !== undefined || given.to_date !== undefined) {
    if (given.period !== undefined || !given.from_date || !given.to_date || given.from_date > given.to_date) invalid();
  }
}

export const realDay = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;

/** Which of these clients is called so, by its identifier or its name. Without accents only if nobody has the exact one, and null if two could be.
 * With `part`, where the whole name is said back, whole words of it are enough if they are of only one: «Benimar». */
export function clientCalled(rows, given, { part = false } = {}) {
  const name = s => s.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
  const plain = s => name(s).normalize("NFKD").replace(/\p{M}/gu, "");
  const exact = rows.filter(row => row.id === given || name(row.name) === name(given));
  const whole = exact.length ? exact : rows.filter(row => plain(row.name) === plain(given));
  const matches = whole.length || !part || plain(given).length < 3 ? whole : rows.filter(row => ` ${plain(row.name)} `.includes(` ${plain(given)} `));
  return matches.length === 1 ? matches[0] : null;
}

function valid(spec, value, project) {
  if (value === null) return spec.nullable === true;
  if (spec.type === "names") return Array.isArray(value) && value.every(name => typeof name === "string" && name.trim() && name.length <= 300);
  if (typeof value !== "string" || !value) return false;
  switch (spec.type) {
    case "string": return value.length <= spec.maxLength;
    case "date": return realDay(value);
    case "time": return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    case "project-item": return project && value.startsWith(project + ".") && UUID.test(value.slice(project.length + 1));
    default: return false;
  }
}

/** What a program answered, whole and at most 1 MiB. Anything else is that it does not answer. `also`: other statuses whose body is read. */
export async function answerOf(response, also = []) {
  if (response.status === 429) {
    await response.body?.cancel();
    fail(429, "try_later");
  }
  if (response.status !== 200 && !also.includes(response.status) || !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) {
    await response.body?.cancel();
    unavailable();
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    if ((size += chunk.length) > 1024 * 1024) unavailable();
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(Buffer.concat(chunks)));
}

// An installed package can never supply the client name or extra fields.
// What somebody from outside wrote goes apart, so that whoever reads it cannot take it for ours.
export async function resultOf(response, { id, output, por_cliente }, clients) {
  const body = await answerOf(response);
  const partial = id === "plane-tasks.team@1" && body?.status === "incomplete";
  if (!exact(body, ["operation", "status", "items", ...partial ? ["unread"] : []]) || body.operation !== id || !output.statuses.includes(body.status)
      || !Array.isArray(body.items) || body.items.length > output.maxItems || !["complete", "incomplete"].includes(body.status) && body.items.length) unavailable();
  const byId = new Map(clients.map(one => [one.id, one]));
  const names = Object.keys(output.fields), outside = names.filter(name => output.fields[name].outside), keys = [...por_cliente ? ["client"] : [], ...names];
  const apart = row => outside.length ? { ...Object.fromEntries(keys.filter(name => !outside.includes(name)).map(name => [name, row[name]])),
    written_outside: Object.fromEntries(outside.map(name => [name, row[name]])) } : row;
  const items = body.items.map(row => {
    if (!por_cliente) return exact(row, keys) && names.every(name => valid(output.fields[name], row[name])) ? apart(row) : unavailable();
    const known = byId.get(row?.client?.id);
    if (!known || !exact(row, keys) || !exact(row.client, ["id"])
      || !Object.entries(output.fields).every(([key, spec]) => valid(spec, row[key], known.project))) unavailable();
    return apart({ ...row, client: { id: known.id, name: known.name } });
  });
  const result = { operation: id, status: body.status, items };
  if (partial) {
    // Missing projects must belong to this call too. Only the portal names them.
    if (!Array.isArray(body.unread) || !body.unread.length || body.unread.some(client => !byId.has(client))
      || new Set(body.unread).size !== body.unread.length) unavailable();
    result.unread = body.unread.map(client => byId.get(client).name);
  }
  return result;
}
