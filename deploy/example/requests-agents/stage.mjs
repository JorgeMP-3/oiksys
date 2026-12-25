// What run.mjs needs for one scene: a server of its own and the agents, each a separate process with only its own
// credential, and the lines that come out, in order.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { PROGRAMS } from "./programs.mjs";
import { AREAS, SAY } from "./texts.mjs";

const here = name => fileURLToPath(new URL(name, import.meta.url));
const REFUSED = { daily_limit: "su área ha llegado al tope de hoy. No se arranca nada y la petición sigue esperando", failed_twice: "su programa ha fallado dos veces. Queda para una persona" };

/**
 * @param {{ programs: { video: string, paid: string }, models?: object, limit: number, container?: string, print: (line: string) => void }} o
 *   container: where the server of deploy/example/requests/ is installed. Without it, the stand-in.
 */
export async function openStage({ programs, models = {}, limit, container, print }) {
  const args = ["--limit", String(limit)], node = process.execPath;
  const [command, ...rest] = container
    ? ["incus", "exec", container, "-T", "--cwd", "/srv/oiksys", "--", "node", "deploy/example/requests-agents/serve.mjs", "--host", "0.0.0.0", ...args]
    : [node, here("serve.mjs"), "--stand-in", ...args];
  let errors = "", n = 0, closing = false;
  const serving = spawn(command, rest, { stdio: ["pipe", "pipe", "pipe"] }), waiting = new Map(), events = [], agents = new Map();
  serving.stderr.on("data", data => { errors = (errors + data).slice(-1500); });
  serving.stdin.on("error", () => {});
  const ended = once(serving, "exit").then(() => { if (!closing) for (const { fail } of waiting.values()) fail(new Error(`The server stopped: ${errors.trim()}`)); });
  const reply = key => new Promise((done, fail) => waiting.set(key, { done, fail }));
  const first = reply("first");
  createInterface({ input: serving.stdout }).on("line", line => {
    let data;
    try { data = JSON.parse(line); } catch { return; }
    const { done, fail } = waiting.get(data.n ?? "first") ?? {};
    waiting.delete(data.n ?? "first");
    if (data.error) fail?.(new Error(data.error)); else done?.(data.n ? data.result : data);
  });
  const ask = body => { const answer = reply(++n); serving.stdin.write(`${JSON.stringify({ n, ...body })}\n`); return answer; };
  const { address, agents: credentials } = await first;

  const show = (who, text) => print(`\n${new Date().toLocaleTimeString("es-ES")}  ${who}\n${text.split("\n").map(line => `          ${line}`.trimEnd()).join("\n")}`);
  const label = area => `${AREAS[area].agent} (${PROGRAMS[programs[area]].label})`;
  function hear(event) {
    events.push(event);
    const { area } = event;
    if (event.kind === "wake") show("Aviso, sin modelo", `Algo espera a «${AREAS[area].agent}»: ${event.subject}\nArranca ${PROGRAMS[programs[area]].label}. A su área le quedan ${event.remaining} arranques hoy.`);
    if (event.kind === "refused") show("Aviso, sin modelo", `Algo espera a «${AREAS[area].agent}», pero ${REFUSED[event.why] ?? `el servidor no deja arrancar (${event.why})`}.`);
    if (event.kind === "call") show(label(area), SAY.call(event.call));
    if (event.kind === "done") show(`${label(area)} termina`, `${event.failed ? `Ha fallado: ${event.failed}` : event.text}\n[${SAY.spent(event)}]`);
  }
  const stage = {
    address, credentials, events, show, label, threads: () => ask({ threads: true }), person: body => ask({ person: body }),
    thread: async id => (await stage.threads()).find(row => row.id === id),
    start(area, extra = []) {
      const child = spawn(node, [here("agent.mjs"), "--json", "--as", area, "--program", programs[area], ...(models[area] ? ["--model", models[area]] : []), ...extra],
        { env: { ...process.env, OIKSYS_SERVER: address, OIKSYS_AGENT: credentials[area] }, stdio: ["pipe", "pipe", "inherit"] });
      createInterface({ input: child.stdout }).on("line", line => hear(JSON.parse(line)));
      agents.set(area, child);
    },
    errand(text) { show(`${AREAS.video.name} (actuada) a su agente`, text); agents.get("video").stdin.write(`${JSON.stringify(text)}\n`); },
    async stop(area) { const child = agents.get(area); agents.delete(area); if (child && child.exitCode === null) { child.kill("SIGTERM"); await once(child, "exit"); } },
    /** Waits for something to be true, and says what was missing if it does not come. */
    async until(what, ready, seconds = 120) {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise(done => setTimeout(done, 250))) { const value = await ready(); if (value) return value; }
      throw new Error(`Se ha esperado demasiado a que ${what}`);
    },
    /** The next event of an agent after now, or one that already came if `from` says since when. */
    event: (area, kind, { from = 0, id } = {}) => events.slice(from).find(event => event.area === area && event.kind === kind && (!id || event.id === id)),
    async close() { closing = true; await Promise.all([...agents.keys()].map(stage.stop)); serving.stdin.end(); await ended; },
  };
  return stage;
}
