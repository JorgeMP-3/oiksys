// With what the collector reads the organisation of the company: an application of GitHub that an owner connects from
// Administración, or the key that whoever administers the server puts there. Only the collector sees this folder.
//
//   connection.json   the application in use, or which one somebody disconnected: then not even the key of the server counts
//   pending.json      one that has been created and is not installed yet: the one in use goes on until this one works
//
// Each step is one rename, so a cut leaves the one before or the one after. `oiksys tools <organisation>` takes both
// files away: the last thing somebody decided is what counts.
import { lstat, open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { ORGANISATION, SLUG, fault, gitApp, sameName } from "./git-app.mjs";
import { repositories } from "./repositories.mjs";

const USED = "connection.json", PENDING = "pending.json", NEXT = ".next";
// A pass is asked for again before it ends in the middle of a look.
const SPARE = 5 * 60_000;

/**
 * @param {object} o
 * @param {string | null} o.dir  the private folder; without one there is only the key of the server
 * @param {string} o.host  `https://github.com`
 * @param {{ organisation: string, key: string } | null} o.standing  what whoever administers the server put there
 */
export async function connections({ dir, host, standing = null, fetchImpl = fetch, now = Date.now }) {
  const git = gitApp({ host, fetchImpl, now });
  // The pass in use, in memory only, and whether it sees every repository.
  let held = null, turn = Promise.resolve();
  if (dir) {
    const info = await lstat(dir);
    if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error("private_folder_required");
    await rm(join(dir, NEXT), { force: true });
  }

  // What cannot be read is not a connection, and nothing else takes its place.
  async function read(name) {
    if (!dir) return null;
    try {
      const value = JSON.parse(await readFile(join(dir, name), "utf8"));
      return value.state === "on" && ORGANISATION.test(value.organisation) && typeof value.pem === "string" ? value : { state: "off", organisation: value.organisation, slug: value.slug };
    } catch (error) { if (error.code === "ENOENT") return null; if (error instanceof SyntaxError) return { state: "off" }; throw error; }
  }
  const sync = async (path) => { const file = await open(path); try { await file.sync(); } finally { await file.close(); } };
  async function write(name, value) {
    const next = join(dir, NEXT), file = await open(next, "wx", 0o600);
    try { await file.writeFile(JSON.stringify(value)); await file.sync(); } finally { await file.close(); }
    await rename(next, join(dir, name));
    await sync(dir);
  }
  const used = async () => { const own = await read(USED); return own ? (own.state === "on" ? { by: "app", ...own } : null) : standing && { by: "server", ...standing }; };
  // The one that was disconnected goes on existing in GitHub, without its key, until somebody deletes it there.
  const left = async () => { const own = await read(USED); return own?.state === "off" && ORGANISATION.test(own.organisation) && SLUG.test(own.slug) ? { organisation: own.organisation, app: own.slug } : null; };
  const waiting = async () => { const one = await read(PENDING); return one?.state === "on" ? one : null; };
  // One change at a time.
  const alone = (run) => { const next = turn.then(run); turn = next.catch(() => {}); return next; };

  async function passOf(app) {
    if (held?.id === app.id && held.ends - SPARE > now()) return held;
    held = null;
    const place = await git.installation(app);
    return held = { id: app.id, all: place.all, ...await git.token(app, place) };
  }
  const reader = (organisation, key, app) => repositories({ address: `${host}/${organisation}`, key, fetchImpl, app });

  const self = {
    /** What can be told of it. No key, no code and no pass. */
    async state() {
      const own = await used(), next = await waiting();
      return { by: own?.by ?? null, organisation: own?.organisation ?? null, app: own?.slug ?? null, all: own?.by === "app" && held?.id === own.id ? held.all : null,
        pending: next ? { organisation: next.organisation, app: next.slug } : null, left: await left() };
    },
    /** With what to look now: `{ organisation, source }`. Without a way in, the source only says why, in the words of a look. */
    async source() {
      const own = await used(), silent = (reason) => ({ organisation: own?.organisation ?? null, source: { list: async () => { throw Object.assign(new Error(reason), { reason }); } } });
      if (!own) return silent("not_connected");
      if (own.by === "server") return { organisation: own.organisation, source: reader(own.organisation, own.key) };
      try { return { organisation: own.organisation, source: reader(own.organisation, (await passOf(own)).key, true) }; }
      catch (error) {
        // Either the host does not answer, or it does not accept what was connected.
        return silent(error.code === "unreachable" ? "unreachable" : "key_refused");
      }
    },
    /** A pass that the host has refused is not used again. */
    forget() { held = null; },
    connect: ({ organisation, code } = {}) => alone(async () => {
      if (!dir) throw fault("unsupported");
      await write(PENDING, { state: "on", ...await git.exchange(String(organisation), String(code)), at: now() });
      return self.state();
    }),
    /** Whether it is installed is asked of the host. Only one that already reads takes the place of the one before. */
    finish: () => alone(async () => {
      const next = await waiting();
      if (!next) throw fault("nothing_pending");
      const place = await git.installation(next), pass = await git.token(next, place);
      try { await reader(next.organisation, pass.key, true).answers(); } catch (error) { throw fault(error.reason === "key_refused" ? "refused" : "unreachable"); }
      await rename(join(dir, PENDING), join(dir, USED));
      await sync(dir);
      held = { id: next.id, all: place.all, ...pass };
      return self.state();
    }),
    /** It says which one, so that one connected meanwhile stays. */
    disconnect: ({ organisation } = {}) => alone(async () => {
      const own = await used();
      if (own?.by !== "app") throw fault("not_connected");
      if (!sameName(own.organisation, organisation)) throw fault("another_organisation");
      await write(USED, { state: "off", organisation: own.organisation, slug: own.slug, at: now() });
      await rm(join(dir, PENDING), { force: true });
      held = null;
      return self.state();
    }),
  };
  return self;
}
