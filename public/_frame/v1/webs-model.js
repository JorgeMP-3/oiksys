// OikSys frame v1 · Webs without a screen (docs/contracts/nexo-webs-v1.md): what the address says, how the webs are
// grouped, what may be sent and where a preview is. No DOM, no requests and no text (tests/frame-webs-writes.test.mjs).
const VISTA = "https://vista.oiksys.example"/*installation.vista*/; // Written by the build from site.json.
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/, LABEL = /^[a-z0-9][a-z0-9-]{0,79}$/;
const COMMIT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/, REPOSITORY = /^https:\/\/github\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;
export const DECISIONS = ["aprobada", "descartada"], STATES = ["propuesta", ...DECISIONS];
export const COMMENT_MAX = 1000, NOTE_MAX = 200, NAME_MAX = 120;

/**
 * The address of a preview, or null. A version opens only under its own web and label, in the host of the previews: that
 * of the installation, or the one the page says (`vista`) where the example serves them itself.
 */
export function previewUrl(web, version, path = "", vista = VISTA) {
  if (!vista || !SLUG.test(web?.slug ?? "") || !LABEL.test(version?.label ?? "")) return null;
  if (!/^https?:\/\//.test(vista)) return null;
  const base = `${vista}/${web.slug}/${version.label}/`;
  if (version.preview_url !== base || typeof path !== "string" || /[%\\?#\s]/.test(path)) return null;
  try {
    const url = new URL(path.replace(/^\/+/, ""), base);
    return url.href.startsWith(base) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export const formatBytes = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) return "—";
  const [unit, by] = value < 1_000_000 ? ["kB", 1000] : value < 1_000_000_000 ? ["MB", 1_000_000] : ["GB", 1_000_000_000];
  return `${new Intl.NumberFormat("es", { maximumFractionDigits: unit === "kB" ? 0 : 1 }).format(Math.max(value / by, value ? 1 : 0))} ${unit}`;
};

/** What the address says: the open web, its version, the one it is compared with, or the administration of Webs. */
export function placeOf(search) {
  const query = new URLSearchParams(search), of = (name, shape) => { const value = query.get(name); return value !== null && shape.test(value) ? value : null; };
  if (query.get("webs") === "admin") return { kind: "admin", web: null, version: null, compare: null };
  const web = of("web", SLUG);
  return { kind: web ? "web" : "list", web, version: web && of("version", LABEL), compare: web && of("con", LABEL) };
}
export function addressOf(search, { web = null, version = null, compare = null, admin = false } = {}) {
  const query = new URLSearchParams(search);
  for (const [name, value] of Object.entries({ web, version, con: compare, webs: admin ? "admin" : null })) value ? query.set(name, value) : query.delete(name);
  const text = query.toString();
  return text ? "?" + text : "";
}

// What the server says of Webs only grows (docs/contracts/nexo-webs-v1.md): versions and decisions are added and never taken
// away, and the settings have a revision. So an answer is joined to what is known already, and it takes nothing from it,
// whatever the order the answers come in.
/** The decisions of two answers, from the oldest. The number of each one goes up. */
export const joinDecisions = (known, said) => [...new Map([...known, ...said].map((one) => [one.id, one])).values()].sort((a, b) => a.id - b.id);
/** The versions, from the newest. Of those of one moment, the ones an answer did not have yet (`since`) came after. */
export const joinVersions = (since, said) => [...since, ...said].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
/** Of two answers about the permissions and the space, the one that knows more. */
export function laterSettings(known, said) {
  const steps = (one) => [one.revision, one.audit?.length ?? 0, one.storage?.used_bytes ?? 0], [was, is] = [steps(known), steps(said)], at = is.findIndex((step, i) => step !== was[i]);
  return at >= 0 && is[at] < was[at] ? known : said;
}

/** The group of a web is the state of its last version; one that came late stays where it was (webs-state.js). */
/** Something was decided of it, its answer was lost and its state has not been read since. */
export const unsure = (version) => Boolean(version?.sent?.open && !version.sent.read);
export const stateOf = (web) => (web.reading ? "reading" : !web.versions ? "unread" : !web.versions.length ? "empty" : unsure(web.versions[0]) ? "unsure" : STATES.includes(web.versions[0].state) ? web.versions[0].state : "unread");
/** What waits for somebody goes first. The new ones of others go last, each one under those that came before it, where they move no row (webs-state.js). */
export function grouped(webs) {
  const of = (id) => webs.filter((web) => (web.late === "new" ? "new" : web.late ? "late" : stateOf(web)) === id);
  return [...["unsure", "propuesta", "empty", "aprobada", "descartada", "unread", "late"].map((id) => ({ id, webs: of(id) })), { id: "new", webs: of("new").reverse() }].filter((group) => group.webs.length);
}
/** What waits for whoever decides and is still at the end (`held`), and whether there is `more` of it, in its place. */
export function waiting(webs) {
  const mine = webs.filter((web) => web.caps.can_decide && stateOf(web) === "propuesta"), held = mine.filter((web) => web.late);
  return { held, more: held.length < mine.length };
}
const plainText = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const matching = (webs, text) => { const wanted = plainText(text.trim()); return wanted ? webs.filter((web) => plainText(web.name).includes(wanted)) : webs; };

/** The address that a name suggests, and the label that follows the last one: v2 → v3. */
export const slugOf = (name) => plainText(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/, "");
export function nextLabel(versions) {
  const used = new Set(versions.map(({ label }) => label)), [, stem = "v", n = String(versions.length)] = /^(.*?)(\d{1,6})$/.exec(versions[0]?.label ?? "") ?? [];
  for (let i = Number(n) + 1; ; i++) {
    const next = stem.slice(0, 80 - String(i).length) + i;
    if (!used.has(next)) return next;
  }
}

/** What is missing in a form before it is sent, or null. The server checks all of it again. */
export const newWebProblem = ({ name, slug, source, repository }) => (!name.trim() ? "name" : !SLUG.test(slug) || ["api", "auth", "shell", "aplicaciones", "healthz", "admin"].includes(slug) ? "slug" : source === "github" && !REPOSITORY.test(repository.trim()) ? "repository" : null);
export function uploadProblem({ files, label, source, ref }, versions = []) {
  if (!files?.length) return "file";
  if (!LABEL.test(label)) return "label";
  if (versions.some((version) => version.label === label)) return "exists";
  return (source === "commit" && !COMMIT.test(ref.trim().toLowerCase())) || (source === "branch" && !ref.trim()) ? "ref" : null;
}
export const newWebBody = ({ name, slug, project, source, repository }) => ({ slug, name: name.trim(), project_id: project || null, source: source === "github" ? { type: "github", repository: repository.trim() } : { type: "upload" } });
/** With an upload by hand, the reference of the version is what whoever uploads it says that changes. */
export function uploadQuery({ label, source, ref, note }) {
  const query = new URLSearchParams({ label, source_type: source }), text = (source === "upload" ? note : source === "commit" ? ref.toLowerCase() : ref).replace(/\s+/g, " ").trim();
  if (text) query.set("source_ref", text);
  return query;
}

/** Why something was not done (work-actions.js says the rest: no permission, no answer). */
export function problemOf(status, code) {
  const known = { slug_exists: "slug_exists", version_exists: "exists", ingest_busy: "busy", invalid_archive: "invalid_archive", state_conflict: "changed", settings_conflict: "changed" }[code];
  if (known) return { kind: known };
  return { kind: { 400: "invalid", 403: "denied", 404: "gone", 409: "changed", 413: "big", 415: "invalid_archive" }[status] ?? "down" };
}

/** What somebody marked in a form filled in with `before`, put over what there is `now`. What they did not touch stays as it is now, also its order. */
export function marksOver(before, marked, now) {
  return Object.fromEntries(Object.entries(now).map(([what, rule]) => {
    const was = before[what], is = marked[what];
    const list = (type) => [...rule[type].filter((id) => !was[type].includes(id) || is[type].includes(id)), ...is[type].filter((id) => !was[type].includes(id) && !rule[type].includes(id))];
    return [what, { ...rule, all_internal: is.all_internal === was.all_internal ? rule.all_internal : is.all_internal, roles: list("roles"), user_ids: list("user_ids") }];
  }));
}

/** What changed between two settings, as a list of { who, what, on } and the two warnings. */
export function rulesChanged(before, after) {
  const of = (rule = {}) => new Set([...(rule.all_internal ? ["*"] : []), ...(rule.roles ?? []), ...(rule.user_ids ?? [])]), changes = [];
  for (const what of ["read", "create", "publish", "decide"]) {
    const was = of(before?.permissions?.[what]), is = of(after?.permissions?.[what]);
    for (const who of new Set([...was, ...is])) if (was.has(who) !== is.has(who)) changes.push({ who, what, on: is.has(who) });
  }
  const [from, to] = [before?.storage_warning_bytes, after?.storage_warning_bytes];
  return { changes, warning: Number.isSafeInteger(from) && Number.isSafeInteger(to) && from !== to ? { from, to } : null };
}
