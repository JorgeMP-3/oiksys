// The questions the collector asks the Git host of the company: which repositories there are, which versions each one
// has, and the files of one commit. It is the only file of the portal's side that knows it is GitHub. It only reads, only
// from the address of its API, and follows it nowhere else.
import { createHash } from "node:crypto";
import { secretErrors } from "../../devkit/check/check.mjs";
import { apiOf } from "./git-app.mjs";

export const LIMITS = { repositories: 1000, versions: 300, files: 2000, file: 5_000_000, all: 40_000_000,
  json: 4_000_000, commits: 500, requests: 5000, bytes: 120_000_000, duration: 70_000 };
const SHA = /^[0-9a-f]{40}$/, VERSION = /^v((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))$/;
const NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/, PART = /^(?!\.{1,2}$)[^/\\\0]+$/;
// A tag that somebody meant as a version and is not one: `v0.1`, `0.1.0`, `V0.1.0` or `v0.1.0-beta`.
const NEARLY = /^v?(\d{1,6})(?:\.(\d{1,6}))?(?:\.(\d{1,6}))?(?:[-+.].{0,80})?$/i;
const after = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
// `refused` is of this version, and stays. Any other fault is of the moment, and is asked again. With `host`, it is of
// the whole host and not of one repository.
export const refuse = (reason) => Object.assign(new Error(reason), { refused: reason });
const down = (reason, host = false) => Object.assign(new Error(reason), { reason, host });

