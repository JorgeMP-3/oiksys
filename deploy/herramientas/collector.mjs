#!/usr/bin/env node
// The collector: brings the versions of the tools that the team has handed in, and keeps one copy of each beside the
// published ones. It is a program apart from the portal because it has the key of the Git host: the portal can only tell
// it «look now», pass on what an owner decides of the connection (connection.mjs), and read what it left. It publishes
// nothing, knows nothing of the database and runs nothing it brings.
//
//   <tools>/.handed-in/index.json     what there is, and why something cannot be published
//   <tools>/.handed-in/<digest>/      the built page and the manifest of a version: what is opened and what is published
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadCatalogue } from "../../devkit/catalogue/catalogue.mjs";
import { checkSecrets } from "../../devkit/check/check.mjs";
import { claimed } from "../../src/characters.mjs";
import { connections } from "./connection.mjs";
import { gitApi } from "./git-api.mjs";
import { fault } from "./git-app.mjs";
import { rebuild } from "./rebuild.mjs";
import { listen } from "./socket.mjs";
import { trials } from "./trials.mjs";
import { stageBundle } from "./bundle.mjs";
import { refuse } from "./repositories.mjs";

// A fault of this computer, and not of what was handed in: it is told as such, and that version is asked for again.
const OURS = new Set(["ENOSPC", "EACCES", "EPERM", "EMFILE", "ENFILE", "EIO", "EROFS", "ENOMEM", "EDQUOT"]);
const REASONS = { secret_in_bundle: "secret", personal_tool: "personal" };

