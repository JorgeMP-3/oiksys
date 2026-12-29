// On a disposable host, as root. Share a small disk with the installer's real PostgreSQL.
// The database must keep accepting writes while many private repositories offer large trials.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { look } from "../../herramientas/collector.mjs";

const image = readFileSync(new URL("../compose.yaml", import.meta.url), "utf8").match(/image: (postgres:\S+@sha256:[a-f0-9]{64})/)[1];
const disk = mkdtempSync(join(tmpdir(), "tools-disk-"));
const run = (file, ...args) => execFileSync(file, args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();
const docker = (...args) => run("docker", ...args);
let mounted = false, database;
try {
  run("mount", "-t", "tmpfs", "-o", "size=330m", "tmpfs", disk);
  mounted = true;
  mkdirSync(join(disk, "pg"));
  database = docker("run", "-d", "--network", "none", "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
    "-v", join(disk, "pg") + ":/var/lib/postgresql", image);
  const sql = query => docker("exec", database, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-Atc", query);
  for (let attempt = 0; ; attempt++) {
    try { if (sql("select 1") === "1") break; }
    catch (error) { if (attempt === 59) throw error; }
    await wait(500);
  }
  await wait(1500); // PostgreSQL restarts once after initializing the volume.
  sql("create table notes (body text)");
  let fetched = 0;
  const source = {
    list: async () => ({ repositories: Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: "tool" + i, private: true })) }),
    versions: async () => ({ versions: [{ version: "0.1.0", commit: "a".repeat(40) }] }),
    files: async () => {
      fetched++;
      return new Map(Array.from({ length: 8 }, (_, i) => ["dist/assets/image" + i + ".png", Buffer.alloc(4_000_000)]));
    },
  };
  for (let turn = 0; turn < 6; turn++) {
    const index = await look({ dir: join(disk, "copies"), source });
    assert.equal(fetched, 0, "no download on a low disk");
    assert.equal(index.repositories.length, 8);
    assert.ok(index.repositories.every(repo => repo.notices[0]?.code === "disk_low"));
    sql("insert into notes select repeat(md5(random()::text),60) from generate_series(1,6000)");
  }
  sql("checkpoint");
  assert.equal(sql("select count(*) from notes"), "36000");
  console.log("Six looks on 330 MiB downloaded no bodies. PostgreSQL committed and checkpointed 36,000 rows.");
} finally {
  if (database) docker("rm", "-f", database);
  if (mounted) run("umount", disk);
  rmdirSync(disk);
}
