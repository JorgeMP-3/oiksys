// What starts the server and the agents, for run.mjs and live.mjs: each one a separate process with only its own
// credential, which it receives in private, and the lines that come out, in order.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { link } from "./link.mjs";
import { PROGRAMS } from "./programs.mjs";
import { AREAS, ASKS, COMPANY, SAY } from "./texts.mjs";

const here = name => fileURLToPath(new URL(name, import.meta.url)), sleep = ms => new Promise(done => setTimeout(done, ms));
const ENDED = "ha llegado al tope de hoy", WHY = {
  starts: `su área ${ENDED}: no le quedan arranques`, writes: `su área ${ENDED}: en el servidor no le queda ninguna escritura`, errands: `su persona ${ENDED}: no le quedan encargos`,
  daily_limit: `su área ${ENDED}`, failed_twice: "su programa ha fallado dos veces. Queda para una persona", agent_off: "está apagado",
};
const noRoom = (area, back) => `La cuenta de «${AREAS[area].agent}» no tiene sitio${back ? ` hasta el ${new Date(back).toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })}` : ", y no se sabe hasta cuándo"}`;
/** The day's limit is not a fault: whoever waits stops waiting, and it is said. */
export class DayOver extends Error {}

const stopped = child => child.exitCode !== null || child.signalCode !== null;
/** Asks a process to end and makes sure that it does. */
export async function finish(child, seconds = 5) {
  if (stopped(child)) return;
  const gone = once(child, "exit"), timer = setTimeout(() => child.kill("SIGKILL"), seconds * 1000);
  child.kill("SIGTERM");
  await gone;
  clearTimeout(timer);
}
/** A script of this folder inside a container that has the repository in /srv/oiksys, joined to this one by its input and output. */
export const inside = (container, script, args) => ["incus", "exec", container, "-T", "--cwd", "/srv/oiksys", "--env", `REQUESTS_COMPANY=${COMPANY}`, "--", "node", `deploy/example/requests-agents/${script}`, ...args];
// In a group of its own, so that Ctrl+C reaches only whoever started it, which then ends the rest in order.
export const run = ([command, ...args], options) => spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], detached: true, ...options });

/** The agents of a server, and what is heard from them. `print` gets each paragraph. */
export function troupe({ programs, models = {}, print }) {
  const events = [], agents = new Map(), began = new Map();
  const show = (who, text) => print(`\n${new Date().toLocaleTimeString("es-ES")}  ${who}\n${text.split("\n").map(line => `          ${line}`.trimEnd()).join("\n")}`);
  const label = area => `${AREAS[area].agent} (${PROGRAMS[programs[area]].label})`;
  function hear(event) {
    events.push(event);
    const { area } = event;
    if (event.kind === "wake") {
      began.set(area, { at: Date.now(), event });
      show("Aviso, sin modelo", `${event.turn === "errand" ? `«${AREAS[area].agent}» tiene un encargo de ${AREAS[area].name}.` : `Algo espera a «${AREAS[area].agent}»: ${event.subject}`}\nArranca ${PROGRAMS[programs[area]].label}. A su área le quedan ${event.remaining} arranques hoy.`);
    }
    if (event.kind === "refused" && event.why === "account_limit") show("Aviso, sin modelo", `${noRoom(area, event.back)}. Lo que llegue espera. Si no había empezado, no cuenta para el día.`);
    else if (event.kind === "refused") show("Aviso, sin modelo", `Algo espera a «${AREAS[area].agent}», pero ${WHY[event.of] ?? WHY[event.why] ?? `el servidor no deja arrancar (${event.why})`}. No se arranca nada, y sigue esperando.`);
    if (event.kind === "call") show(label(area), SAY.call(event.call));
    if (event.kind === "done") { began.delete(area); show(`${label(area)} termina`, `${event.failed ? `Ha fallado: ${event.failed}` : event.text}\n[${SAY.spent(event)}]`); }
  }
  /** A turn that started and did not get to say how it ended. It has spent, and nobody knows how much. */
  function cut(area) {
    const one = began.get(area);
    if (one) hear({ ...one.event, kind: "done", text: "Se ha parado a medias.", seconds: (Date.now() - one.at) / 1000, usage: null, failed: null, model: null, cut: true });
  }
  const crew = {
    events, show, label,
    start(area, { address, credential, extra = [], ended }) {
      const child = run([process.execPath, here("agent.mjs"), "--json", "--as", area, "--program", programs[area], ...(models[area] ? ["--model", models[area]] : []), ...extra],
        { env: { ...process.env, OIKSYS_SERVER: address, OIKSYS_AGENT: credential }, stdio: ["pipe", "pipe", "inherit"] });
      createInterface({ input: child.stdout }).on("line", line => hear(JSON.parse(line)));
      child.stdin.on("error", () => {});
      child.once("close", code => { cut(area); if (agents.get(area) === child) { agents.delete(area); ended?.(code); } });
      agents.set(area, child);
    },
    running: area => agents.has(area),
    working: () => [...began.keys()],
    async stop(area) { const child = agents.get(area); agents.delete(area); if (child) { const closed = once(child, "close"); if (!stopped(child)) { await finish(child); await closed; } } },
    stopAll: () => Promise.all([...agents.keys()].map(crew.stop)),
  };
  return crew;
}

