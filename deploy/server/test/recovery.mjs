// Destructive drill for a disposable --lab installation only. Run from accounts.mjs.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import { appendFileSync, existsSync, readFileSync, readdirSync, mkdtempSync, renameSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const state = "/var/lib/oiksys";
const revision = () => readFileSync(state + "/release/revision", "utf8").trim();

// Hang up the whole terminal group after the site goes down. The detached job must finish.
async function hangUp(file, ...args) {
  const command = spawn(file, args, { stdio: "inherit", detached: true });
  const finished = once(command, "exit");
  const marker = state + (args[0] === "backup" ? "/maintenance" : "/recovery");
  while (command.exitCode === null && command.signalCode === null) {
    if (existsSync(marker) && !execFileSync("docker", ["ps", "-q", "--filter", "name=oiksys-proxy-1"]).length) break;
    await wait(100);
  }
  assert.ok(existsSync(marker), "The drill missed the outage");
  process.kill(-command.pid, "SIGHUP");
  assert.deepEqual(await finished, [0, null]);
  assert.ok(!existsSync(state + "/recovery") && !existsSync(state + "/maintenance"));
  console.log("Verified hang-up during", args[0]);
}

function deliver(cursor = "") {
  return execFileSync("docker", ["exec", "-i", "-e", "OIKSYS_BFF_EVENTOS_SALIDA=1",
    "oiksys-portal-1", "node", "--input-type=module", "-", cursor], {
    input: readFileSync(new URL("./events.mjs", import.meta.url)), encoding: "utf8",
  });
}

export async function rehearse(check) {
  assert.equal(JSON.parse(readFileSync(state + "/settings.json")).LAB, "1");
  const scratch = mkdtempSync("/var/lib/oiksys-test-"), original = revision();
  const run = (file, ...args) => execFileSync(file, args, { stdio: "inherit", cwd: scratch });
  const cli = resolve("deploy/server/oiksys");
  const verify = async (label, expected = original) => {
    assert.equal(revision(), expected);
    await check(label);
    console.log("Verified", label);
  };
  run(cli, "stop");
  run(cli, "start");
  await verify("restarted");

  const archive = scratch + "/backup.tar.gz";
  const cursor = deliver();
  await hangUp(cli, "backup", archive);
  assert.equal(statSync(archive).mode & 0o077, 0);
  run(cli, "stop");
  // Move the entire installation out of the way, without reusing any data or certificates.
  renameSync(state, scratch + "/original");
  run(cli, "restore", archive);
  deliver(cursor);
  console.log("The restored reader received the first new event exactly once");
  await verify("restored");

  // A local, disposable Git repository supplies the next release and a bad one.
  // Never commit the backup or the installation.
  const source = scratch + "/next";
  run("git", "init", "-q", source);
  run("tar", "-xzf", state + "/release/source.tar.gz", "-C", source);
  const commit = () => {
    run("git", "-C", source, "add", ".");
    run("git", "-C", source, "-c", "user.email=build@workshop.test", "-c", "user.name=Workshop",
      "commit", "-qm", "Exercise a local upgrade");
    return execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  };
  const next = commit();
  await hangUp(source + "/deploy/server/oiksys", "update");
  await verify("updated", next);
  run(cli, "rollback");
  await verify("rolled-back");

  // Change only a throwaway copy of a migration. The rejection must reach the operator.
  const migrations = source + "/src/migraciones/";
  const first = readdirSync(migrations).find(file => /^1_.*\.sql$/.test(file));
  assert.ok(first);
  appendFileSync(migrations + first, "\nSELECT 1;\n");
  commit();
  const rejected = spawnSync(source + "/deploy/server/oiksys", ["update"], { cwd: scratch, encoding: "utf8" });
  assert.equal(rejected.status, 1);
  assert.ok(rejected.stderr.includes(first) && rejected.stderr.includes("Restaura el archivo original"));
  await verify("failed-update");
  const tags = execFileSync("docker", ["image", "ls", "--format", "{{.Tag}}", "oiksys-local"], { encoding: "utf8" });
  assert.deepEqual(tags.split("\n").filter(t => /^[0-9a-f]{40}$/.test(t)).sort(), [original, next].sort());
  console.log("Private lab backup and original retained under", scratch);
}
