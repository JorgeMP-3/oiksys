// On a disposable host only. Run this file once, or accounts.mjs --tools on a fresh --lab installation.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { chmodSync, chownSync, existsSync, mkdtempSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { gitHost, ORGANISATION } from "../../../test-support/git-host.mjs";
import { createApp, installApp } from "../../../test-support/press-git-pages.mjs";
import { apiOf } from "../../../test-support/work-browser.mjs";

const state = "/var/lib/oiksys", cli = "deploy/server/oiksys", socket = state + "/tools/api/git.sock";
const run = (file, ...args) => execFileSync(file, args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();
const docker = (...args) => run("docker", ...args);
const api = "/api/admin/handed-in", connection = api + "/connection", menu = "/api/herramientas/v1", tool = "/m/resumen/";
const revision = () => readFileSync(state + "/release/revision", "utf8").trim();

function author(host, scratch, name = "resumen", title = "Tres talleres de ejemplo") {
  host.create(name);
  // Exercise the author's ordinary kit, independently of the server image and its build instructions.
  run("tar", "-xzf", state + "/release/source.tar.gz", "-C", scratch, "devkit");
  run(process.execPath, scratch + "/devkit/bin/devkit.mjs", "crear", name, "--titulo", title);
  const work = scratch + "/devkit/herramientas/" + name, file = work + "/oiksys-modulo.json";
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
    git("push", "-q", host.folder(name), "refs/tags/v" + version);
  };
}

