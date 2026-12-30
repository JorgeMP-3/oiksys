// The only files reclaimed here are private trials. A published or pending tool has its own copy.
// Reserve the rest of the 512 MiB envelope for a cut between staging and committing the index.
import { lstat, readdir, rename, rm, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { refuse } from "./repositories.mjs";

const MiB = 1024 * 1024;
export const SPACE = { kept: 256 * MiB, arrivals: 128 * MiB, stage: 64 * MiB, index: 32_000_000, reserve: 512 * MiB };
const byVersion = (a, b) => b.localeCompare(a, "en", { numeric: true });

async function usage(path) {
  const stat = await lstat(path);
  // Charge directory entries and tiny or sparse files too, including on a memory filesystem.
  let bytes = Math.max(4096, stat.blocks * 512, stat.size);
  if (stat.isDirectory()) for (const name of await readdir(path)) bytes += await usage(join(path, name));
  return bytes;
}

async function clean(dir, keep) {
  for (const name of await readdir(dir)) {
    if (name === ".index-next" || (/^[0-9a-f]{64}$/.test(name) && !keep.has(name)) || /^\.incoming-[A-Za-z0-9]{6}$/.test(name))
      await rm(join(dir, name), { recursive: true, force: true });
  }
}

// Take one trial per repository before taking a second, newest first. Even a repository with
// hundreds of versions cannot crowd out the latest trial of every other one.
async function retain(dir, repos, limit) {
  const candidates = [], keep = new Set();
  for (const repo of repos) {
    const versions = Object.keys(repo.versions).filter(v => repo.versions[v].digest).sort(byVersion);
    for (const [rank, version] of versions.entries()) {
      const trial = repo.versions[version];
      if (!trial.bytes) {
        try { trial.bytes = await usage(join(dir, trial.digest)); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      candidates.push({ trial, rank, gone: repo.gone });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || b.trial.at - a.trial.at);
  for (const { trial, rank, gone } of candidates) {
    if (!gone && rank < 3 && trial.bytes && (keep.has(trial.digest) || trial.bytes <= limit)) {
      if (!keep.has(trial.digest)) limit -= trial.bytes;
      keep.add(trial.digest);
    } else {
      // Preserve the original commit forever. Only the latest copy needs to be brought back.
      if (rank === 0) Object.assign(trial, { refused: "copy_evicted", expected: trial.digest });
      delete trial.digest;
      delete trial.bytes;
    }
  }
  return keep;
}

export async function trials(dir, before, options) {
  const limits = { ...SPACE, ...options };
  const minimum = limits.reserve + limits.stage + limits.index;
  let incoming = 0;
  async function free() {
    const { bavail, bsize, ffree, files } = await statfs(dir);
    return { bytes: bavail * bsize, inodes: files ? ffree : Infinity };
  }
  async function save(index, capacity = limits.kept) {
    const keep = await retain(dir, index.repositories, capacity);
    const bytes = JSON.stringify(index), next = join(dir, ".index-next");
    if (Buffer.byteLength(bytes) > limits.index) throw new Error("index_full");
    const space = await free();
    if (space.bytes < Buffer.byteLength(bytes) + 65536 || space.inodes < 2) throw Object.assign(new Error("full"), { code: "ENOSPC" });
    await writeFile(next, bytes, { mode: 0o644, flush: true });
    await rename(next, join(dir, "index.json"));
    // A cut may leave an extra copy. It can never leave a reference to a reclaimed one.
    await clean(dir, keep);
  }
  const copies = before.repositories.flatMap(repo => Object.values(repo.versions)).filter(v => v.digest);
  await clean(dir, new Set(copies.map(v => v.digest)));
  // Bring a cache from an earlier release under the limit before accepting a single new copy.
  if (copies.some(v => !v.bytes)) await save(before);
  // A small server can reach its reserve before the common limit. Make room for the next turn
  // from older trials alone. Never borrow space from PostgreSQL or the published tools.
  const space = await free();
  if (copies.length && (space.bytes < minimum || space.inodes < 8192)) {
    const used = new Map(copies.filter(v => v.digest).map(v => [v.digest, v.bytes]));
    const total = [...used.values()].reduce((sum, size) => sum + size, 0);
    const capacity = space.inodes < 8192 ? 0 : Math.max(0, total + space.bytes - minimum - limits.stage);
    await save(before, Math.min(capacity, limits.kept));
  }

  return {
    save,
    async pause() {
      if (incoming + limits.stage > limits.arrivals) return "copy_turn";
      const space = await free();
      if (space.bytes < minimum || space.inodes < 8192) return "disk_low";
      return null;
    },
    async charge(path) {
      const bytes = await usage(path);
      if (bytes > limits.stage) throw refuse("too_big");
      incoming += bytes;
      return bytes;
    },
  };
}
