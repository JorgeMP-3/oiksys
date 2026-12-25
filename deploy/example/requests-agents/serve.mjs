// The only thing between the two agents: the server of Peticiones and, in front of it, the door. Who starts the agents
// speaks with it in private (link.mjs): it is told where the door is and the credential of each agent, it does what the
// people of a scene do, and it keeps the count of the day. Without anybody there the page goes on, with the agents off.
//
//   node serve.mjs [--stand-in] [--host 127.0.0.1] [--port 0]     for one scene of run.mjs, through its input and output
//   node serve.mjs --socket PATH --page-port 4400 [--page-host 0.0.0.0] [--dist DIR]
//                                                                 with the page open, for as long as wanted. live.mjs joins
//                                                                 and leaves at PATH, which only the owner can open
//
// REQUESTS_COMPANY says which company, as in deploy/example/requests/start.mjs. The stand-in needs nothing installed.
import { rmSync } from "node:fs";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { parseArgs } from "node:util";
import { openBudget } from "./budget.mjs";
import { openDesk } from "./desk.mjs";
import { openDoor } from "./door.mjs";
import { link } from "./link.mjs";
import { startStandIn } from "./stand-in.mjs";
import { AREAS } from "./texts.mjs";

const text = value => ({ type: "string", ...(value !== undefined && { default: value }) });
const { values: o } = parseArgs({ options: { "stand-in": { type: "boolean" }, host: text("127.0.0.1"), port: text("0"), socket: text(), "page-host": text("127.0.0.1"), "page-port": text("0"), dist: text() } });

/** Who keeps the count: whoever starts the programs. Without them nothing can start, so there is nothing to count. */
let peer = null;
const known = new Map();
const ask = name => async (area, ...rest) => {
  if (!peer) throw new Error("nobody");
  const answer = await peer.call(name, area, ...rest);
  if (answer?.quota ?? answer?.day) known.set(area, answer.quota ?? answer);
  return answer;
};
const quietly = name => (...args) => { ask(name)(...args).catch(() => {}); };
const budget = { look: ask("look"), start: ask("start"), write: ask("write"), undo: quietly("undo"), free: quietly("free"), back: quietly("back") };

const desk = openDesk({ budget });
const server = o["stand-in"] ? await startStandIn() : await (await import("./portal.mjs")).startPortal({ desk, host: o["page-host"], port: Number(o["page-port"]), ...(o.dist && { dist: o.dist }) });
const door = await openDoor({ server: server.address, budget, desk, host: o.host, port: Number(o.port) });
const outside = Object.values(networkInterfaces()).flat().find(one => one.family === "IPv4" && !one.internal)?.address;

/** One at a time: whoever comes last keeps the count, starting from what is known here. */
async function join(input, output) {
  const one = link(input, output, {
    where: () => ({ address: `http://${o.host === "0.0.0.0" ? outside : o.host}:${door.port}`, agents: Object.fromEntries(Object.keys(AREAS).filter(area => server.agents[area]).map(area => [area, server.agents[area]])) }),
    threads: () => server.threads(), person: async body => { await server.person(body); return true; },
    errand: async (area, words) => { try { return await desk.write(area, words); } catch (error) { return { refused: error.body?.error.code ?? "unavailable" }; } },
    awake: area => !desk.silent(area),
  });
  peer = one;
  for (const [area, quota] of known) one.call("remember", area, quota).catch(() => {});
  await one.ended;
  if (peer === one) peer = null;
}

let socket = null, closing = false;
async function close(code) {
  if (closing) return;
  closing = true;
  // What holds it for longer is somebody else's connection.
  setTimeout(() => process.exit(code), 5_000).unref();
  socket?.close();
  await door.close();
  await server.close();
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => close(0));

if (o.socket) {
  rmSync(o.socket, { force: true });
  socket = createServer(one => join(one, one));
  const before = process.umask(0o177);
  await new Promise((done, fail) => socket.once("error", fail).listen(o.socket, done));
  process.umask(before);
  console.log(`Page: ${server.address}/  Agents: ${o.socket}`);
} else { await join(process.stdin, process.stdout); await close(0); }
