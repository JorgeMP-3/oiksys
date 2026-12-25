// The only thing between the two agents: the server of Peticiones and, in front of it, the door. It is started by
// run.mjs, which speaks with it through its input and its output: first it says where it is and the credential of each
// agent, and then it does what the people do. None of that goes through the network.
//
//   node serve.mjs [--limit 20] [--host 127.0.0.1] [--port 0]     the server of deploy/example/requests/, with its portal
//   node serve.mjs --stand-in …                                   the stand-in, which needs nothing installed
import { networkInterfaces } from "node:os";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { openDoor } from "./door.mjs";
import { startStandIn } from "./stand-in.mjs";

const { values: o } = parseArgs({ options: { "stand-in": { type: "boolean" }, limit: { type: "string", default: "20" }, host: { type: "string", default: "127.0.0.1" }, port: { type: "string", default: "0" } } });

const server = o["stand-in"] ? await startStandIn() : await (await import("./portal.mjs")).startPortal();
const door = await openDoor({ server: server.address, limit: Number(o.limit), host: o.host, port: Number(o.port) });
const say = data => process.stdout.write(`${JSON.stringify(data)}\n`);
const address = Object.values(networkInterfaces()).flat().find(one => one.family === "IPv4" && !one.internal)?.address;
say({ address: `http://${o.host === "0.0.0.0" ? address : o.host}:${door.port}`, agents: { video: server.agents.video, paid: server.agents.paid } });
for await (const line of createInterface({ input: process.stdin })) {
  const { n, person } = JSON.parse(line);
  try { say({ n, result: person ? (await server.person(person), true) : await server.threads() }); } catch (error) { say({ n, error: error.message }); }
}
await door.close();
await server.close();
process.exit(0);
