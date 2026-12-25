// Two processes that speak in lines of JSON over a pipe or a socket that only they can reach. Each one calls what the
// other offers. It is how the credentials of the agents travel: never in arguments, files or the network.
import { createInterface } from "node:readline";

/** `offers` are the functions the other side may call. Answers `call(name, ...args)`, and `ended`, when the other side has gone. */
export function link(input, output, offers) {
  const waiting = new Map();
  let n = 0, gone = false;
  output.on("error", () => {});
  const say = message => { if (!gone && output.writable) output.write(`${JSON.stringify(message)}\n`); };
  const lines = createInterface({ input });
  lines.on("line", async line => {
    let message;
    try { message = JSON.parse(line); } catch { return; /* something else that the program printed */ }
    if (message?.call) {
      const { call, args = [] } = message;
      if (!Object.hasOwn(offers, call)) return say({ n: message.n, error: "unknown" });
      try { say({ n: message.n, result: await offers[call](...args) ?? null }); } catch (error) { say({ n: message.n, error: error.message }); }
      return;
    }
    const answer = waiting.get(message?.n);
    waiting.delete(message?.n);
    if (message?.error !== undefined) answer?.fail(new Error(message.error)); else answer?.done(message?.result);
  });
  const ended = new Promise(done => lines.once("close", () => {
    gone = true;
    for (const { fail } of waiting.values()) fail(new Error("closed"));
    waiting.clear();
    done();
  }));
  // readline passes on the fault of its input: a socket that nobody listens to, for example.
  lines.on("error", () => lines.close());
  return { ended, call: (name, ...args) => new Promise((done, fail) => {
    if (gone) return fail(new Error("closed"));
    waiting.set(++n, { done, fail });
    say({ n, call: name, args });
  }) };
}
