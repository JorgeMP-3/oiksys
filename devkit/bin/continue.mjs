// The portal identifies the published source without giving the kit a portal session or giving the portal
// write access to Git. Read only blobs into a new directory. No checkout hooks, scripts or instructions run.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { REPOSITORIES } from "../installation.mjs";
import { readHistory, readRecord, validateDetails, writeRecord } from "./hand-in.mjs";
import { alike, packed, sourceFile } from "./pack.mjs";
import { run } from "./environment.mjs";
import es from "./es.mjs";

const MANIFEST = "oiksys-modulo.json", CHOICES = ".oiksys-conflicts";
const valid = ok => { if (!ok) throw new Error("invalid_copy"); };
const same = (a, b) => a === b || (a && b && a.equals(b));
const put = (dir, file, bytes) => {
  const path = join(dir, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { flag: "wx" });
};

function sources(history, commit) {
  const files = new Map();
  let total = 0;
  for (const { path, size, read } of history.files(commit)) {
    if (path.startsWith("dist/")) continue;
    valid(sourceFile(path) && !/[\\:\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path) && path.split("/").every(part => part && !/[. ]$/.test(part)));
    valid(files.size < 2000 && size <= 5_000_000 && (total += size) <= 40_000_000);
    files.set(path, read());
  }
  return files;
}

// Remove the mechanical version bump from the three-way merge. Audience and owner changes still conflict.
function number(files, version) {
  const manifest = JSON.parse(files.get(MANIFEST));
  files.set(MANIFEST, Buffer.from(JSON.stringify({ ...manifest, version }, null, 2) + "\n"));
}

function combine(temp, writes, file, mine, base, published, conflicts) {
  if (same(mine, base)) return published;
  if (same(published, base) || same(mine, published)) return mine;
  if ([mine, base, published].every(bytes => bytes && !bytes.includes(0))) {
    for (const [name, bytes] of Object.entries({ mine, base, published })) writeFileSync(join(temp, name), bytes);
    const result = run("git", ["merge-file", "-p", "-L", "local", "-L", "base", "-L", "published", "mine", "base", "published"],
      { cwd: temp, encoding: null, maxBuffer: 20_000_000 });
    valid(result.status !== null && result.status >= 0 && result.status <= 127);
    if (!result.status) return result.stdout;
    conflicts.push(file);
    return result.stdout;
  }
  // An addition, deletion or a binary file: keep both sides separately, including the absence of one.
  conflicts.push(file);
  writes.set(`${CHOICES}/local/${file}`, mine);
  writes.set(`${CHOICES}/published/${file}`, published);
  return mine;
}

export const unresolved = dir => existsSync(join(dir, CHOICES)) || packed(dir).files.some(file =>
  /^(?:<<<<<<< local|>>>>>>> published)\r?$/m.test(readFileSync(join(dir, file), "utf8")));

export async function resume(ticket, out, local) {
  if (!REPOSITORIES) { console.error(es.noRepositories); return 1; }
  if (existsSync(out)) { console.error(es.exists(out)); return 1; }
  const temp = mkdtempSync(join(tmpdir(), "oiksys-continue-"));
  try {
    const plan = JSON.parse(readFileSync(ticket, "utf8"));
    valid(plan?.schema_version === "oiksys-edit.v1" && typeof plan.name === "string" && /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(plan.name)
      && Number.isSafeInteger(plan.repository) && !(plan.restore && local));
    validateDetails({ requested: plan.requested, restore: plan.restore?.version });
    const history = await readHistory(join(temp, "history"), plan, REPOSITORIES);
    const { reference, main, version } = history;
    const files = sources(history, plan.restore?.commit ?? plan.published.commit);
    number(files, version);
    const conflicts = [];
    let mine, before, draft, left = [];
    if (local) {
      valid(!unresolved(local));
      const from = readRecord(local);
      if (!from) throw Object.assign(new Error("recordBroken"), { code: "recordBroken" });
      valid(from.name === plan.name && from.reference === reference && history.has(from.base)
        && (!from.id || (from.id === plan.repository && from.repositories === REPOSITORIES)));
      draft = from.draft;
      before = sources(history, from.base);
      const own = packed(local);
      left = own.left;
      mine = new Map(own.files.map(path => [path, readFileSync(join(local, path))]));
      number(before, version);
      number(mine, version);
    }
    const writes = new Map();
    const paths = local ? new Set([...files.keys(), ...before.keys(), ...mine.keys()]) : files.keys();
    for (const file of paths) {
      writes.set(file, local ? combine(temp, writes, file, mine.get(file), before.get(file), files.get(file), conflicts) : files.get(file));
    }
    for (const [file, bytes] of writes) if (!bytes) writes.delete(file);
    // Two names that are one on many computers. Joined, one would take the place of the other there, so nothing is written.
    const twins = alike(writes.keys());
    if (twins && local) { console.error(es.alike(twins)); return 1; }
    // Never open an existing directory for writing. The record goes last, only on a complete copy, and nothing is left of an incomplete one.
    mkdirSync(out);
    try { for (const [file, bytes] of writes) put(out, file, bytes); }
    catch (error) {
      rmSync(out, { recursive: true, force: true });
      if (!twins || error.code !== "EEXIST") throw error;
      console.error(es.alike(twins));
      return 1;
    }
    const record = { name: plan.name, repositories: REPOSITORIES, id: plan.repository, reference, draft,
      requested: plan.requested ?? null, base: plan.published.commit, seen: main, restore: plan.restore?.version ?? null, files: [] };
    writeRecord(out, record);
    if (left.length) console.log(es.stays(left));
    if (conflicts.length) { console.error(es.conflicts(out, conflicts)); return 1; }
    console.log(es.resumed(plan.published.version, version, out, plan.restore?.version, local));
    return 0;
  } catch (error) {
    console.error(Object.hasOwn(es.handInFailed, error.code) ? es.handInFailed[error.code](error.detail) : es.badPlan);
    return 1;
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
