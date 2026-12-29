#!/usr/bin/env node
// The collector: brings the versions of the tools that the team has handed in, and keeps one copy of each beside the
// published ones. It is a program apart from the portal because it has the key of the Git host: the portal can only tell
// it «look now», and reads what it left. It publishes nothing, knows nothing of the database and runs nothing it brings.
//
//   <tools>/.handed-in/index.json     what there is, and why something cannot be published
//   <tools>/.handed-in/<digest>/      the built page and the manifest of a version: what is opened and what is published
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadCatalogue } from "../../devkit/catalogue/catalogue.mjs";
import { checkSecrets } from "../../devkit/check/check.mjs";
import { gitApi } from "./git-api.mjs";
import { rebuild } from "./rebuild.mjs";
import { listen } from "./socket.mjs";
import { stageBundle } from "./bundle.mjs";
import { refuse, repositories } from "./repositories.mjs";

// A fault of this computer, and not of what was handed in: it is told as such, and that version is asked for again.
const OURS = new Set(["ENOSPC", "EACCES", "EPERM", "EMFILE", "ENFILE", "EIO", "EROFS", "ENOMEM", "EDQUOT"]);
const REASONS = { secret_in_bundle: "secret", personal_tool: "personal" };

export async function readIndex(dir) {
  try { return JSON.parse(await readFile(join(dir, "index.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return { looked: null, state: "never", repositories: [] }; throw error; }
}
async function writeIndex(dir, index) {
  const next = join(dir, ".index-next");
  // Keep the three newest trials of each repository. The registration of an older version and the
  // published files are independent of this cache. Preserve its commit even after reclaiming the files.
  const keep = new Set();
  for (const repo of index.repositories) {
    const versions = Object.keys(repo.versions).filter(v => repo.versions[v].digest)
      .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
    for (const [i, version] of versions.entries()) {
      if (i >= 3) delete repo.versions[version].digest;
      else keep.add(repo.versions[version].digest);
    }
  }
  const bytes = JSON.stringify(index);
  if (Buffer.byteLength(bytes) > 32_000_000) throw new Error("index_full");
  await writeFile(next, bytes, { mode: 0o644, flush: true });
  await rename(next, join(dir, "index.json"));
  // Clean after committing the index. A cut leaves an extra copy, never a dangling reference.
  for (const name of await readdir(dir)) {
    if ((/^[0-9a-f]{64}$/.test(name) && !keep.has(name)) || /^\.incoming-[A-Za-z0-9]{6}$/.test(name))
      await rm(join(dir, name), { recursive: true, force: true });
  }
}

// One version, once: its files are looked at in a folder that is thrown away, and only the page and the manifest stay.
async function bring(dir, source, repository, { version, commit }, verify, previous) {
  const files = await source.files(repository, commit), work = await mkdtemp(join(tmpdir(), "oiksys-collected-"));
  let staged;
  try {
    try { for (const [path, bytes] of files) { await mkdir(dirname(join(work, path)), { recursive: true }); await writeFile(join(work, path), bytes, { flag: "wx" }); } }
    catch (error) { throw OURS.has(error.code) ? error : refuse("strange_files"); } // A file and a folder with one name.
    if (checkSecrets(work).errors.length) throw refuse("secret");
    try { staged = await stageBundle(dir, work, false); }
    catch (error) { throw OURS.has(error.code) ? error : refuse(REASONS[error.message] ?? "invalid"); }
    const { manifest, digest } = staged;
    if (manifest.version !== version) throw refuse("other_version");
    const catalogue = loadCatalogue().capabilities;
    if (manifest.capacidades.some((asked) => catalogue.find((one) => one.id === asked.id)?.tipo === "accion")) throw refuse("writes");
    if (previous && digest !== previous.digest) throw refuse("other_version");
    if (verify) await verify(work, files);
    if (!await lstat(join(dir, digest)).catch(() => null)) await rename(staged.dist, join(dir, digest));
    return verify ? { digest, rebuilt: true } : { digest };
  } finally { await staged?.cleanup(); await rm(work, { recursive: true, force: true }); }
}

/**
 * Asks once, and leaves the index as it is now. A trial from before server builds is checked once at its original commit. A fault of one
 * repository stays in it, said in its `notices`: what it had is kept and the ones after it arrive. Only a host that does not
 * answer, a key that it does not accept or a fault of this computer stops the look.
 */
export async function look({ dir, source, now = Date.now, verify }) {
  await mkdir(dir, { recursive: true });
  const before = await readIndex(dir), known = new Map(before.repositories.map((one) => [one.id, one])), found = [];
  try {
    const list = await source.list();
    for (const repository of list.repositories) {
      const { id, name, archived } = repository, versions = { ...known.get(id)?.versions }, notices = [], unread = [];
      if (!repository.private) { found.push({ id, name, public: true, versions }); continue; }
      // Throws what is not of this repository. What it has brought until then is kept.
      const ofThis = async (error) => { if (error.host || OURS.has(error.code)) throw error; await source.answers(); };
      try {
        const tags = await source.versions(name).catch(async (error) => { await ofThis(error); notices.push({ code: "unread", versions: [] }); return { versions: [] }; });
        if (archived && tags.versions.length) notices.push({ code: "archived" });
        if (tags.nearly) notices.push({ code: "tag", tag: tags.nearly });
        if (tags.more) notices.push({ code: "more_versions" });
        for (const { version, commit } of tags.versions) {
          const previous = versions[version];
          if (previous) {
            versions[version] = { ...previous, moved: previous.commit !== commit };
            if (!verify || !previous.digest || previous.rebuilt === true) continue;
          }
          if (archived) continue; // Nothing new comes from it, and its row says so.
          // An upgrade never lets a moved tag replace the bytes already known by this number.
          const pin = previous ? { commit: previous.commit, at: previous.at, moved: previous.commit !== commit } : { commit, at: now() };
          try { versions[version] = { ...pin, ...await bring(dir, source, repository, { version, commit: pin.commit }, verify, previous) }; }
          catch (error) { if (error.refused) versions[version] = { ...pin, refused: error.refused }; else { await ofThis(error); unread.push(version); } }
        }
        if (unread.length) notices.push({ code: "unread", versions: unread.slice(0, 5) });
      } finally { if (Object.keys(versions).length || notices.length) found.push({ id, name, public: false, archived, versions, notices }); }
    }
    // One that is no longer there is remembered, so that its numbers never carry other files if it comes back. If there are
    // more than fit, it may be there.
    for (const [id, old] of known) if (!found.some((one) => one.id === id)) found.push(list.more ? old : { ...old, gone: true });
    const index = { looked: now(), state: "ok", more: list.more, repositories: found };
    await writeIndex(dir, index);
    return index;
  } catch (error) {
    // What was brought before the fault stays, and the rest is as it was: a silence is not «there is nothing».
    const partial = [...new Map([...before.repositories, ...found].map((one) => [one.id, one])).values()];
    const index = { looked: before.looked, state: error.reason ?? "failed", more: before.more === true, repositories: partial };
    await writeIndex(dir, index);
    return index;
  }
}

// Started by itself, it waits for «look now» in a private socket. It answers how it went, and never with what.
export async function serve({ dir, address, key, socket, api, lab = false }) {
  const source = repositories({ address, key, ...(api ? { fetchImpl: gitApi(api, lab) } : {}) });
  let looking = null;
  const refresh = () => looking ??= look({ dir, source, verify: api ? rebuild : undefined }).catch(() => ({ state: "failed" })).finally(() => { looking = null; });
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/look") return res.writeHead(404).end();
    const { state } = await refresh();
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ state }));
  });
  await listen(server, socket);
  if (api) {
    const timer = setInterval(refresh, 300_000).unref();
    server.once("close", () => clearInterval(timer));
    void refresh();
  }
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { OIKSYS_COLLECTOR_DIR: dir, OIKSYS_COLLECTOR_ADDRESS: address, OIKSYS_COLLECTOR_KEY_FILE: file, OIKSYS_COLLECTOR_SOCKET: socket } = process.env;
  try {
    if (!dir || !address || !file || !socket) throw new Error("missing_settings");
    const info = await lstat(file);
    if (!info.isFile() || (info.mode & 0o077)) throw new Error("private_key_file_required");
    const key = (await readFile(file, "utf8")).trim();
    if (!key) throw new Error("empty_key_file");
    await serve({ dir, address, key, socket, api: process.env.OIKSYS_GIT_SOCKET, lab: process.env.LAB === "1" });
    console.log("collector ready");
  } catch (error) { console.error(/^[a-z_]+$/.test(error.message) ? error.message : "collector_failed"); process.exit(1); }
}
