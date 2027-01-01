// On a disposable Linux host with local Docker, as root. Start a private copy of the real service.
// Simulate an interrupted compiler with its own UID. No company, credentials or other services.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { compile } from "../../../src/private-pages.mjs";
import { rebuild } from "../../herramientas/rebuild.mjs";

const dir = mkdtempSync(join(tmpdir(), "build-recovery-")), id = "build-" + randomBytes(6).toString("hex");
const run = (file, args, input) => execFileSync(file, args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] }).trim();
const docker = (...args) => run("docker", args);
const base = join(dir, "base.yaml"), name = id + "-rebuilder-1", image = "oiksys-rebuilder:" + id;
writeFileSync(base, "services:\n  portal:\n    image: unused\n");
const compose = (...args) => docker("compose", "-p", id, "-f", base, "-f", "deploy/server/tools.yaml", ...args);
Object.assign(process.env, { REVISION: id, STATE: dir, LAB: "1", TOOLS_ADDRESS: "http://localhost/workshop" });

try {
  const archive = execFileSync("git", ["archive", "HEAD"], { maxBuffer: 128 * 1024 * 1024 });
  run("docker", ["build", "-q", "--target", "rebuilder", "-f", "deploy/server/Dockerfile", "-t", image, "-"], archive);
  compose("up", "-d", "rebuilder");
  const socketPath = join(docker("volume", "inspect", "-f", "{{.Mountpoint}}", id + "_build-socket"), "build.sock");
  const asCompiler = (...args) => docker("exec", "--user", "65534:65534", name, ...args);
  const html = Buffer.from("<!DOCTYPE html><html><body>Hola</body></html>");
  const files = new Map([["oiksys-modulo.json", Buffer.from('{"ruta":"/m/taller/"}')], ["index.html", html], ["dist/index.html", html]]);
  for (const [file, bytes] of files) if (!file.startsWith("dist/")) writeFileSync(join(dir, file), bytes);
  const good = () => rebuild(dir, files, socketPath);
  const restarts = () => Number(docker("inspect", "-f", "{{.RestartCount}}", name));
  async function restarted(before) {
    for (let i = 0; i < 80; i++) {
      if (restarts() > before) return;
      await wait(100);
    }
    assert.fail("rebuilder did not restart");
  }
  const draft = (code, extra) => compile({ "App.tsx": code, "es.ts": 'export default { title: "Mis clientes" };', ...extra }, socketPath);
  const app = `import es from "./es";
    import { Lead } from "@oiksys/ui";
    import { useCapability } from "@oiksys/client";
    export function App() {
      const c = useCapability("bff.my-clients", {});
      return <Lead className="grid gap-6 p-6 lg:col-span-2">{es.title}
        {c.status === "ready" && c.data.clients.map(x =>
          <button type="button" key={x.id} className="flex min-h-16 w-full items-center gap-4 border-2 bg-surface px-4 py-3 text-left text-h1 font-bold disabled:opacity-50">
            <span className="break-words">{x.name}</span>
          </button>)}
        <p className="bg-white"/><p className="bg-surface-2"/><p className="bg-surface-3"/>
      </Lead>;
    }`;
  for (const [source, extra, message] of [
    [app, { "../x": "text" }, /App.tsx/],
    [app, { "logic.ts": "x".repeat(32769) }, /32768/],
    ['import x from "not-installed";' + app, {}, /Import only/],
    [app.replace("grid gap-6", "bg-[image-set('logo.png?inline'_1x)]"), {}, /external assets/],
    [app.replace("grid gap-6", "bg-[URL('logo.png')]"), {}, /external assets/],
    // A data URL in a CSS literal exercises the supervisor separately from the source check.
    [app.replace("grid gap-6", "before:content-['data:image/png;base64,QQ==']"), {}, /CSS assets/],
    ["while (true) {}" + app, {}, /loops/],
    ["const x: number = false;" + app, {}, /not assignable/],
  ]) {
    const answer = await draft(source, extra);
    assert.equal(answer.state, "invalid", answer.diagnostic);
    assert.match(answer.diagnostic, message);
  }
  const answer = await draft(app);
  assert.equal(answer.state, "ready", answer.diagnostic);
  assert.ok(answer.script.includes("Mis clientes") && answer.style.includes(".p-6"));
  if (process.argv.includes("--browser")) await (await import("./draft-browser.mjs")).inspectSheet(answer.style);
  // An agent copies the examples of its guide, so each of them has to pass as it is written there.
  const examples = [...readFileSync("mcp/plane_mcp/tools/pages.py", "utf8").matchAll(/^\/\/ es\.ts\n([\s\S]+?^\};)\n\/\/ App\.tsx\n([\s\S]+?^\})$/gm)];
  assert.equal(examples.length, 2);
  for (const [, words, code] of examples) {
    const page = await draft(code, { "es.ts": words });
    assert.equal(page.state, "ready", page.diagnostic);
    assert.ok(page.style.includes(".pg-title"));
  }
  assert.equal(asCompiler("ls", "-A", "/work"), "");
  console.log("The fixed private template compiled after refusing paths, sizes, packages, loops and invalid types.");
  await good();
  // A failed job can leave an empty workspace which cannot be written to by the next compiler.
  asCompiler("chmod", "0555", "/work");
  await assert.rejects(good(), { refused: "build_failed" });
  await good();
  assert.equal(asCompiler("ls", "-A", "/work"), "");
  console.log("The next tool built successfully after a failed job left a read-only workspace.");

  let before = restarts();
  const cut = request({ socketPath, path: "/build", method: "POST", agent: false });
  cut.on("error", () => {});
  cut.write("[");
  for (let i = 0; i < 40 && !asCompiler("ls", "-A", "/work"); i++) await wait(100);
  assert.equal(asCompiler("ls", "-A", "/work"), "tool");
  const closed = once(cut, "close").catch(() => {});
  cut.destroy();
  await closed;
  await restarted(before);
  await good();
  console.log("A cut in the input released the builder for the next tool.");

  before = restarts();
  docker("exec", "-d", "--user", "65534:65534", name, "sleep", "20");
  await assert.rejects(good(), { code: "ECONNRESET" });
  await restarted(before);
  await good();
  console.log("A leftover process was discarded and the next tool built successfully.");
} finally {
  compose("down", "-v");
  docker("image", "rm", image);
  rmSync(dir, { recursive: true, force: true });
}
