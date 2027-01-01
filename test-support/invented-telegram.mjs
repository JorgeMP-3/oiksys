// An invented Telegram for the tests of the way out of the bot: what the Bot API says that it does, for one company, and nothing of the real one. The rehearsal
// with phones and a page is another one, in Python (test-support/agency/telegram). Nobody of here exists.
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";

export async function inventedTelegram({ now = Date.now } = {}) {
  const bots = new Map(), blocked = new Set(), sent = [], asked = [];
  let updates = [], last = 100, open = null;
  /** `faults[method]`: a status, `{ status, after }`, "cut" (it does it, and nobody hears it), "echo" (the key in the answer) or a function that gives `[status, body]`. */
  const it = { sent, asked, blocked, faults: {}, polls: 0 };
  it.newBot = (id = 8100000001, username = "AlamedaAvisosBot", first_name = "Avisos de Alameda") => { const key = `${id}:${randomBytes(26).toString("base64url")}`; for (const [one, { id: whose }] of bots) if (whose === id) bots.delete(one); bots.set(key, { id, is_bot: true, first_name, username }); return key; };
  it.revoke = () => { bots.clear(); open?.(); };
  const arrive = (message) => { updates.push({ update_id: ++last, message }); open?.(); };
  /** A week goes by without a message: Telegram chooses the number of the next one at random, and here it is a lower one. */
  it.week = () => { updates = []; last = 1 + Math.floor(Math.random() * (last - 2)); };
  /** What a person writes to the bot from their phone. `more`: what this message has different. */
  it.write = (chat, text, name = "Alguien", more = {}) => arrive({ message_id: last, date: Math.floor(now() / 1000), chat: { id: chat, type: "private", first_name: name }, from: { id: chat, is_bot: false, first_name: name }, text, ...more });
  it.to = (chat) => sent.filter((one) => one.chat_id === chat).map(({ text }) => text);
  /** Until the bot has said something new to a chat: gives it. */
  it.said = async (chat, before = 0) => { for (let n = 0; n < 1500; n++) { const all = it.to(chat); if (all.length > before) return all.at(-1); await new Promise((resolve) => setTimeout(resolve, 20)); } throw Error("the bot said nothing"); };
  /** Until the bot has said what it had read, and is asking for whatever comes: from then on, a lower number reaches it too. */
  it.listens = async () => { for (let n = 0; n < 1500; n++) { if (it.from === null) return; await new Promise((resolve) => setTimeout(resolve, 20)); } throw Error("the bot did not ask for whatever comes"); };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const [, key, method] = /^\/bot([^/]+)\/(\w+)$/.exec(req.url) ?? [], given = JSON.parse(Buffer.concat(chunks).toString() || "{}"), fault = it.faults[method];
    const json = (status, body) => { if (!res.destroyed) res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body)); }, no = (status, more = {}) => json(status, { ok: false, error_code: status, description: "Not this time", ...more });
    asked.push(method);
    if (!bots.has(key)) return no(401);
    if (typeof fault === "function") return json(...fault(given, key));
    if (typeof fault === "number") return no(fault);
    if (fault?.status) return no(fault.status, { parameters: { retry_after: fault.after } });
    if (method === "getMe") return json(200, { ok: true, result: bots.get(key) });
    if (method === "getUpdates") {
      it.polls++;
      it.from = given.offset ?? null;
      if (it.other) return no(409);
      open?.(true);
      // What is below the number that is asked from counts as read, also what comes while it waits.
      const read = () => { updates = updates.filter(({ update_id }) => update_id >= (given.offset ?? 0)); };
      read();
      const end = Date.now() + (given.timeout ?? 0) * 1000;
      while (!updates.length && Date.now() < end && !res.destroyed) {
        const taken = await new Promise((resolve) => { open = resolve; const at = setTimeout(resolve, end - Date.now()); at.unref(); });
        if (taken === true) return no(409);
        if (!bots.has(key)) return no(401);
        read();
      }
      if (updates.length) it.from = undefined;
      return json(200, { ok: true, result: updates.slice(0, given.limit ?? 100) });
    }
    if (method !== "sendMessage") return no(404);
    if (blocked.has(given.chat_id)) return no(403);
    sent.push(given);
    if (fault === "cut") return res.destroy();
    if (fault === "echo") return json(200, { ok: true, result: { message_id: sent.length, text: `POST ${req.url}` } });
    return json(200, { ok: true, result: { message_id: sent.length } });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  it.address = "http://127.0.0.1:" + server.address().port;
  it.stop = () => { open?.(); server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return it;
}
