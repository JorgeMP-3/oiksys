// A program that is not Claude but speaks as it does, to try what starts and stops the agents of
// deploy/example/requests-agents without a model and without spending. It does what an agent would in the case of the
// company: it looks, asks, answers with the sheet it is given and closes.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHANGE } from "../deploy/example/requests-agents/texts.mjs";
import { tempDir } from "./tmp.mjs";

const folder = new URL("../deploy/example/requests-agents/", import.meta.url), sleep = ms => new Promise(done => setTimeout(done, ms));
export const script = name => fileURLToPath(new URL(name, folder));

// `behaviour` is a file in the folder of its account: how long it takes after its last action, whether it breaks,
// whether it gives back every answer it receives, and whether its account has no room, until a time in seconds.
const PROGRAM = `#!${process.execPath}
const { readFileSync } = require("node:fs");
(async () => {
  const { after = 0, breaks = false, returns = false, full = 0 } = JSON.parse(readFileSync(process.env.CLAUDE_CONFIG_DIR + "/behaviour", "utf8"));
  let prompt = "";
  for await (const chunk of process.stdin) prompt += chunk;
  const say = event => console.log(JSON.stringify(event));
  if (breaks) { console.error("broken on purpose"); process.exit(1); }
  const door = JSON.parse(process.argv[process.argv.indexOf("--mcp-config") + 1]).mcpServers.oiksys.url;
  async function use(name, args = {}) {
    const answer = await fetch(door, { method: "POST", headers: { authorization: "Bearer " + process.env.OIKSYS_AGENT_CREDENTIAL, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
    const { result } = await answer.json();
    say({ type: "assistant", message: { content: [{ type: "tool_use", id: name, name: "mcp__oiksys__" + name, input: args }] } });
    say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: name, is_error: result.isError, content: result.content }] } });
    return JSON.parse(result.content[0].text);
  }
  say({ type: "system", subtype: "init", model: "stub-1", tools: ["ask", "answer", "close", "pending", "search"].map(name => "mcp__oiksys__" + name) });
  if (full) {
    say({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: full, rateLimitType: "five_hour" } });
    say({ type: "assistant", message: { content: [{ type: "text", text: "You've hit your 5-hour limit" }] }, error: "rate_limit", api_error: "usage_limit_reached" });
    say({ type: "result", result: "You've hit your 5-hour limit", is_error: true, usage: {} });
    process.exit(1);
  }
  let text;
  if (prompt.includes("te encarga:")) {
    const { items, clients } = await use("search"), saved = items.find(item => item.id === ${JSON.stringify(CHANGE.id)}) ?? items.find(item => item.answer.holds_today === null) ?? items[0];
    await use("ask", { to: saved.to, client_id: saved.client_id, kind: "question", subject: "¿Sigue valiendo?", text: "Antes de seguir.", previous_id: saved.id });
    text = "Lo he preguntado.";
  } else if (prompt.includes("espera la respuesta")) {
    const { items: [item], guides: [guide] } = await use("pending");
    await use("answer", { id: item.id, text: guide.text, source: guide.source });
    text = "Hay un borrador.";
  } else {
    const { items: [item] } = await use("pending");
    if (item) await (returns ? use("answer", { id: item.id, feedback: "Falta algo." }) : use("close", { id: item.id }));
    text = "Dice: " + item?.answer.text;
  }
  await new Promise(done => setTimeout(done, after));
  say({ type: "result", result: text, is_error: false, usage: { input_tokens: 3, output_tokens: 2 } });
})().catch(error => { console.error(error.message); process.exit(1); });
`;

/** That program where the agents look for theirs, with a home and a temporary folder of its own to see what is left. */
export async function stub(t, { behaviour = {}, program = PROGRAM } = {}) {
  const dir = await tempDir(t, "requests-stub-"), at = name => join(dir, name);
  for (const name of ["bin", "own", "home", "tmp"]) await mkdir(at(name));
  await writeFile(at("bin/claude"), program, { mode: 0o755 });
  const behave = values => writeFile(at("own/behaviour"), JSON.stringify(values));
  await behave(behaviour);
  const one = {
    at, behave,
    env: { PATH: `${at("bin")}:/usr/local/bin:/usr/bin:/bin`, HOME: at("home"), TMPDIR: at("tmp"), CLAUDE_CONFIG_DIR: at("own"), LANG: "C.UTF-8" },
    /** What is running because of this program or of the agents that start it. */
    running: () => spawnSync("ps", ["-eo", "args"], { encoding: "utf8" }).stdout.split("\n").filter(line => line.includes(dir)),
    /** The folders that somebody has not removed. */
    left: async () => [...await readdir(at("tmp")), ...await readdir(at("home"))].filter(name => /^(requests-turn-|\.requests-)/.test(name)),
    /** Nothing is running and nothing is left. It is given a moment: what is killed takes some milliseconds to go. */
    async clean() {
      for (let i = 0; ; i++) {
        const seen = [...one.running(), ...await one.left()];
        if (!seen.length || i >= 60) return seen;
        await sleep(50);
      }
    },
  };
  return one;
}

/**
 * One of the commands of that folder, in a process group of its own as in a terminal. `unchecked` skips what check.mjs
 * measures at the beginning, which only a real program can pass.
 */
export function command(t, stub, name, args = [], { env = {}, unchecked = false } = {}) {
  const inline = `import { mock } from "node:test"; mock.module(${JSON.stringify(new URL("check.mjs", folder).href)}, { namedExports: { check: async name => ({ name, closed: true, given: [], happened: [], extra: [] }) } }); await import(${JSON.stringify(new URL(name, folder).href)});`;
  const child = spawn(process.execPath, unchecked ? ["--experimental-test-module-mocks", "--no-warnings", "--input-type=module", "-e", inline, "--", ...args] : [script(name), ...args],
    { env: { ...stub.env, ...env }, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  const ended = once(child, "close"), one = { child, text: "", ended };
  child.stdout.on("data", data => { one.text += data; });
  child.stderr.on("data", data => { one.text += data; });
  child.stdin.on("error", () => {});
  one.until = async (ready, ms = 30_000) => {
    const test = ready instanceof RegExp ? () => ready.test(one.text) : ready;
    for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (await test()) return;
    throw new Error(`It did not happen: ${ready}. It said:\n${one.text}`);
  };
  /** As Ctrl+C does: to every process of the group. */
  one.signal = (signal, whole = false) => process.kill(whole ? -child.pid : child.pid, signal);
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { child.kill("SIGTERM"); await ended; } });
  return one;
}
