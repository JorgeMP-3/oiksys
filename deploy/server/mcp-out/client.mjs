// One conversation with the MCP of a program (docs/contracts/oiksys-outside-mcp-v1.md, section 4). It only asks: it says that it can do nothing, and what
// the program asks for in the middle of an answer is left without one. It only calls the accepted address, and no other that an answer may name.
import { createHash } from "node:crypto";
import { Failure } from "./failure.mjs";

export const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MOST = 1024 * 1024, PAGES = 5, TOOLS = 500, SAID = 4096;

const ordered = (value) => (Array.isArray(value) ? value.map(ordered) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, ordered(value[key])])) : value);
/** What an action is, as the program gives it: its name, its description and what it asks for. Whoever administers accepts exactly this. */
export const actionOf = ({ name, description, inputSchema }) => {
  const one = { name, description: typeof description === "string" ? description : "", schema: JSON.stringify(ordered(inputSchema ?? null)) };
  return { ...one, print: createHash("sha256").update(JSON.stringify([one.name, one.description, one.schema])).digest("hex") };
};

/** Every text of an answer that has been read, with the names of its fields. */
const textsIn = (value) => (value && typeof value === "object" ? Object.entries(value).map(([name, one]) => (Array.isArray(value) ? "" : name + "\n") + textsIn(one)).join("\n") : String(value));
const tooLarge = () => { throw Object.assign(new Failure("unreachable"), { large: true }); };
/** What came, whole and with a limit of size. Anything else is that it does not answer. */
export async function textOf(response, most = MOST) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) { if ((size += chunk.length) > most) tooLarge(); chunks.push(chunk); }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}
/** Looks in the events of an answer for the one with this number. The rest, also what the program asks of us, is passed over. */
async function eventOf(response, id, most) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  for await (const chunk of response.body ?? []) {
    if ((size += chunk.length) > most) tooLarge();
    text += decoder.decode(chunk, { stream: true });
    for (let found; (found = /\r?\n\r?\n/.exec(text));) {
      const event = text.slice(0, found.index), data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      text = text.slice(found.index + found[0].length);
      if (!data) continue;
      const message = JSON.parse(data);
      if (message?.id === id && !Object.hasOwn(message, "method")) return message;
    }
  }
  throw new Failure("unreachable");
}
/** The answer with this number, that comes alone or among the events of the conversation. */
export async function messageOf(response, id, most = MOST) {
  const type = response.headers.get("content-type") ?? "";
  if (/^text\/event-stream\b/i.test(type)) return eventOf(response, id, most);
  const text = /^application\/json\b/i.test(type) ? await textOf(response, most) : "";
  if (!text) throw new Failure("unreachable");
  return JSON.parse(text);
}

/**
 * @param {{ address: string, access: string, signal: AbortSignal, has?: (text: string) => boolean, fetchImpl?: Function }} o
 *   `address`, the accepted one; `access`, the key of the person; `has`, whether a text has one of our keys inside: then nothing of it is given.
 *   It is looked for in what is going to be given, once it is read: JSON writes the same letter in more than one way
 */
export function conversation({ address, access, signal, has = () => false, fetchImpl = fetch }) {
  let session = null, version = null, last = 0;
  const given = (said) => { if (has(textsIn(said))) throw new Failure("unreachable"); return said; };
  async function post(message) {
    const response = await fetchImpl(address, { method: "POST", redirect: "manual", signal, body: JSON.stringify({ jsonrpc: "2.0", ...message }), headers: {
      authorization: "Bearer " + access, "content-type": "application/json", accept: "application/json, text/event-stream",
      ...(session ? { "mcp-session-id": session } : {}), ...(version ? { "mcp-protocol-version": version } : {}) } }).catch(() => { throw new Failure("unreachable"); });
    // Only a refusal that nobody expects is read, for the log: the others are answered at once.
    const stop = async (code, undone, read = false) => {
      const text = read ? await textOf(response, SAID).catch(() => null) : null;
      await response.body?.cancel().catch(() => {});
      throw new Failure(code, { undone, seen: { status: response.status, text } });
    };
    if (response.status === 401) return stop("reconnect", true);
    if (response.status === 403) return stop("unreachable", true, true);
    // Too many questions is not that nothing was done: somebody saw their message there after this answer (31 December 2026).
    if (response.status === 429) return stop("try_later", false);
    // A redirection is another address, and nobody accepted it.
    if (!response.ok) return stop("unreachable", false, true);
    return response;
  }
  async function ask(method, params) {
    const id = ++last, response = await post({ id, method, params });
    try {
      if (method === "initialize") {
        const given = response.headers.get("mcp-session-id");
        if (given !== null && !/^[\x21-\x7e]{1,512}$/.test(given)) throw new Failure("unreachable");
        session = given;
      }
      const message = await messageOf(response, id);
      // An error is not that nothing was done: there are programs that do it, and then find that their own answer is not a good one (-32602).
      if (message?.id !== id || message.error || !message.result || typeof message.result !== "object") throw new Failure("unreachable", { seen: { code: message?.error?.code, text: message?.error?.message } });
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
        const { tools, nextCursor } = given(await ask("tools/list", cursor === undefined ? {} : { cursor }));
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
    /** What an action answered: its fields, or the JSON of its only text, or `text` if that is not JSON. An action that says that it failed may have done something. */
    async call(name, values) {
      const { content, structuredContent, isError } = await ask("tools/call", { name, arguments: values });
      const texts = Array.isArray(content) ? content.filter((one) => one?.type === "text") : [];
      if (isError) throw new Failure("unreachable", { seen: { text: texts.map(({ text }) => text).join("\n") } });
      if (structuredContent && typeof structuredContent === "object") return given(structuredContent);
      let said = null;
      if (texts.length === 1) try { said = JSON.parse(texts[0].text); } catch { said = { text: texts[0].text }; }
      return given(said);
    },
  };
}