/** @param {{ address: string, key: string, app?: boolean, fetchImpl?: typeof fetch }} options `address`: the organisation, as in the kit. `app`: the key is the pass of an application */
export function repositories({ address, key, app = false, fetchImpl = fetch, limits = LIMITS }) {
  const owner = new URL(address).pathname.slice(1), api = apiOf(address);
  if (!NAME.test(owner)) throw new Error("invalid_address");
  // An application is asked for what it has been given, and a token for what the organisation has.
  const every = app ? "/installation/repositories" : `/orgs/${owner}/repos`, listOf = (value) => (app ? value?.repositories : value);
  let deadline, left, requests;
  const checked = new Set();
  function begin() {
    deadline = Date.now() + limits.duration;
    left = limits.bytes;
    requests = limits.requests;
    checked.clear();
  }
  begin();

  // Count what arrives after decompression. Neither Content-Length nor the size on a tree is a limit.
  async function ask(route, size = null) {
    if (--requests < 0 || Date.now() >= deadline) throw down("failed", true);
    const accept = size === null ? "application/vnd.github+json" : "application/vnd.github.raw+json";
    let response;
    try {
      response = await fetchImpl(api + route, { method: "GET", redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(30_000, deadline - Date.now()))),
        headers: { accept, authorization: `Bearer ${key}`, "x-github-api-version": "2022-11-28", "user-agent": "oiksys-collector" } });
    } catch { throw down("unreachable"); }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) throw down("unreachable", true);
      if ([401, 403].includes(response.status)) throw down("key_refused", response.status === 401);
      throw down("unreachable");
    }
    const chunks = [];
    let length = 0;
    try {
      for await (const chunk of response.body) {
        if ((left -= chunk.length) < 0 || Date.now() >= deadline) throw down("failed", true);
        if ((length += chunk.length) > (size ?? limits.json)) throw size === null ? down("unreachable") : refuse("too_big");
        chunks.push(chunk);
      }
    } catch (error) { throw error.host || error.refused ? error : down("unreachable"); }
    const data = Buffer.concat(chunks, length);
    // Keep even a reflected pass out of the index, a path, the temporary checkout and diagnostics.
    if (data.includes(key)) throw down("failed", true);
    if (size !== null) {
      if (length !== size) throw down("unreachable");
      return data;
    }
    try {
      const value = JSON.parse(data.toString("utf8"));
      if (JSON.stringify(value).includes(key)) throw new Error();
      return value;
    } catch { throw down("unreachable"); }
  }

  // `more`: there are more than fit, and these are the first ones in the order of the host.
  async function pages(route, most, pick = (value) => value) {
    const all = [];
    for (let page = 1; all.length <= most; page++) {
      const some = pick(await ask(`${route}?per_page=100&page=${page}`));
      if (!Array.isArray(some) || some.length > 100) throw down("unreachable");
      all.push(...some);
      if (some.length < 100) break;
    }
    return { all: all.slice(0, most), more: all.length > most };
  }

  return {
    async list() {
      begin();
      const { all, more } = await pages(every, LIMITS.repositories, listOf);
      return { more, repositories: all.filter((one) => Number.isSafeInteger(one?.id) && typeof one.name === "string" && NAME.test(one.name))
        // What does not say that it is private is taken for public.
        .map((one) => ({ id: one.id, name: one.name, private: one.private === true, archived: one.archived === true })) };
    },
    /** After a fault of one repository: whether the host still answers. It throws if it does not. */
    async answers() {
      try { await ask(`${every}?per_page=1`); } catch (error) { throw Object.assign(error, { host: true }); }
    },
    /** `nearly`: the last tag that is not a version and looks like a later one, so that whoever put it knows. */
    async versions(name) {
      const { all, more } = await pages(`/repos/${owner}/${name}/tags`, LIMITS.versions), versions = [], close = [];
      for (const tag of all) {
        if (typeof tag?.name !== "string") continue;
        const version = VERSION.exec(tag.name)?.[1];
        if (version && typeof tag.commit?.sha === "string" && SHA.test(tag.commit.sha)) versions.push({ version, commit: tag.commit.sha });
        else if (NEARLY.test(tag?.name ?? "")) close.push({ name: tag.name, at: NEARLY.exec(tag.name).slice(1, 4).map((part) => Number(part ?? 0)) });
      }
      const last = close.sort((a, b) => (after(a.at, b.at) ? -1 : 1))[0];
      return { versions, more, nearly: last && versions.every(({ version }) => after(last.at, version.split(".").map(Number))) ? last.name : null };
    },
    // Follow every parent, including both sides of a merge. Stop at a commit already checked in this look.
    async files({ id, name }, commit, onMessage) {
      const base = `/repos/${owner}/${name}`, pending = [commit], visited = new Set(), clean = new Set();
      let files;
      while (pending.length) {
        const sha = pending.pop();
        if (visited.has(sha) || (sha !== commit && checked.has(id + "/" + sha))) continue;
        visited.add(sha);
        if (visited.size > limits.commits) throw refuse("too_big");
        const info = await ask(base + "/git/commits/" + sha);
        if (info?.sha !== sha || !Array.isArray(info.parents) || typeof info.message !== "string") throw down("unreachable");
        if (secretErrors("commit", Buffer.from(info.message)).length) throw refuse("secret");
        if (sha === commit) onMessage?.(info.message);
        for (const parent of info.parents) {
          if (typeof parent?.sha !== "string" || !SHA.test(parent.sha)) throw down("unreachable");
          pending.push(parent.sha);
        }
        const found = await tree(base, sha, sha === commit, clean);
        if (sha === commit) files = found;
      }
      const still = await ask(base);
      if (still?.id !== id || still.private !== true || still.archived === true) throw down("unreachable");
      for (const sha of visited) checked.add(id + "/" + sha);
      return files;
    },
  };

  async function tree(base, commit, keep, clean) {
    const found = await ask(base + "/git/trees/" + commit + "?recursive=1");
    if (!Array.isArray(found?.tree)) throw down("unreachable");
    if (found.truncated !== false || found.tree.length > limits.files) throw refuse("too_big");
    const wanted = found.tree.filter(entry => entry?.type !== "tree");
    if (wanted.some(entry => entry?.type !== "blob" || !["100644", "100755"].includes(entry.mode)
      || typeof entry.sha !== "string" || !SHA.test(entry.sha) || typeof entry.path !== "string" || Buffer.byteLength(entry.path) > 1000
      || !entry.path.split("/").every(part => PART.test(part) && Buffer.byteLength(part) <= 200 && !["node_modules", ".git"].includes(part.toLowerCase())))
      || new Set(wanted.map(entry => entry.path)).size !== wanted.length) throw refuse("strange_files");
    if (wanted.some(entry => !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > limits.file)
      || wanted.reduce((sum, entry) => sum + entry.size, 0) > limits.all) throw refuse("too_big");

    // Count implicit directories too. A malformed tree can omit the parents of a deep path.
    const paths = new Set();
    for (const { path } of wanted) {
      let parent = "";
      for (const part of path.split("/")) {
        parent += "/" + part;
        paths.add(parent);
        if (paths.size > limits.files) throw refuse("too_big");
      }
    }
    const files = new Map();
    // Drain in-flight requests before moving to the next repository or returning a partial index.
    let failure;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (wanted.length && !failure) {
        const { path, sha, size } = wanted.pop(), known = sha + "/" + path;
        if (!keep && clean.has(known)) continue;
        try {
          const bytes = await ask(base + "/git/blobs/" + sha, size);
          if (createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") !== sha) throw down("unreachable");
          if (secretErrors(path, bytes).length) throw refuse("secret");
          clean.add(known);
          if (keep) files.set(path, bytes);
        } catch (error) { if (!failure || error.host) failure = error; }
      }
    }));
    if (failure) throw failure;
    return files;
  }
}
