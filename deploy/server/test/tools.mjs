// On a disposable host only. Run this file once, or accounts.mjs --tools on a fresh --lab installation.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, chownSync, existsSync, mkdtempSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { gitHost, ORGANISATION } from "../../../test-support/git-host.mjs";
import { apiOf } from "../../../test-support/work-browser.mjs";

const state = "/var/lib/oiksys", cli = "deploy/server/oiksys", socket = state + "/tools/api/git.sock";
const run = (file, ...args) => execFileSync(file, args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();
const docker = (...args) => run("docker", ...args);
const api = "/api/admin/handed-in", menu = "/api/herramientas/v1", tool = "/m/resumen/";
const revision = () => readFileSync(state + "/release/revision", "utf8").trim();

function author(host, scratch) {
  host.create("resumen");
  // Exercise the author's ordinary kit, independently of the server image and its build instructions.
  run("tar", "-xzf", state + "/release/source.tar.gz", "-C", scratch, "devkit");
  run(process.execPath, scratch + "/devkit/bin/devkit.mjs", "crear", "resumen", "--titulo", "Tres talleres de ejemplo");
  const work = scratch + "/devkit/herramientas/resumen", file = work + "/oiksys-modulo.json";
  const manifest = { ...JSON.parse(readFileSync(file, "utf8")), descripcion: "Un resumen con datos inventados.",
    dueno: { nombre: "Nora Ejemplo", correo: "nora@workshop.test" }, publicacion: { nivel: "grupo", roles: ["member"] } };
  const git = (...args) => run("git", "-C", work, ...args);
  git("init", "-q");
  run("pnpm", "--dir", work, "install", "--frozen-lockfile", "--ignore-scripts");
  return (version, change) => {
    writeFileSync(file, JSON.stringify({ ...manifest, version }));
    run("pnpm", "--dir", work, "run", "build");
    if (change) writeFileSync(work + "/dist/index.html", "<!-- edited by hand -->", { flag: "a" });
    git("add", ".");
    git("add", "--force", "dist/index.html", "dist/assets");
    git("-c", "user.name=Workshop", "-c", "user.email=build@workshop.test", "commit", "-qm", "Hand in the summary");
    git("tag", "v" + version);
    git("push", "-q", host.folder("resumen"), "refs/tags/v" + version);
  };
}

function isolated(key) {
  for (const service of ["portal", "publisher", "collector", "rebuilder"]) {
    const name = "oiksys-" + service + "-1";
    const mounts = JSON.parse(docker("inspect", "-f", "{{json .Mounts}}", name));
    const has = (path, writable) => mounts.some(m => m.Destination === path && m.RW === writable);
    assert.equal(has("/run/secrets/reader", false), service === "collector");
    if (service !== "portal") assert.equal(docker("inspect", "-f", "{{.HostConfig.NetworkMode}}", name), "none");
    if (service === "portal") assert.ok(has("/tools", false) && has("/run/collector", false) && has("/run/publisher", false));
    if (service === "publisher") assert.ok(has("/tools", true) && has("/tools/.handed-in", false));
    if (service === "collector") assert.ok(has("/incoming", true) && has("/run/rebuild", false) && !has("/tools", true));
    if (service === "rebuilder") {
      assert.deepEqual(mounts.map(m => m.Destination), ["/run/rebuild"]);
      const limits = docker("inspect", "-f", "{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.NanoCpus}} {{.HostConfig.PidsLimit}}", name);
      assert.equal(limits, "true 1073741824 1073741824 1000000000 64");
      assert.equal(docker("exec", name, "ls", "-A", "/work"), "");
    }
    const { stdout, stderr } = spawnSync("docker", ["logs", name], { encoding: "utf8" });
    assert.ok(!(stdout + stderr).includes(key));
  }
  assert.equal(statSync(state + "/tools/key").mode & 0o777, 0o400);
  assert.ok(!readFileSync(state + "/tools/published/.handed-in/index.json", "utf8").includes(key));
  assert.equal(docker("ps", "-aq", "--filter", "name=^/oiksys-git-api-1$"), "");
}

export async function toolsWalk({ admin, employee, origin, step }) {
  const at = label => { step(label); console.log(new Date().toISOString().slice(11, 19), label); };
  const park = () => Promise.all([admin, employee].map(page => page.goto("about:blank")));
  async function home(page) {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await page.goto(origin + "/next/");
        assert.equal(response.status(), 200);
        return;
      } catch (error) {
        if (attempt === 4 || !/NETWORK_CHANGED|CONNECTION_RESET/.test(error.message)) throw error;
        await wait(500);
      }
    }
  }
  const owner = apiOf(admin), member = apiOf(employee), gallery = origin + "/next/herramientas/";
  assert.equal(JSON.parse(readFileSync(state + "/settings.json")).LAB, "1");
  assert.ok(!existsSync(state + "/tools"));
  assert.equal((await owner(api)).status, 404);
  assert.equal((await owner("/auth/session")).body.capabilities.herramientas, false);
  at("Enable tools, confirm isolation and hand in a private repository");
  await park();
  const scratch = mkdtempSync("/var/lib/oiksys-test-"), original = revision();
  const key = randomBytes(32).toString("base64url");
  const enable = spawnSync(cli, ["tools", ORGANISATION], { input: key + "\n", encoding: "utf8" });
  assert.ok(!(enable.stdout + enable.stderr).includes(key));
  assert.ok(enable.stdout.includes("datos inventados"));
  assert.equal(enable.status, 0);
  const host = await gitHost({ dir: scratch + "/host", socket, readers: [key], members: [] });
  try {
    chownSync(socket, 1000, 1000);
    chmodSync(socket, 0o600);
    const hand = author(host, scratch);
    hand("0.1.0", true);
    await home(admin);
    await home(employee);
    assert.equal((await member(api)).status, 403);
    assert.equal((await member(api + "/look", "POST", {})).status, 403);
    assert.deepEqual((await member(menu)).body.herramientas, []);
    await admin.goto(gallery);
    async function look() {
      const response = admin.waitForResponse(r => r.url() === origin + api + "/look", { timeout: 80_000 });
      await admin.getByRole("button", { name: "Mirar ahora" }).click();
      return (await response).json();
    }
    at("Refuse the page edited by hand and explain why on the card");
    const viewport = admin.viewportSize();
    await admin.setViewportSize({ width: 390, height: 844 });
    const rejected = await look();
    assert.equal(rejected.tools[0]?.reason, "build_mismatch");
    assert.equal(rejected.tools[0].state, "refused");
    assert.ok(!rejected.tools[0].open && !rejected.tools[0].digest);
    await admin.getByText(/La página entregada no coincide/).waitFor({ timeout: 5000 });
    assert.equal(await admin.getByRole("button", { name: /Publicar para/ }).count(), 0);
    await admin.setViewportSize(viewport);
    at("Open the unmodified kit build as the owner");
    hand("0.2.0", false);
    const found = await look();
    assert.equal(found.state, "ok");
    assert.equal(found.tools[0]?.state, "new");
    assert.ok(!JSON.stringify(found).includes(key));
    const [{ open, digest, repository }] = found.tools;
    assert.equal((await member(api + "/publish", "POST", { repository, digest })).status, 403);
    assert.equal((await member(open)).status, 404);
    await admin.locator('a[href="' + open + '"]').first().click();
    const rendered = page => page.frameLocator("iframe").first().getByText("Tres talleres de ejemplo").waitFor({ timeout: 15_000 });
    await rendered(admin);
    at("Publish for Equipo and open it from a colleague's menu");
    await admin.goto(gallery);
    const publishing = admin.waitForResponse(r => r.url() === origin + api + "/publish");
    await admin.getByRole("button", { name: /Publicar para Equipo/ }).click();
    const published = await publishing;
    assert.equal(published.status(), 200);
    const { id } = await published.json();
    async function verify(label, expected) {
      at(label);
      assert.equal(revision(), expected);
      await home(admin);
      await home(employee);
      const refreshed = await owner(api + "/look", "POST", {});
      assert.equal(refreshed.body.state, "ok");
      assert.equal(refreshed.body.tools[0].digest, digest);
      assert.equal(refreshed.body.tools[0].state, "published");
      assert.equal((await owner(api + "/publish", "POST", { repository, digest })).body.id, id);
      assert.equal((await owner(menu)).body.herramientas.length, 0);
      assert.equal((await member(api)).status, 403);
      assert.equal((await member(menu)).body.herramientas[0].ruta, tool);
      await employee.locator('a[href="' + tool + '"]:visible').first().click({ timeout: 15_000 });
      await rendered(employee);
      isolated(key);
      assert.ok(host.asked.length && host.asked.every(path => path.startsWith("GET /api/v3/")));
      await park();
    }
    await verify("Published", original);

    // Keep the installed version as the rollback target. Give the same sources a different local commit.
    at("Update the installation");
    const next = scratch + "/next";
    run("git", "init", "-q", next);
    run("tar", "-xzf", state + "/release/source.tar.gz", "-C", next);
    run("git", "-C", next, "add", ".");
    run("git", "-C", next, "-c", "user.name=Workshop", "-c", "user.email=build@workshop.test", "commit", "-qm", "Exercise a local upgrade");
    const updated = run("git", "-C", next, "rev-parse", "HEAD");
    run(next + "/" + cli, "update");
    await verify("Updated", updated);
    at("Copy and restore on an empty installation");
    const archive = scratch + "/copy.tar.gz";
    run(cli, "backup", archive);
    assert.equal(statSync(archive).mode & 0o777, 0o600);
    run(cli, "stop");
    renameSync(state, scratch + "/original");
    run(cli, "restore", archive);
    // The stand-in is external to the installation. Reconnect its live socket after moving the original away.
    renameSync(scratch + "/original/tools/api/git.sock", socket);
    await verify("Restored", updated);
    at("Go back to the original release");
    run(cli, "rollback");
    await verify("Rolled back", original);
    console.log("The colleague kept the published tool, the permission and the collector's connection through update, restore and rollback");
  } finally { await host.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  assert.ok(!existsSync(state), "Use an empty disposable host");
  execFileSync(cli, ["install", "portal.workshop.test", "id.workshop.test", "Taller Azul", "owner@workshop.test",
    "deploy/server/test/workshop.svg", "--owner-name", "Olga Ejemplo", "--lab"], { input: "owner@workshop.test\n", stdio: ["pipe", "inherit", "inherit"] });
  execFileSync(process.execPath, ["deploy/server/test/accounts.mjs", "--tools"], { stdio: "inherit" });
}
