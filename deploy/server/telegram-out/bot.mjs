// What is asked of the Bot API (docs/contracts/oiksys-telegram-v1.md, sections 2 and 5). The key goes inside the address, so an error of the network, that says
// the address, is thrown away here whole: whoever asks gets what Telegram answered, or null, which is that nobody knows.
import { repeated } from "../way-out/way-out.mjs";

export const KEY = /^(\d{5,20}):([A-Za-z0-9_-]{20,64})$/;
// With one of these, and its own JSON saying that it is not done, Telegram did nothing. A 409, only when it is asked for what has come: somebody else is asking. Its words and the number inside may change, and are not looked at.
const REFUSED = [400, 401, 403, 404, 429], MOST = 4 * 1024 * 1024;

async function textOf(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) { if ((size += chunk.length) > MOST) throw Error("too large"); chunks.push(chunk); }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}
/** Whether a text has the part of the key that nobody else knows. */
export const says = (key, text) => repeated(KEY.exec(key)[2])(text);

/**
 * @param {{ outside: string, key: string, fetchImpl?: Function }} o  `outside`, the accepted address
 * @returns {(method: string, given: object, signal: AbortSignal) => Promise<null | { result: any } | { refused: number, after: number | null }>}
 */
export function bot({ outside, key, fetchImpl = fetch }) {
  return async (method, given, signal) => {
    let response;
    try {
      // A redirection is another address, and nobody accepted it.
      response = await fetchImpl(`${outside}/bot${key}/${method}`, { method: "POST", redirect: "manual", signal, headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(given) });
      const text = await textOf(response), said = JSON.parse(text);
      // In what people write to the bot the key means nothing, and nothing of it is kept.
      if (method !== "getUpdates" && says(key, text)) return null;
      if (response.status === 200 && said?.ok === true && said.result !== undefined) return { result: said.result };
      if ((REFUSED.includes(response.status) || response.status === 409 && method === "getUpdates") && said?.ok === false) { const after = said.parameters?.retry_after; return { refused: response.status, after: Number.isSafeInteger(after) && after > 0 ? after : null }; }
    } catch { await response?.body?.cancel().catch(() => {}); }
    return null;
  };
}