/**
 * One scene: a server of its own and its agents.
 * @param {{ programs: object, models?: object, budget: object, container?: string, print: (line: string) => void }} o
 *   budget: the one of the whole command. container: where the server of deploy/example/requests/ is installed. Without
 *   it, the stand-in.
 */
export function openStage({ programs, models, budget, container, print }) {
  const serving = run(container ? inside(container, "serve.mjs", ["--host", "0.0.0.0"]) : [process.execPath, here("serve.mjs"), "--stand-in"]);
  let errors = "", place;
  serving.stderr.on("data", data => { errors = (errors + data).slice(-1500); });
  const server = link(serving.stdout, serving.stdin, budget), over = once(serving, "close"), crew = troupe({ programs, models, print }), { events, show } = crew;
  const call = (...args) => server.call(...args).catch(error => { throw new Error(error.message === "closed" ? `el servidor se ha parado: ${errors.trim()}` : error.message); });
  const stage = {
    ...crew,
    /** The server is there. Answers where its door is and the credentials. */
    open: async () => (place = await call("where")),
    start(area, extra) { crew.start(area, { address: place.address, credential: place.agents[area], extra }); },
    threads: () => call("threads"), person: body => call("person", body),
    thread: async id => (await stage.threads()).find(row => row.id === id),
    /** What its person asks their agent for, by the same way as from the page. */
    async errand(text) {
      show(`${AREAS[ASKS].name} (actuada) a su agente`, text);
      await stage.until("el agente esté atento", () => call("awake", ASKS));
      const { refused } = await call("errand", ASKS, text);
      if (refused === "daily_limit") throw new DayOver(`«${AREAS[ASKS].agent}» no puede con el encargo: ${WHY.daily_limit}`);
      if (refused) throw new Error(`El encargo no ha entrado: ${refused}`);
    },
    /** Waits for something to be true, and says what was missing if it does not come. A server or an agent that has gone ends the wait. */
    async until(what, ready, seconds = 120) {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(250)) { const value = await ready(); if (value) return value; }
      throw new Error(`Se ha esperado demasiado a que ${what}`);
    },
    /**
     * Waits for `ready`, which needs the agent of `area`. If it is refused for lack of room today, or it cannot go on, the
     * wait ends there. `from`: which events count. `id`: the request; without it, an errand.
     */
    async expect(area, what, ready, { from = 0, id = null } = {}) {
      return stage.until(what, async () => {
        const value = await ready();
        if (value) return value;
        const mine = events.slice(from).filter(event => event.area === area), no = mine.findLast(event => event.kind === "refused" && (event.id === id || event.id === null));
        const last = mine.findLast(event => ["wake", "done", "refused"].includes(event.kind));
        if (no && last === no) {
          if (no.why === "daily_limit") throw new DayOver(`«${AREAS[area].agent}» no puede seguir: ${WHY[no.of] ?? WHY.daily_limit}. La petición sigue esperando`);
          if (no.why === "account_limit") throw new Error(noRoom(area, no.back));
          if (no.why === "failed_twice") throw new Error(`«${AREAS[area].agent}» ha fallado dos veces`);
        }
        if (!crew.running(area)) throw new Error(`«${AREAS[area].agent}» se ha apagado`);
      });
    },
    /** The turn of an agent ends. One that breaks on a request is tried again, so it does not count yet. Without room in the account, the wait ends with what is said next. */
    ended: (area, what, { from = 0, id = null } = {}) => stage.expect(area, what, () => events.slice(from).find(event => event.area === area && event.kind === "done" && event.id === id && !event.full && (!id || !event.failed)), { from, id }),
    /** Lets whoever is still working finish, so that what it spends is known. */
    async rest(seconds = 60) { for (const end = Date.now() + seconds * 1000; crew.working().length && Date.now() < end;) await sleep(250); },
    async close() {
      await crew.stopAll();
      serving.stdin.end();
      const timer = setTimeout(() => serving.kill("SIGKILL"), 10_000);
      await over;
      clearTimeout(timer);
    },
  };
  return stage;
}
