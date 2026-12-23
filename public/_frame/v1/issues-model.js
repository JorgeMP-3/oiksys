// OikSys frame v1 · Incidencias, without the DOM: what the page decides from the answers of the module `issues`
// (/api/issues/*), with the rules of today's page (/incidencias.js). Names of projects come from the page's texts.

// The project of a repository as the team names it; an unknown one is the repository's own name.
export const project = (repo, names = {}) => (Object.hasOwn(names, repo) ? names[repo] : String(repo ?? "").split("/")[1] ?? "");
// How an incidence is referred to: «Plane #10».
export const ref = (item, names) => `${project(item.repo, names)} #${item.number}`;

/**
 * What an answer that is not ok means for the page: only a 401 ends the session and only a 403 is «no access»;
 * no answer or a 5xx is the service being down; the rest is a refusal of that one operation.
 */
export function failure(status) {
  if (status === 401) return "ended";
  if (status === 403) return "denied";
  return !status || status >= 500 ? "down" : "failed";
}

/**
 * What to tell the person about a failed answer. The module answers with sentences; a code («unavailable») or an
 * answer without a message comes from the proxy with the service down and is never shown as it is.
 * @param {number} status  0 when there was no answer
 * @param {object} value   the body of the answer, if it had one
 * @param {{ down: string, failed: string }} texts
 */
export function said(status, value, texts) {
  const own = typeof value?.error === "string" && /\s/.test(value.error.trim()) ? value.error : null;
  return own ?? (failure(status) === "down" ? texts.down : texts.failed);
}

// The incidences the active filter shows: «open» only the open ones, «all» every one of the page.
export const shown = (items, filter) => (Array.isArray(items) ? items : []).filter((item) => filter === "all" || item.state === "open");

// The steps of the pager, 20 by 20: [which, offset] for each direction that exists.
export function pagerSteps(offset, nextOffset) {
  return [...(offset > 0 ? [["previous", Math.max(0, offset - 20)]] : []), ...(nextOffset == null ? [] : [["next", nextOffset]])];
}

// The foot the module leaves in a body: «Creada desde … por <name> · <id>.». Older ones ended in «por <email>.».
const FOOTER = /\n*---\nCreada desde \S+ por (.+?)(?: · ([0-9a-f]{8}-[0-9a-f-]{27}))?\.\s*$/;
/** The body without its foot, and who sent it when the foot says so. */
export function splitBody(body) {
  const text = String(body ?? ""), foot = FOOTER.exec(text);
  return { text: text.replace(FOOTER, "").trim(), author: foot?.[1] ?? null, authorId: foot?.[2] ?? null };
}

/**
 * Simple Markdown as blocks, never as HTML: { type: "code" | "ul" | "ol" | "h" | "p", text } or, for a list,
 * { type, items }. The page turns each into an element with its text as text.
 */
export function blocks(text) {
  const out = [], lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n"), LIST = /^\s*([-*]|\d+\.)\s+/;
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const list = LIST.exec(line);
    if (list) {
      const items = [];
      for (; i < lines.length && LIST.test(lines[i]); i++) items.push(lines[i].replace(LIST, ""));
      out.push({ type: /\d/.test(list[1]) ? "ol" : "ul", items });
      continue;
    }
    if (/^#{1,6}\s/.test(line)) { out.push({ type: "h", text: line.replace(/^#+\s*/, "") }); i++; continue; }
    const paragraph = [];
    for (; i < lines.length && lines[i].trim() && !/^(```|#{1,6}\s|\s*([-*]|\d+\.)\s)/.test(lines[i]); i++) paragraph.push(lines[i]);
    out.push({ type: "p", text: paragraph.join("\n") });
  }
  return out;
}

// Whether the person can still read an incidence: who administers reads any; the rest, only what was shared.
export const canRead = (me, item) => Boolean(me?.admin || me?.grants?.some((grant) => grant.repo === item.repo && grant.number === item.number));

/**
 * «Por compartir»: what was created from the portal and its author still cannot read. One entry per author and
 * incidence, newest first as the activity comes, only for people who are still in Incidencias.
 */
export function inbox(admin) {
  const shared = new Set(admin.users.flatMap((user) => user.grants.map((grant) => `${user.id} ${grant.repo} ${grant.number}`)));
  const seen = new Set(), items = [];
  for (const entry of admin.activity) {
    const key = `${entry.actor} ${entry.repo} ${entry.number}`;
    if (entry.action !== "issue.created" || seen.has(key) || shared.has(key) || !admin.users.some((user) => user.id === entry.actor)) continue;
    seen.add(key);
    items.push(entry);
  }
  return items;
}

// What a person may do, in one word for the page's texts: "none", "create" or "read".
export const accessOf = (user) => (!user.active ? "none" : user.createRepos.length ? "create" : "read");

// The name of a person by their id: the label Incidencias has, else the team's name, else the id as it is.
export const nameOf = (id, admin, team = []) => admin?.users.find((user) => user.id === id)?.label ?? team.find((person) => person.id === id)?.display_name ?? id;

// Who an incidence would be shared with: the person its foot names, by id or, in older ones, by label.
export function authorIn(admin, { author, authorId }) {
  if (!admin || !author) return null;
  return admin.users.find((user) => user.id === (authorId ?? author)) ?? admin.users.find((user) => user.label === author) ?? null;
}