export async function readIndex(dir) {
  try { return JSON.parse(await readFile(join(dir, "index.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return { looked: null, state: "never", repositories: [] }; throw error; }
}

// A commit describes the request. Treat even the Git account as a claim: an author can write a commit by hand.
function delivery(message) {
  const match = message.match(/^Delivery: (.{1,1500})$/m);
  if (!match) return {};
  let data;
  try { data = JSON.parse(match[1]); } catch { return {}; }
  return { requested: claimed(data?.requested), submitted: claimed(data?.by),
    base: typeof data?.base === "string" && /^[a-f0-9]{40}$/.test(data.base) ? data.base : null,
    restore: typeof data?.restore === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(data.restore) ? data.restore : null };
}

// What a version is made of, to tell later whether one that says that it brings another back really does: what its maker
// wrote, without the number, and apart what the kit writes, which is its folder and the page.
function sourceOf(files) {
  const parts = { own: [], kit: [] }, sha256 = (value) => createHash("sha256").update(value).digest("hex");
  for (const path of [...files.keys()].sort()) {
    const bytes = path === "oiksys-modulo.json" ? JSON.stringify({ ...JSON.parse(files.get(path)), version: undefined }) : files.get(path);
    parts[/^(?:oiksys|dist)\//.test(path) ? "kit" : "own"].push([path, sha256(bytes)]);
  }
  return { own: sha256(JSON.stringify(parts.own)), kit: sha256(JSON.stringify(parts.kit)) };
}

// One version, once: its files are looked at in a folder that is thrown away, and only the page and the manifest stay.
async function bring(dir, source, repository, { version, commit }, store, previous, verify) {
  let details = {};
  const files = await source.files(repository, commit, message => { details = delivery(message); });
  const work = await mkdtemp(join(tmpdir(), "oiksys-collected-"));
  let staged;
  try {
    try { for (const [path, bytes] of files) { await mkdir(dirname(join(work, path)), { recursive: true }); await writeFile(join(work, path), bytes, { flag: "wx" }); } }
    catch (error) { throw OURS.has(error.code) ? error : refuse("strange_files"); } // A file and a folder with one name.
    if (checkSecrets(work).errors.length) throw refuse("secret");
    const pause = await store.pause(); // Free space can change during the download.
    if (pause) throw Object.assign(new Error(pause), { pause });
    try { staged = await stageBundle(dir, work, false); }
    catch (error) { throw OURS.has(error.code) ? error : refuse(REASONS[error.message] ?? "invalid"); }
    const { manifest, digest } = staged;
    if (manifest.version !== version) throw refuse("other_version");
    const catalogue = loadCatalogue().capabilities;
    if (manifest.capacidades.some((asked) => catalogue.find((one) => one.id === asked.id)?.tipo === "accion")) throw refuse("writes");
    const expected = previous?.digest ?? previous?.expected;
    if (expected && digest !== expected) throw refuse("other_version");
    // Count the private stage before the build, including a delivery that will be refused.
    const bytes = await store.charge(staged.dist);
    if (verify) await verify(work, files);
    if (!await lstat(join(dir, digest)).catch(() => null)) await rename(staged.dist, join(dir, digest));
    const owner = JSON.parse(files.get("oiksys-modulo.json")).dueno.nombre;
    return { digest, bytes, owner, source: sourceOf(files), ...details, ...(verify ? { rebuilt: true } : {}) };
  } finally { await staged?.cleanup(); await rm(work, { recursive: true, force: true }); }
}

/**
 * Asks once, and leaves the index as it is now. A reclaimed trial can only come back at its original commit. A fault of one
 * repository stays in it, said in its `notices`: what it had is kept and the ones after it arrive. Only a host that does not
 * answer, a key that it does not accept or a fault of this computer stops the look. `organisation`: whose the repositories
 * are, kept with the index: what was read of another one is not of this one.
 */
export async function look({ dir, source, organisation = null, now = Date.now, storage, verify }) {
  try { return await collect(dir, source, organisation, now, storage, verify); }
  catch (error) {
    // At critically low space even the small index replacement can fail. Keep the last complete one.
    if (!["ENOSPC", "EDQUOT"].includes(error.code)) throw error;
    return { ...await readIndex(dir), state: "disk_low" };
  }
}

async function collect(dir, source, organisation, now, storage, verify) {
  await mkdir(dir, { recursive: true });
  const before = await readIndex(dir), known = new Map(before.repositories.map((one) => [one.id, one])), found = [];
  const store = await trials(dir, before, storage);
  let first, current, index, limited = false;
  try {
    const list = await source.list();
    // Rotate after a full pass or a host budget cut. A busy repository cannot be first every time.
    const start = list.repositories.findIndex(repo => repo.id === before.after) + 1;
    const queue = [...list.repositories.slice(start), ...list.repositories.slice(0, start)];
    first = queue[0]?.id;
    for (const repository of queue) {
      current = repository.id;
      const { id, name, archived } = repository, versions = { ...known.get(id)?.versions }, notices = [], unread = [];
      if (!repository.private) { found.push({ id, name, public: true, versions }); continue; }
      // Throws what is not of this repository. What it has brought until then is kept.
      const ofThis = async (error) => { if (error.host || OURS.has(error.code)) throw error; await source.answers(); };
      try {
        const tags = await source.versions(name).catch(async (error) => { await ofThis(error); notices.push({ code: "unread", versions: [] }); return { versions: [] }; });
        if (archived && tags.versions.length) notices.push({ code: "archived" });
        if (tags.nearly) notices.push({ code: "tag", tag: tags.nearly });
        if (tags.more) notices.push({ code: "more_versions" });
        const latest = Object.keys(versions).sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0];
        let paused;
        for (const { version, commit } of tags.versions) {
          const previous = versions[version];
          if (previous) {
            versions[version] = { ...previous, moved: previous.commit !== commit };
            const missing = previous.refused === "copy_evicted" && version === latest;
            const legacy = verify && previous.digest && previous.rebuilt !== true;
            if (!missing && !legacy) continue;
          }
          if (archived || paused) continue;
          const pin = previous ? { commit: previous.commit, moved: previous.commit !== commit } : { commit };
          try {
            paused = await store.pause();
            if (!paused) versions[version] = { ...pin, at: now(), ...await bring(dir, source, repository, { version, commit: pin.commit }, store, previous, verify) };
          } catch (error) {
            if (error.host && error.reason === "failed") notices.push({ code: "look_limit", version });
            if (error.pause) paused = error.pause;
            else if (error.refused) versions[version] = { ...pin, at: now(), refused: error.refused };
            else { await ofThis(error); unread.push(version); }
          }
          if (paused) {
            limited = true;
            notices.push({ code: paused, version });
          }
        }
        if (unread.length) notices.push({ code: "unread", versions: unread.slice(0, 5) });
      } finally { if (Object.keys(versions).length || notices.length) found.push({ id, name, public: false, archived, versions, notices }); }
    }
    // One that is no longer there is remembered, so that its numbers never carry other files if it comes back. If there are
    // more than fit, it may be there.
    for (const [id, old] of known) if (!found.some((one) => one.id === id)) found.push(list.more ? old : { ...old, gone: true });
    index = { looked: now(), organisation, state: "ok", more: list.more, after: limited ? first : undefined, repositories: found };
  } catch (error) {
    // What was brought before the fault stays, and the rest is as it was: a silence is not «there is nothing».
    const partial = [...new Map([...before.repositories, ...found].map((one) => [one.id, one])).values()];
    index = { looked: [undefined, organisation].includes(before.organisation) ? before.looked : null, organisation, state: ["ENOSPC", "EDQUOT"].includes(error.code) ? "disk_low" : error.reason ?? "failed", more: before.more === true, after: current ?? before.after, repositories: partial };
  }
  await store.save(index);
  return index;
}

// Started by itself, it waits in a private socket for «look now» and for what an owner decides of the connection. It answers
// how it went or a word that says what went wrong, and never with a key, a code or an address.
// `every`: how often it looks by itself, in milliseconds. A company asks its host every five minutes; the example has it in
// this same computer, and does not make anybody wait.
// What an installation without a token has in the place of its organisation (deploy/server/tools.py).
const NOBODY = "oiksys-not-connected";
// `address`: the host, with the organisation when there is a key of the server for it. `app`: the private folder of the connection.
export async function serve({ dir, address, key = "", app = null, socket, api, lab = false, every = api ? 300_000 : 0 }) {
  const { origin, pathname } = new URL(address), organisation = app && pathname.slice(1) === NOBODY ? "" : pathname.slice(1);
  if (!app && !(key && organisation)) throw new Error("missing_settings");
  const connection = await connections({ dir: app, host: origin, standing: key && organisation ? { organisation, key } : null, ...(api ? { fetchImpl: gitApi(api, lab) } : {}) });
  let looking = null;
  async function once() {
    const index = await look({ dir, ...await connection.source(), verify: api ? rebuild : undefined });
    if (index.state === "key_refused") connection.forget();
    return index;
  }
  function after(before) {
    const mine = looking = before.then(once).catch(() => ({ state: "failed" })).finally(() => { if (looking === mine) looking = null; });
    return mine;
  }
  const refresh = () => looking ?? after(Promise.resolve());
  // The look of before may still be reading another organisation. The new one begins when it ends, and who asks meanwhile waits for it.
  const anew = (value) => { void after(looking ?? Promise.resolve()); return value; };
  const operations = { "/look": async () => ({ state: (await refresh()).state }), "/connection": () => connection.state(), "/connect": (body) => connection.connect(body),
    "/finish": () => connection.finish().then(anew), "/disconnect": (body) => connection.disconnect(body).then(anew) };
  const server = createServer(async (req, res) => {
    const operation = req.method === "POST" && Object.hasOwn(operations, req.url) ? operations[req.url] : null;
    if (!operation) return res.writeHead(404).end();
    const answer = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    try {
      let text = "";
      for await (const part of req.setEncoding("utf8")) if ((text += part).length > 1000) throw fault("invalid_request");
      answer(200, await operation(text ? JSON.parse(text) : {}));
    } catch (error) { answer(409, { error: /^[a-z_]{1,40}$/.test(error.code ?? "") ? error.code : "failed" }); }
  });
  await listen(server, socket);
  if (every) {
    const timer = setInterval(refresh, every).unref();
    server.once("close", () => clearInterval(timer));
    void refresh();
  }
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { OIKSYS_COLLECTOR_DIR: dir, OIKSYS_COLLECTOR_ADDRESS: address, OIKSYS_COLLECTOR_KEY_FILE: file, OIKSYS_COLLECTOR_APP_DIR: app, OIKSYS_COLLECTOR_SOCKET: socket } = process.env;
  try {
    if (!dir || !address || !(file || app) || !socket) throw new Error("missing_settings");
    let key = "";
    if (file) {
      const info = await lstat(file);
      if (!info.isFile() || (info.mode & 0o077)) throw new Error("private_key_file_required");
      key = (await readFile(file, "utf8")).trim();
      if (!key && !app) throw new Error("empty_key_file");
    }
    await serve({ dir, address, key, app, socket, api: process.env.OIKSYS_GIT_SOCKET, lab: process.env.LAB === "1",
      ...(process.env.OIKSYS_COLLECTOR_EVERY_SECONDS && !process.env.OIKSYS_GIT_SOCKET ? { every: 1000 * Number(process.env.OIKSYS_COLLECTOR_EVERY_SECONDS) } : {}) });
    console.log("collector ready");
  } catch (error) { console.error(/^[a-z_]+$/.test(error.message) ? error.message : "collector_failed"); process.exit(1); }
}
