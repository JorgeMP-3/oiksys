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
let starting, remote, version, instructions, problem = es.pending, shown = false, remoteStatus = false;

async function changed() {
  if (!shown) return;
  shown = false;
  await send({ method: "notifications/tools/list_changed" });
}

async function connected(call) {
  const result = await call({ jsonrpc: "2.0", id: "identity", method: "tools/call", params: { name: "whoami", arguments: {} } });
  const raw = result.structuredContent?.display_name;
  const name = typeof raw === "string" && raw.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim();
  if (result.isError || !name) throw es.failed;
  return es.connected(name);
}

async function start(message) {
  try {
    const { address, installation } = JSON.parse(readFileSync(join(__dirname, "company.json"), "utf8"));
    await connect(address, installation, async (request, first) => {
      const hello = await request({ ...message, params: { ...message.params, protocolVersion: version, capabilities: {} } });
      if (!hello.capabilities?.tools || !SUPPORTED_PROTOCOL_VERSIONS.includes(hello.protocolVersion)) throw es.failed;
      await request({ jsonrpc: "2.0", method: "notifications/initialized" }, hello.protocolVersion);
      const call = msg => request(msg, hello.protocolVersion);
      const confirmation = first ? await connected(call) : undefined;
      instructions = hello.instructions;
      remote = call;
      return confirmation;
    });
  } catch (error) { remote = null; problem = safe(error); }
  await changed();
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
      serverInfo: { name: "OikSys", version: "1.0.2" }, instructions: instructions || es.instructions } });
  }
  if (!starting || !["tools/list", "tools/call"].includes(method))
    return send({ id, error: { code: -32601, message: "Method not found" } });
  if (method === "tools/list" && !remote) await Promise.race([starting, wait(2500)]);
  if (remote) {
    try {
      const result = method === "tools/call" && params?.name === status && !remoteStatus
        ? { content: [{ type: "text", text: await connected(remote) }] } : await remote(message);
      if (method === "tools/list") remoteStatus = result.tools.some(tool => tool.name === status);
      await changed();
      return send({ id, result });
    } catch (error) {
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
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
process.stdout.on("error", stop);
transport.onclose = stop;
transport.onmessage = message => handle(message).catch(stop);
transport.start().catch(stop);
