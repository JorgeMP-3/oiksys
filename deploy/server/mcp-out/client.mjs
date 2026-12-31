// One conversation with the MCP of a program (docs/contracts/oiksys-outside-mcp-v1.md, section 4). It only asks: it says that it can do nothing, and what
// the program asks for in the middle of an answer is left without one. It only calls the accepted address, and no other that an answer may name.
import { createHash } from "node:crypto";
import { Failure } from "./failure.mjs";

export const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MOST = 1024 * 1024, PAGES = 5, TOOLS = 500;
// The request was not a good one, or there is no such action: nobody did anything with it.
const NOT_DONE = [-32600, -32601, -32602];

const ordered = (value) => (Array.isArray(value) ? value.map(ordered) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, ordered(value[key])])) : value);
/** What an action is, as the program gives it: its name, its description and what it asks for. Whoever administers accepts exactly this. */
export const actionOf = ({ name, description, inputSchema }) => {
  const one = { name, description: typeof description === "string" ? description : "", schema: JSON.stringify(ordered(inputSchema ?? null)) };
  return { ...one, print: createHash("sha256").update(JSON.stringify([one.name, one.description, one.schema])).digest("hex") };
};

/** What came, whole and with a limit of size. Anything else is that it does not answer. */
export async function textOf(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) { if ((size += chunk.length) > MOST) throw new Failure("unreachable"); chunks.push(chunk); }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}
/** Looks in the events of an answer for the one with this number. The rest, also what the program asks of us, is passed over. */
async function eventOf(response, id, has) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  for await (const chunk of response.body ?? []) {
    if ((size += chunk.length) > MOST) throw new Failure("unreachable");
    text += decoder.decode(chunk, { stream: true });
    for (let found; (found = /\r?\n\r?\n/.exec(text));) {
      const event = text.slice(0, found.index), data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      text = text.slice(found.index + found[0].length);
      if (!data) continue;
      if (has(data)) throw new Failure("unreachable");
      const message = JSON.parse(data);
      if (message?.id === id && !Object.hasOwn(message, "method")) return message;
    }
  }
  throw new Failure("unreachable");
}

/**
 * @param {{ address: string, access: string, signal: AbortSignal, has?: (text: string) => boolean, fetchImpl?: Function }} o
 *   `address`, the accepted one; `access`, the key of the person; `has`, whether a text has one of our keys inside: then nothing of it is given
 */
export function conversation({ address, access, signal, has = () => false, fetchImpl = fetch }) {
  let session = null, version = null, last = 0;
  async function post(message) {
    const response = await fetchImpl(address, { method: "POST", redirect: "manual", signal, body: JSON.stringify({ jsonrpc: "2.0", ...message }), headers: {
      authorization: "Bearer " + access, "content-type": "application/json", accept: "application/json, text/event-stream",
      ...(session ? { "mcp-session-id": session } : {}), ...(version ? { "mcp-protocol-version": version } : {}) } }).catch(() => { throw new Failure("unreachable"); });
    const stop = async (code, undone) => { await response.body?.cancel().catch(() => {}); throw new Failure(code, { undone }); };
    if (response.status === 401) return stop("reconnect", true);
    if (response.status === 403) return stop("unreachable", true);
    if (response.status === 429) return stop("try_later", true);
    // A redirection is another address, and nobody accepted it.
    if (!response.ok) return stop("unreachable", false);
    return response;
  }
  async function ask(method, params) {
    const id = ++last, response = await post({ id, method, params }), type = response.headers.get("content-type") ?? "";
    try {
      if (method === "initialize") {
        const given = response.headers.get("mcp-session-id");
        if (given !== null && !/^[\x21-\x7e]{1,512}$/.test(given)) throw new Failure("unreachable");
        session = given;
      }
      let message;
      if (/^text\/event-stream\b/i.test(type)) message = await eventOf(response, id, has);
      else {
        const text = /^application\/json\b/i.test(type) ? await textOf(response) : "";
        if (!text || has(text)) throw new Failure("unreachable");
        message = JSON.parse(text);
      }
      if (message?.id === id && message.error) throw new Failure("unreachable", { undone: NOT_DONE.includes(message.error.code) });
      if (message?.id !== id || !message.result || typeof message.result !== "object") throw new Failure("unreachable");
      return message.result;
    } catch (error) { throw error instanceof Failure ? error : new Failure("unreachable"); } finally { await response.body?.cancel().catch(() => {}); }
  }
  return {
    async open() {
      const { protocolVersion } = await ask("initialize", { protocolVersion: VERSIONS[0], capabilities: {}, clientInfo: { name: "OikSys", version: "1" } });
      if (!VERSIONS.includes(protocolVersion)) throw new Failure("unreachable");
      version = protocolVersion;
      await (await post({ method: "notifications/initialized" })).body?.cancel().catch(() => {});
    },
    /** All the actions of this person, by name. One that is there twice cannot be told apart, and then none is good. */
    async actions() {
      const found = new Map();
      for (let page = 0, cursor; page < PAGES; page++) {
        const { tools, nextCursor } = await ask("tools/list", cursor === undefined ? {} : { cursor });
        if (!Array.isArray(tools) || found.size + tools.length > TOOLS) throw new Failure("unreachable");
        for (const tool of tools) {
          if (typeof tool?.name !== "string" || found.has(tool.name)) throw new Failure("unreachable");
          found.set(tool.name, actionOf(tool));
        }
        if (nextCursor === undefined || nextCursor === null) return found;
        if (typeof nextCursor !== "string") break;
        cursor = nextCursor;
      }
      throw new Failure("unreachable");
    },
    /** What an action answered: its fields, or the JSON of its only text. An action that says that it failed may have done something. */
    async call(name, given) {
      const { content, structuredContent, isError } = await ask("tools/call", { name, arguments: given });
      if (isError) throw new Failure("unreachable");
      if (structuredContent && typeof structuredContent === "object") return structuredContent;
      const texts = Array.isArray(content) ? content.filter((one) => one?.type === "text") : [];
      try { if (texts.length === 1) return JSON.parse(texts[0].text); } catch { /* it is prose, that no card reads yet */ }
      return null;
    },
  };
}
