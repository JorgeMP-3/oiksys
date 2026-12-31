// Each tool is a private repository of the company. Versions are tags on main. Work in progress lives on draft alone.
// The only file of the kit that knows how a repository is made. Its address is `repositories` in installation.json:
// without one, nothing here runs.
// What goes up is kept first, on this computer, and is told by a code: what the person saw is what is uploaded.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { run } from "./environment.mjs";
import { DEVKIT } from "./prepare.mjs";
import { RECORD, hasPhone, packed } from "./pack.mjs";
import { secretErrors } from "../check/check.mjs";

const SHA = /^[0-9a-f]{40}$/;
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;
const later = (a, b) => { for (let i = 1; i < 4; i++) if (a[i] !== b[i]) return Number(a[i]) > Number(b[i]); return false; };
const isLocal = (address) => new URL(address).protocol === "http:"; // installation.mjs admits it only for this computer
const fail = (code, detail) => { throw Object.assign(new Error(code), { code, detail }); };
const folder = (manifest) => path.join(DEVKIT, "propuestas", `${manifest.nombre}-${manifest.version}.git`);

// Git with nothing of this person's settings: no hooks, no signature, no other address in place of this one, no saved
// login, and the bytes as they are, also on Windows.
function git(dir, args, { env = {}, input, encoding = "utf8" } = {}) {
  const none = path.join(dir, "no-settings");
  if (!existsSync(none)) writeFileSync(none, "");
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const result = run("git", ["-c", "core.autocrlf=false", "-c", "core.fileMode=false", "-c", "credential.helper=", ...args],
    { cwd: dir, input, encoding, maxBuffer: 64 * 1024 * 1024, timeout: 120_000, env: { ...clean, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: none, GIT_ATTR_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_DIR: dir, ...env } });
  if (result.status !== 0) fail("git", String(result.stderr || result.error?.message || "").trim().split("\n").slice(-3).join("\n"));
  return result.stdout;
}

/** Keeps the checked files, with the built page, as they will go up. @returns {string} the code that names them */
export function keep(manifest, copy, files, dir = folder(manifest)) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  git(dir, ["init", "--quiet", "--bare", "--object-format=sha1", dir]);
  git(dir, ["add", "--force", "--pathspec-from-file=-", "--pathspec-file-nul"], { env: { GIT_WORK_TREE: copy, GIT_LITERAL_PATHSPECS: "1" }, input: files.join("\0") });
  return git(dir, ["write-tree"]).trim().slice(0, 12);
}

/** The whole name of what was kept with that code, or null: another code, or another version of the tool. */
export function kept(manifest, code, dir = folder(manifest)) {
  if (!/^[0-9a-f]{12}$/.test(code ?? "") || !existsSync(path.join(dir, "index"))) return null;
  const tree = git(dir, ["write-tree"]).trim();
  return tree.startsWith(code) ? tree : null;
}

// The login is the one of the person, asked of `gh` for that address and never for this computer. It is not written
// anywhere, and it does not go among the arguments of a program, where the others of the computer could read it.
function personLogin(address) {
  if (isLocal(address)) return null;
  const asked = run("gh", ["auth", "token", "--hostname", new URL(address).hostname]);
  return asked.status === 0 && asked.stdout.trim() ? asked.stdout.trim() : fail("noSession", new URL(address).hostname);
}

