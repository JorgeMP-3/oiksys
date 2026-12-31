import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { InitializeRequestSchema, SUPPORTED_PROTOCOL_VERSIONS, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { connect } from "./connection.mjs";
import { es } from "./es.mjs";

const transport = new StdioServerTransport();
const send = message => transport.send({ jsonrpc: "2.0", ...message });
const safe = error => Object.values(es).includes(error) ? error : es.failed;
const status = "connection_status";
let starting, remote, version, instructions, problem = es.pending, shown = false;

async function start(message) {
  try {
    const { address } = JSON.parse(readFileSync(join(__dirname, "company.json"), "utf8"));
    const request = await connect(address);
    const hello = await request({ ...message, params: { ...message.params, protocolVersion: version, capabilities: {} } });
    if (!hello.capabilities?.tools || !SUPPORTED_PROTOCOL_VERSIONS.includes(hello.protocolVersion)) throw es.failed;
    await request({ jsonrpc: "2.0", method: "notifications/initialized" }, hello.protocolVersion);
    instructions = hello.instructions;
    remote = msg => request(msg, hello.protocolVersion);
  } catch (error) { problem = safe(error); }
  if (shown) await send({ method: "notifications/tools/list_changed" });
}

// Let Desktop finish installing even if the person still has the browser open.
// Until then it can only ask what is missing. No call waits in line for a later consent.
async function handle(message) {
  const { id, method, params } = message;
  if (id === undefined || !method) return;
  if (method === "ping") return send({ id, result: {} });
  if (method === "initialize" && !starting && InitializeRequestSchema.safeParse(message).success) {
    version = SUPPORTED_PROTOCOL_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : LATEST_PROTOCOL_VERSION;
    starting = start(message);
    await Promise.race([starting, wait(1000)]);
    return send({ id, result: { protocolVersion: version, capabilities: { tools: { listChanged: true } },
      serverInfo: { name: "OikSys", version: "1.0.0" }, instructions: instructions || es.instructions } });
  }
  if (!starting || !["tools/list", "tools/call"].includes(method))
    return send({ id, error: { code: -32601, message: "Method not found" } });
  if (method === "tools/list" && !remote) await Promise.race([starting, wait(2500)]);
  if (remote && params?.name === status) return send({ id, result: { content: [{ type: "text", text: es.connected }] } });
  if (remote) {
    try { return send({ id, result: await remote(message) }); }
    catch (error) {
      problem = safe(error);
      if (problem === es.ended) remote = null;
    }
  }
  if (method === "tools/list") {
    shown = true;
    return send({ id, result: { tools: [{ name: status, description: problem, inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true, openWorldHint: false } }] } });
  }
  return send({ id, result: { isError: true, content: [{ type: "text", text: problem }] } });
}

const stop = () => process.exit(0);
process.stdin.on("end", stop);
process.stdout.on("error", stop);
transport.onclose = stop;
transport.onmessage = message => handle(message).catch(stop);
transport.start().catch(stop);
