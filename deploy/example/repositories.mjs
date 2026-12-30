// How the tools of the example company arrive: `devkit proponer` leaves them in a stand-in for GitHub, and the collector
// brings them. Both are programs apart from the portal, as in a real company, so the key of the collector is only in its
// own process and in a private file. What this one adds is the way to publish, because the database of the example is in
// the memory of its portal.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { publishCopy as writeCopy } from "../herramientas/publisher.mjs";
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
const ask = (socketPath, path, body = {}) => new Promise((done, fail) => {
  const req = request({ socketPath, path, method: "POST", timeout: 80_000 }, async (res) => {
    try {
      let text = "";
      for await (const part of res.setEncoding("utf8")) text += part;
      const value = JSON.parse(text);
      if (res.statusCode === 200) done(value); else fail(new Error(value.error));
    } catch (error) { fail(error); }
  });
  req.on("timeout", () => req.destroy(new Error("timeout"))).on("error", fail).end(JSON.stringify(body));
});
// Where the pages of the stand-in are, on the address of the company: a telephone reaches that one, and not this computer.
export const GIT_PAGES = "/__github";

// Here the publisher runs in this process. On an installation the same function has a socket of its own.
export const publishCopy = portal => operation => writeCopy(portal().toolsRoot, operation);

/**
 * @param {number} port where the stand-in listens · @param {() => object} portal the portal, once it has started
 * @param {{ github?: string | null, pages?: string }} [o]
 *   github: a private folder. With it there is no stand-in: an owner connects an organisation of the real GitHub, and its key stays there.
 *   pages: where the browser finds the pages of the stand-in, if not on the address of the company
 */
export async function exampleRepositories(port, portal, { github = null, pages = GIT_PAGES } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "oiksys-repositories-")), key = join(dir, "key"), socket = join(dir, "collector.sock"), app = github ?? join(dir, "app"), closers = [() => rm(dir, { recursive: true, force: true })];
  const close = async () => { for (const one of closers.splice(0)) await one(); };
  await mkdir(app, { recursive: true, mode: 0o700 });
  let address = "https://github.com";
  await mkdir(join(dir, "host"));
  if (!github) try { address = await start(program("../../test-support/git-host.mjs"), [join(dir, "host"), String(port), key], {}, closers); }
  catch (error) {
    await close();
    if (error.message !== "EADDRINUSE") throw error;
    console.error(`Port ${port} is taken, so no tool can be handed in to this example. Choose another with OIKSYS_EXAMPLE_REPOSITORIES_PORT.`);
    return null;
  }
  return {
    address, close,
    collector: {
      look: () => ask(socket, "/look"),
      publish: publishCopy(portal),
      pages: github ? address : pages,
      connection: () => ask(socket, "/connection"), connect: (value) => ask(socket, "/connect", value), finish: () => ask(socket, "/finish"), disconnect: (value) => ask(socket, "/disconnect", value),
    },
    /** The pages of the stand-in, for the browser: only those, and never what the kit and the collector ask it. */
    async page(req, res, url) {
      const path = url.pathname.slice(GIT_PAGES.length);
      if (github || !/^\/(?:organizations|apps)\//.test(path)) return res.writeHead(404).end();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const answer = await fetch(new URL(address).origin + path + url.search, { method: req.method, redirect: "manual", headers: { "x-stand-in-base": GIT_PAGES, ...(req.headers["content-type"] ? { "content-type": req.headers["content-type"] } : {}) },
        ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}) });
      res.writeHead(answer.status, Object.fromEntries(["content-type", "location", "cache-control"].filter((name) => answer.headers.has(name)).map((name) => [name, answer.headers.get(name)]))).end(await answer.text());
    },
    async start() {
      await start(program("../herramientas/collector.mjs"), [], { OIKSYS_COLLECTOR_DIR: join(portal().toolsRoot, FOLDER), OIKSYS_COLLECTOR_ADDRESS: address, ...(github ? {} : { OIKSYS_COLLECTOR_KEY_FILE: key }), OIKSYS_COLLECTOR_APP_DIR: app, OIKSYS_COLLECTOR_SOCKET: socket, OIKSYS_COLLECTOR_EVERY_SECONDS: github ? "60" : "5" }, closers);
      console.log(github ? "Tools are handed in at github.com, once an owner connects their organisation in Administración" : `Tools are handed in at ${address} (a stand-in for GitHub)`);
    },
  };
}
