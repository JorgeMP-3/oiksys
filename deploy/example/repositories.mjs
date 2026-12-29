// How the tools of the example company arrive: `devkit proponer` leaves them in a stand-in for GitHub, and the collector
// brings them. Both are programs apart from the portal, as in a real company, so the key of the collector is only in its
// own process and in a private file. What this one adds is the way to publish, because the database of the example is in
// the memory of its portal.
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { publish } from "../herramientas/publish.mjs";
import { FOLDER } from "../../src/handed-in.mjs";

const program = (path) => fileURLToPath(new URL(path, import.meta.url));

// Starts a program with nothing of this one's surroundings, and waits for its first line.
function start(file, args, env, closers) {
  const child = spawn(process.execPath, [file, ...args], { env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  closers.unshift(() => new Promise((done) => { if (child.exitCode !== null || child.signalCode) return done(); child.once("exit", done); child.kill(); }));
  return new Promise((done, fail) => {
    let wrong = "";
    child.stderr.setEncoding("utf8").on("data", (text) => { wrong += text; });
    child.stdout.setEncoding("utf8").once("data", (text) => done(text.trim()));
    child.once("exit", () => fail(new Error(wrong.trim() || "stopped")));
  });
}
const ask = (socketPath) => new Promise((done, fail) => {
  const req = request({ socketPath, path: "/look", method: "POST", timeout: 80_000 }, async (res) => {
    try { let text = ""; for await (const part of res.setEncoding("utf8")) text += part; done(JSON.parse(text)); } catch (error) { fail(error); }
  });
  req.on("timeout", () => req.destroy(new Error("timeout"))).on("error", fail).end();
});

/** Publishes a kept copy. The publisher takes a tool as its folder: the manifest, and the page in `dist/`. */
export const publishCopy = (portal) => async (operation, hooks) => {
  const { server, toolsRoot } = portal(), work = await mkdtemp(join(tmpdir(), "oiksys-publish-"));
  try {
    await cp(join(toolsRoot, FOLDER, operation.digest), join(work, "dist"), { recursive: true });
    await rename(join(work, "dist/oiksys-modulo.json"), join(work, "oiksys-modulo.json"));
    return await publish({ db: server.db, root: toolsRoot }, { ...operation, source: work }, hooks);
  } finally { await rm(work, { recursive: true, force: true }); }
};

/** @param {number} port where the stand-in listens · @param {() => object} portal the portal, once it has started */
export async function exampleRepositories(port, portal) {
  const dir = await mkdtemp(join(tmpdir(), "oiksys-repositories-")), key = join(dir, "key"), socket = join(dir, "collector.sock"), closers = [() => rm(dir, { recursive: true, force: true })];
  const close = async () => { for (const one of closers.splice(0)) await one(); };
  let address;
  await mkdir(join(dir, "host"));
  try { address = await start(program("../../test-support/git-host.mjs"), [join(dir, "host"), String(port), key], {}, closers); }
  catch (error) {
    await close();
    if (error.message !== "EADDRINUSE") throw error;
    console.error(`Port ${port} is taken, so no tool can be handed in to this example. Choose another with OIKSYS_EXAMPLE_REPOSITORIES_PORT.`);
    return null;
  }
  return {
    address, close,
    collector: {
      look: () => ask(socket),
      publish: publishCopy(portal),
    },
    async start() {
      await start(program("../herramientas/collector.mjs"), [], { OIKSYS_COLLECTOR_DIR: join(portal().toolsRoot, FOLDER), OIKSYS_COLLECTOR_ADDRESS: address, OIKSYS_COLLECTOR_KEY_FILE: key, OIKSYS_COLLECTOR_SOCKET: socket }, closers);
      console.log(`Tools are handed in at ${address} (a stand-in for GitHub)`);
    },
  };
}