const secrets = key => [key, "PRIVATE KEY", "ghs_"];
function isolated(key) {
  for (const service of ["portal", "publisher", "collector", "rebuilder"]) {
    const name = "oiksys-" + service + "-1";
    const mounts = JSON.parse(docker("inspect", "-f", "{{json .Mounts}}", name));
    const has = (path, writable) => mounts.some(m => m.Destination === path && m.RW === writable);
    assert.equal(has("/run/secrets/reader", false), service === "collector");
    assert.equal(has("/connection", true), service === "collector");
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
    for (const secret of secrets(key)) assert.ok(!(stdout + stderr).includes(secret));
  }
  const app = statSync(state + "/tools/app");
  assert.deepEqual([app.mode & 0o777, app.uid], [0o700, 1000]);
  assert.equal(statSync(state + "/tools/key").mode & 0o777, 0o400);
  const index = readFileSync(state + "/tools/published/.handed-in/index.json", "utf8");
  for (const secret of secrets(key)) assert.ok(!index.includes(secret));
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
  at("Enable tools without a token, for an owner to connect GitHub");
  await park();
  const enabled = spawnSync(cli, ["tools"], { encoding: "utf8" });
  assert.equal(enabled.status, 0);
  assert.match(enabled.stderr, /Un propietario conecta GitHub en Administración/);
  await home(admin);
  const nobody = (await owner(connection)).body;
  assert.deepEqual([nobody.by, nobody.organisation, nobody.state, nobody.can_connect], [null, null, "not_connected", true]);
  assert.equal((await owner(api)).body.state, "not_connected");
  assert.match(run(cli, "tools"), /ya están encendidas/);
  at("Read with a token, confirm isolation and hand in a private repository");
  await park();
  const scratch = mkdtempSync("/var/lib/oiksys-test-"), original = revision();
  let connected = false;
  const key = randomBytes(32).toString("base64url");
  const readers = [key], enable = spawnSync(cli, ["tools", ORGANISATION], { input: key + "\n", encoding: "utf8" });
  assert.ok(!(enable.stdout + enable.stderr).includes(key));
  assert.ok(enable.stdout.includes("datos inventados"));
  assert.equal(enable.status, 0);
  const host = await gitHost({ dir: scratch + "/host", socket, readers, members: [] });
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
    await admin.getByText(/La página entregada no es la que sale de su código/).waitFor({ timeout: 5000 });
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
    // A colleague finds it in Aplicaciones, which the bar of every page opens.
    const everything = origin + "/next/todo/", link = page => page.locator('a[href="' + tool + '"]:visible').first();
    let waiting = null;
    /** The tools off: nobody has what waits, and the published page is as it was ordered. */
    async function off(label, keep) {
      at(label);
      assert.deepEqual(["tools", "tools-kept", "tools-closed"].map(name => existsSync(state + "/" + name)), [false, keep, !keep]);
      assert.equal(docker("ps", "-aq", "--filter", "name=oiksys-(collector|publisher|rebuilder|git-api)-1"), "");
      await home(admin);
      await home(employee);
      const status = run(cli, "status"), session = (await owner("/auth/session")).body;
      assert.deepEqual([session.handed_in, session.capabilities.herramientas], [undefined, keep]);
      const { state: told, left } = (await owner("/api/admin/config")).body.team_tools;
      assert.deepEqual([told, left.map(one => one.organisation)], [keep ? "kept" : "closed", [ORGANISATION]]);
      assert.ok(status.includes("«" + left[0].application + "»"));
      for (const [path, method, body] of [["", "GET"], ["/look", "POST", {}], ["/publish", "POST", { repository: waiting.repository, digest: waiting.digest }], ["/connection", "GET"]])
        assert.equal((await owner(api + path, method, body)).status, 404, path);
      assert.equal((await owner(waiting.open)).status, 404);
      assert.equal((await member(menu)).status, keep ? 200 : 404);
      await employee.goto(everything);
      if (keep) await link(employee).waitFor({ timeout: 15_000 });
      else assert.equal(await link(employee).count(), 0);
      assert.equal((await employee.goto(origin + tool)).status(), keep ? 200 : 404);
      if (keep) await rendered(employee);
      assert.match(status, keep ? /siguen abiertas/ : /están cerradas/);
      assert.match(status, new RegExp("https://github.com/organizations/" + ORGANISATION + "/settings/apps/"));
      for (const secret of secrets(key)) assert.ok(!status.includes(secret));
      await park();
    }
    const order = (...args) => { const done = spawnSync(cli, args, { encoding: "utf8" }); assert.equal(done.status, 0, args.join(" ") + ": " + done.stderr.slice(-300)); return done.stderr; };
    async function verify(label, expected) {
      at(label);
      assert.equal(revision(), expected);
      await home(admin);
      await home(employee);
      const refreshed = await owner(api + "/look", "POST", {});
      assert.equal(refreshed.body.state, "ok");
      const row = refreshed.body.tools.find(one => one.repository === repository), other = refreshed.body.tools.find(one => one.name === "rotulos");
      assert.equal(row.digest, digest);
      assert.equal(row.state, "published");
      if (waiting) assert.deepEqual([other.digest, other.state], [waiting.digest, "new"]);
      assert.equal((await owner(api + "/publish", "POST", { repository, digest })).body.id, id);
      assert.equal((await owner(menu)).body.herramientas.length, 0);
      assert.equal((await member(api)).status, 403);
      assert.equal((await member(menu)).body.herramientas[0].ruta, tool);
      await employee.locator("nav").getByRole("link", { name: "Aplicaciones", exact: true }).click({ timeout: 15_000 });
      await link(employee).click({ timeout: 15_000 });
      await rendered(employee);
      isolated(key);
      // It reads, and as an application it also exchanges its code and asks for its passes. The rest are the pages that a person presses.
      assert.ok(host.asked.length && host.asked.every(path => /^GET \/api\/v3\/|^POST \/api\/v3\/app(?:-manifests\/[^/]+\/conversions|\/installations\/\d+\/access_tokens)$|^(?:GET|POST) \/(?:organizations|apps)\//.test(path)));
      const { body } = await owner(connection);
      assert.deepEqual([body.by, body.organisation, body.state, body.pending], [connected ? "app" : "server", ORGANISATION, "ok", null]);
      await park();
    }
    await verify("Published", original);

    // From here on the token is worth nothing: what is read is read with the application that the owner connects.
    at("Connect GitHub from Administración, and leave the token without effect");
    await home(admin);
    await home(employee);
    assert.equal((await member(connection)).status, 403);
    assert.equal((await member(connection + "/begin", "POST", { organisation: ORGANISATION })).status, 403);
    const begun = await owner(connection + "/begin", "POST", { organisation: ORGANISATION });
    assert.equal(begun.status, 200);
    const { back, code, slug } = await createApp(host, { manifest: JSON.parse(begun.body.manifest), state: new URL(begun.body.action).searchParams.get("state") });
    assert.equal(back.origin, origin);
    // The lab does not go out, so the browser does not follow the return to the pages of GitHub.
    const returned = await admin.context().request.get(back.href, { maxRedirects: 0 });
    assert.deepEqual([returned.status(), returned.headers().location, await returned.text()], [303, `https://github.com/apps/${slug}/installations/new`, ""]);
    assert.equal((await owner(connection)).body.by, "server");
    readers.length = 0;
    await installApp(host, slug);
    await admin.goto(origin + "/auth/github/installed?installation_id=1&setup_action=install");
    await admin.getByText(ORGANISATION + " está conectada.").waitFor({ timeout: 30_000 });
    assert.equal(new URL(admin.url()).search, "?ver=ajustes&abre=github");
    const saved = statSync(state + "/tools/app/connection.json");
    assert.deepEqual([saved.mode & 0o777, saved.uid], [0o600, 1000]);
    for (const service of ["proxy", "portal", "collector"]) {
      const { stdout, stderr } = spawnSync("docker", ["logs", "oiksys-" + service + "-1"], { encoding: "utf8" });
      assert.ok(!(stdout + stderr).includes(code) && !(stdout + stderr).includes(back.searchParams.get("state")), service);
    }
    connected = true;
    await verify("Connected", original);

    at("Hand in another tool, that waits, and turn them off with the pages open");
    author(host, scratch, "rotulos", "Rótulos para carpetas")("0.1.0", false);
    await home(admin);
    waiting = (await owner(api + "/look", "POST", {})).body.tools.find(one => one.name === "rotulos");
    assert.equal(waiting.state, "new");
    await park();
    order("tools-off", "--keep-pages");
    await off("Off, with the pages open", true);
    // Killed as soon as the mark is written, with whatever it was running, as a power cut would leave it.
    at("Close the pages with an order that is cut, and finish it with start");
    const cut = spawn(cli, ["tools-off", "--close-pages"], { stdio: "ignore", detached: true });
    while (!existsSync(state + "/maintenance")) await wait(20);
    for (const pid of run("pgrep", "-f", "tools-off --close-pages").split("\n")) try { process.kill(Number(pid), "SIGKILL"); } catch { /* it ended */ }
    spawnSync("pkill", ["-9", "-f", "docker.compose"]);
    await once(cut, "exit");
    await wait(500);
    assert.ok(existsSync(state + "/maintenance"));
    order("start");
    await off("Off after the cut, with the pages closed", false);
    order("tools");
    await verify("On again", original);

    // Keep the installed version as the rollback target. Give the same sources a different local commit.
    at("Withdraw the tool and update the installation");
    await home(admin);
    const { holds } = (await owner(api)).body.tools.find(one => one.repository === repository);
    assert.equal((await owner(api + "/withdraw", "POST", { repository, version: "0.2.0", ...(holds ? { holds } : {}) })).status, 200);
    await park();
    const next = scratch + "/next";
    run("git", "init", "-q", next);
    run("tar", "-xzf", state + "/release/source.tar.gz", "-C", next);
    run("git", "-C", next, "add", ".");
    run("git", "-C", next, "-c", "user.name=Workshop", "-c", "user.email=build@workshop.test", "commit", "-qm", "Exercise a local upgrade");
    const updated = run("git", "-C", next, "rev-parse", "HEAD");
    run(cli, "tools-off", "--close-pages");
    run(next + "/" + cli, "update");
    await off("Still off after the update", false);
    order("tools");
    await home(admin);
    await home(employee);
    const away = (await owner(api)).body.tools.find(one => one.repository === repository);
    assert.equal(away.state, "withdrawn");
    assert.deepEqual((await member(menu)).body.herramientas, []);
    assert.equal((await owner(api + "/publish", "POST", { repository, digest, who: away.who })).body.id, id);
    await verify("Updated", updated);
    at("Copy and restore on an empty installation");
    const archive = scratch + "/copy.tar.gz";
    order("tools-off", "--keep-pages");
    run(cli, "backup", archive);
    assert.equal(statSync(archive).mode & 0o777, 0o600);
    run(cli, "stop");
    renameSync(state, scratch + "/original");
    run(cli, "restore", archive);
    await off("Still off in the restored copy", true);
    // The stand-in is external to the installation. Reconnect its live socket after moving the original away.
    renameSync(scratch + "/original/tools-kept/api/git.sock", state + "/tools-kept/api/git.sock");
    order("tools");
    await verify("Restored", updated);
    at("Go back to the original release");
    order("tools-off", "--keep-pages");
    run(cli, "rollback");
    await off("Still off after going back", true);
    order("tools");
    await verify("Rolled back", original);
    at("Go back to a token");
    readers.push(key);
    await park();
    const token = spawnSync(cli, ["tools", ORGANISATION], { input: key + "\n", encoding: "utf8" });
    assert.equal(token.status, 0);
    assert.ok(!existsSync(state + "/tools/app/connection.json"));
    connected = false;
    await verify("With the token again", original);
    console.log("The colleague kept the published tool, the permission and the collector's connection through update, restore and rollback, and what waited came back each time the tools were turned on again");
  } finally { await host.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  assert.ok(!existsSync(state), "Use an empty disposable host");
  execFileSync(cli, ["install", "portal.workshop.test", "id.workshop.test", "Taller Azul", "owner@workshop.test",
    "deploy/server/test/workshop.svg", "--owner-name", "Olga Ejemplo", "--lab"], { input: "owner@workshop.test\n", stdio: ["pipe", "inherit", "inherit"] });
  execFileSync(process.execPath, ["deploy/server/test/accounts.mjs", "--tools"], { stdio: "inherit" });
}