/** Where the work of this folder started. One that is there and cannot be read is said: a new one in its place would forget it. */
export function readRecord(dir) {
  let text;
  try { text = readFileSync(path.join(dir, RECORD), "utf8"); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
  try { return JSON.parse(text); } catch { return fail("recordBroken"); }
}
// Beside it and then in its place, so that a cut leaves the one of before.
export function writeRecord(dir, record) {
  const file = path.join(dir, RECORD);
  writeFileSync(file + ".next", JSON.stringify(record, null, 2) + "\n");
  renameSync(file + ".next", file);
}

// Consent belongs to this tool at this organisation, and only covers paths that actually went up.
export function savedFiles(dir, name, address) {
  const record = readRecord(dir);
  return new Set(record?.repositories === address && record.name === name && Number.isSafeInteger(record.id)
    && Array.isArray(record.files) ? record.files : []);
}

// Whoever goes on with a tool on another computer has it from its repository.
function cameFrom(dir, remote) {
  const shown = run("git", ["-C", dir, "rev-parse", "--show-prefix"]);
  if (shown.status !== 0 || shown.stdout.trim()) return false;
  const origin = run("git", ["-C", dir, "remote", "get-url", "origin"]);
  return origin.status === 0 && origin.stdout.trim().replace(/\.git$/, "") === remote.replace(/\.git$/, "");
}

// A public reference shared by the author's folder, its files and the commits. Unlike a name or an email it
// distinguishes two tools made by the same person. It is not proof of identity and grants no permission.
const reference = (message) => message?.match(/^Tool: ([0-9a-f-]{36})$/m)?.[1];
export function toolReference(dir, name, address) {
  const record = readRecord(dir);
  if (record?.name === name && /^[0-9a-f-]{36}$/.test(record.reference)) return record.reference;
  const message = address && cameFrom(dir, `${address}/${name}.git`)
    ? run("git", ["-C", dir, "log", "-1", "--format=%H%n%B", "HEAD"]).stdout : null;
  const id = reference(message) ?? randomUUID();
  const base = message?.match(/^([a-f0-9]{40})\nVersion /)?.[1] ?? message?.match(/^Base: ([a-f0-9]{40})$/m)?.[1];
  const draft = message?.match(/^([a-f0-9]{40})\nSave work in progress\n/)?.[1];
  writeRecord(dir, { ...record, name, reference: id, ...(base && { base }), draft: draft ?? null });
  return id;
}

function access(remote, login) {
  const { origin } = new URL(remote);
  return { secret: login ? { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.${origin}/.extraHeader`, GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${login}`).toString("base64")}` } : {} };
}
function fetchHistory(own, remote, login) {
  const { secret } = access(remote, login);
  git(own, ["fetch", "--quiet", "--no-tags", "--prune", remote, "+refs/heads/*:refs/there/*", "+refs/tags/*:refs/tags/*"], { env: secret });
  const refs = new Map(git(own, ["for-each-ref", "--format=%(refname) %(objectname) %(*objectname)"]).split("\n").filter(Boolean)
    .map((line) => { const [ref, id, peeled] = line.split(" "); return [ref, peeled || id]; }));
  return { refs, main: refs.get("refs/there/main") };
}

// A direct delivery remembers its commit. If a colleague forwarded a file, the maker can only know its
// exact tree. A proposed copy that never reached the host cannot advance the starting point by itself.
export function startingPoint(dir, name, address) {
  const reference = toolReference(dir, name, address), record = readRecord(dir);
  const base = SHA.test(record.base) ? record.base : null;
  const seen = SHA.test(record.seen) ? record.seen : base;
  const previous = SHA.test(record.prepared) ? record.prepared : null;
  return { reference, base, seen, previous, requested: record.requested ?? null, restore: record.restore ?? null };
}

export function validateDetails({ requested, by, restore }) {
  for (const name of [requested, by]) if (name != null && (typeof name !== "string" || !name.trim()
    || name.length > 100 || /[<>@\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name) || hasPhone(name)
    || secretErrors("commit", Buffer.from(name)).length)) fail("badPerson");
  if (restore != null && (typeof restore !== "string" || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(restore))) fail("badPlan");
}

function checkStart(own, main, point) {
  if ((main ?? null) === point.seen) return point.base;
  if (main && point.previous && git(own, ["rev-parse", `${main}^{tree}`]).trim() === point.previous) return main;
  fail("anotherDelivery");
}

// Bind consent to both the checked copy and its starting point. A new copy in the same kit with the same
// name and number, or a change to the people in the manifest, needs its own yes.
function sourceDigest(contents) {
  return hash(contents.map(([file, bytes]) => [file, createHash("sha256").update(bytes).digest("hex")]));
}

export function preview(dir, manifest, tree, address, point, fileOnly, contents) {
  const own = folder(manifest);
  validateDetails(point);
  if (!fileOnly && point.seen) {
    const { main, refs } = fetchHistory(own, `${address}/${manifest.nombre}.git`, personLogin(address));
    versionsOnMain(own, main, refs);
    if (!main || git(own, ["rev-parse", `${main}^{tree}`]).trim() !== tree) checkStart(own, main, point);
  }
  const record = readRecord(dir);
  if (record.prepared !== tree) writeRecord(dir, { ...record, prepared: tree, previous: point.previous });
  else point.previous = record.previous ?? null;
  if (fileOnly) return;
  const approval = { address, tree, point, source: sourceDigest(contents) };
  writeFileSync(path.join(own, "approval.json"), JSON.stringify(approval));
  return hash(approval).slice(0, 12);
}

export function approvedCopy(dir, manifest, address, code) {
  const own = folder(manifest);
  if (!existsSync(path.join(own, "approval.json"))) return null;
  const approval = JSON.parse(readFileSync(path.join(own, "approval.json")));
  if (approval.address !== address || hash(approval).slice(0, 12) !== code || approval.source !== sourceDigest(packed(dir).files.map(file => [file, readFileSync(path.join(dir, file))]))
      || kept(manifest, approval.tree.slice(0, 12)) !== approval.tree) return null;
  return approval;
}

// The person responsible is in the manifest, independently of who handed in this commit.
function responsible(dir, tip) {
  try { return JSON.parse(git(dir, ["cat-file", "blob", `${tip}:oiksys-modulo.json`])).dueno; }
  catch { return null; }
}

// A tag on its own can point anywhere, including at a draft. Only extend a history of kit versions.
function versionsOnMain(dir, main, refs) {
  const versions = new Set();
  if (!main) return versions;
  for (const line of git(dir, ["log", "--format=%H %s", main]).trimEnd().split("\n")) {
    const [id, label, version, extra] = line.split(" "), tag = `v${version}`;
    if (label !== "Version" || extra !== undefined || !VERSION.test(tag) || refs.get(`refs/tags/${tag}`) !== id) fail("versionHistory");
    versions.add(tag);
  }
  return versions;
}

function repositoryApi(address, login) {
  const { origin, hostname } = new URL(address);
  return async (method, route, body) => {
    let response;
    try {
      response = await fetch((hostname === "github.com" ? "https://api.github.com" : `${origin}/api/v3`) + route, {
        method, redirect: "manual", signal: AbortSignal.timeout(30_000), body: body && JSON.stringify(body),
        headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "oiksys-kit", ...(login ? { authorization: `Bearer ${login}` } : {}) },
      });
    } catch { fail("unreachable", address); }
    if (response.status === 401) fail("noSession", hostname);
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}

// The download from the signed-in portal supplies no address or credentials. Verify the repository, the tag
// and its pinned commit, and make sure no other proposal is waiting before combining any files.
export async function readHistory(own, plan, address) {
  const login = personLogin(address), owner = new URL(address).pathname.slice(1);
  const found = await repositoryApi(address, login)("GET", `/repos/${owner}/${plan.name}`);
  if (found.status !== 200 || found.body?.id !== plan.repository || found.body.private !== true || found.body.archived) fail("nameTaken", address + "/" + plan.name);
  mkdirSync(own);
  git(own, ["init", "--quiet", "--bare", "--object-format=sha1", own]);
  const { main, refs } = fetchHistory(own, `${address}/${plan.name}.git`, login);
  const versions = versionsOnMain(own, main, refs);
  const has = commit => SHA.test(commit) && [...versions].some(tag => refs.get(`refs/tags/${tag}`) === commit);
  const pinned = item => has(item?.commit) && typeof item.version === "string" && versions.has("v" + item.version) && refs.get(`refs/tags/v${item.version}`) === item.commit;
  if (!pinned(plan.published) || (plan.restore && !pinned(plan.restore))) fail("versionHistory");
  if (hash(main) !== plan.reviewed) fail("anotherDelivery");
  const toolOf = commit => reference(git(own, ["show", "-s", "--format=%B", commit]));
  const tool = toolOf(plan.published.commit);
  if (!tool || toolOf(main) !== tool || (plan.restore && toolOf(plan.restore.commit) !== tool)) fail("versionHistory");
  const last = [...versions].map(tag => tag.match(VERSION)).reduce((a, b) => later(a, b) ? a : b);
  const next = last.slice(1).map(Number);
  for (let i = 2; i >= 0; i--) {
    if (++next[i] <= 999999) break;
    if (!i) fail("versionHistory");
    next[i] = 0;
  }
  return { reference: tool, main, has, version: next.join("."),
    files(commit) {
      if (!has(commit)) fail("versionHistory");
      return git(own, ["ls-tree", "-r", "-l", "-z", commit]).split("\0").filter(Boolean).map(line => {
        const match = line.match(/^100(?:644|755) blob ([a-f0-9]{40}) +(\d+)\t(.+)$/);
        if (!match) fail("versionHistory");
        return { path: match[3], size: Number(match[2]), read: () => git(own, ["cat-file", "blob", match[1]], { encoding: null }) };
      });
    } };
}

// Git says in its own words why it did not push. What the person needs is whether somebody else was first, and that is in the repository.
async function push(own, remote, login, args, { branch, before, commit, taken }) {
  const { secret } = access(remote, login);
  try { git(own, ["push", "--quiet", ...args], { env: secret }); }
  catch (error) {
    for (let turn = 0; turn < 3; turn++) {
      let now;
      try { now = fetchHistory(own, remote, login).refs.get("refs/there/" + branch); } catch { break; }
      if (now === commit) return; // It arrived, and only the answer was lost.
      if (now !== before) fail(taken);
      await new Promise((done) => setTimeout(done, 400)); // The other one may be about to finish.
    }
    throw error;
  }
}

/**
 * Uploads what was kept as a version of its repository, which is created the first time.
 * @returns {Promise<{ url: string, again: boolean }>} `again`: that same version was already there
 */
export async function handIn(dir, manifest, tree, { address, login = personLogin(address), draft, forwarded, point = startingPoint(dir, manifest.nombre, address) }) {
  const owner = new URL(address).pathname.slice(1), name = manifest.nombre;
  const url = `${address}/${name}`, remote = `${url}.git`, own = forwarded?.staging ?? draft ?? folder(manifest);
  const api = repositoryApi(address, login);
  const tool = point.reference;
  const record = forwarded ? null : readRecord(dir);
  let found = await api("GET", `/repos/${owner}/${name}`);
  const remember = (files = [], base = null) => {
    if (!forwarded) writeRecord(dir, { ...record, repositories: address, id: found.body.id, name, reference: tool, files,
      ...(base && (draft ? { draft: base } : { base, seen: base, prepared: null, previous: null, restore: null })) });
  };
  const created = found.status === 404;
  if (created) {
    if (point.seen || (record?.repositories === address && record.id)) fail("nameTaken", url);
    found = await api("POST", `/orgs/${owner}/repos`, { name, private: true, description: manifest.titulo, has_issues: false, has_wiki: false, has_projects: false });
    // The name is taken by one this person cannot see.
    if (found.status === 422) fail("nameTaken", url);
    if (found.status !== 201 || !Number.isSafeInteger(found.body?.id)) fail("mayNotCreate", owner);
    if (found.body.private !== true) fail("publicRepository", url);
    remember(); // If the connection breaks during the push, this folder can still try again.
  } else {
    if (found.status !== 200) fail(found.status < 400 ? "nameTaken" : "unreachable", url);
    if (!Number.isSafeInteger(found.body?.id) || (record?.repositories === address && record.id !== found.body.id)) fail("nameTaken", url);
  }
  if (found.body.private !== true) fail("publicRepository", url);

  // The colleague has no tool folder. After a confirmed creation, remember only this pairing locally, outside
  // the temporary copy. An empty file is enough. Its name binds it to the private repository's actual number.
  const pending = forwarded && path.join(homedir(), ".config", "oiksys", "pending",
    createHash("sha256").update(JSON.stringify([address, found.body.id, name, tool, manifest.dueno.correo])).digest("hex"));
  if (created && pending) {
    mkdirSync(path.dirname(pending), { recursive: true, mode: 0o700 });
    writeFileSync(pending, "", { flag: "wx", mode: 0o600 });
  }

  const { refs, main } = fetchHistory(own, remote, login);
  // The maker may have had no account when a colleague first handed it in. Never trust a repository number
  // from an archive or use an unrelated folder of the colleague. Compare with the last actual upload.
  if (forwarded && refs.size === 0) {
    if (!existsSync(pending)) fail("emptyRepository", name);
  } else if (forwarded || (!created && record?.repositories !== address && !cameFrom(dir, remote))) {
    const tip = main ?? refs.get("refs/there/draft");
    if (!tip || reference(git(own, ["show", "-s", "--format=%B", tip])) !== tool) fail("nameTaken", url);
    if (forwarded && main) {
      const owner = responsible(own, tip)?.correo;
      if (owner !== manifest.dueno.correo) fail("nameTaken", url);
    } else if (forwarded) {
      const maker = responsible(own, tip);
      if (!maker || maker.correo !== manifest.dueno.correo || maker.nombre !== manifest.dueno.nombre) fail("draftMaker");
    }
  }
  const done = (again, commit) => {
    if (pending) {
      rmSync(pending, { force: true });
    } else {
      const files = savedFiles(dir, name, address);
      for (const file of git(own, ["ls-tree", "-r", "--name-only", "-z", tree]).split("\0")) if (file && !file.startsWith("dist/")) files.add(file);
      remember([...files], commit);
    }
    rmSync(own, { recursive: true, force: true });
    return { url, again };
  };
  if (draft) {
    const before = refs.get("refs/there/draft");
    if (before && git(own, ["rev-parse", `${before}^{tree}`]).trim() === tree) return done(true, before);
    // Reading the publication does not mean the person has seen somebody else's unfinished work.
    if ((before ?? null) !== (record?.draft ?? null)) fail("anotherDraft");
    // The owner may not even be filled in yet.
    const commit = git(own, ["-c", "user.name=OikSys", "-c", "user.email=kit@oiksys.invalid", "commit-tree", tree,
      ...(before ? ["-p", before] : []), "-m", "Save work in progress", "-m", `Tool: ${tool}`, ...(point.base ? ["-m", `Base: ${point.base}`] : [])]).trim();
    await push(own, remote, login, [`--force-with-lease=refs/heads/draft:${before ?? ""}`, remote, `${commit}:refs/heads/draft`], { branch: "draft", before, commit, taken: "anotherDraft" });
    return done(false, commit);
  }
  const versions = versionsOnMain(own, main, refs), tag = `v${manifest.version}`, mine = tag.match(VERSION);
  if (refs.has(`refs/tags/${tag}`)) {
    if (!versions.has(tag)) fail("versionHistory");
    if (git(own, ["rev-parse", `refs/tags/${tag}^{tree}`]).trim() !== tree) fail("versionTaken", manifest.version);
    return done(true, refs.get(`refs/tags/${tag}`));
  }
  const base = checkStart(own, main, point);
  const last = [...versions].map((version) => version.match(VERSION)).reduce((a, b) => (a && later(a, b) ? a : b), null);
  if (last && !later(mine, last)) fail("versionBehind", last[0].slice(1));
  // The maker in the manifest answers for the tool. They need not have asked for this change or handed it in.
  const by = isLocal(address) ? point.by ?? null : (await api("GET", "/user")).body?.login;
  if (!isLocal(address) && !by) fail("noSession", new URL(address).hostname);
  validateDetails({ ...point, by });
  const delivery = JSON.stringify({ requested: point.requested, by, base, restore: point.restore });
  const commit = git(own, ["commit-tree", tree, ...(main ? ["-p", main] : []), "-m", `Version ${manifest.version}`, "-m", `Tool: ${tool}`, "-m", `Delivery: ${delivery}`],
    { env: { GIT_AUTHOR_NAME: point.requested ?? "OikSys", GIT_AUTHOR_EMAIL: "kit@oiksys.invalid",
      GIT_COMMITTER_NAME: by ?? "OikSys", GIT_COMMITTER_EMAIL: "kit@oiksys.invalid" } }).trim();
  // Both or neither: a version is never half there.
  await push(own, remote, login, ["--atomic", remote, `${commit}:refs/heads/main`, `${commit}:refs/tags/${tag}`], { branch: "main", before: main, commit, taken: "anotherDelivery" });
  return done(false, commit);
}
