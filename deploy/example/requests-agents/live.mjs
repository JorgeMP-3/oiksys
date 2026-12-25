// The two agents, attentive for as long as the demonstration is open: hours or days. What a person writes on the page
// starts the real program, and so does what one area asks the other.
//
//   node live.mjs --container NAME [--socket PATH] [--AREA claude|codex|off] [--AREA-model …] [--limit 20] [--errands 10]
//
// It runs where the accounts are, and joins the server that serve.mjs has open in that container; without --container, one
// on this computer. It starts nothing there: if the server is stopped or updated, it comes back to it by itself, with the
// new credentials and the same count of the day. AREA is the key of an area in the file of the company (REQUESTS_COMPANY).
import { connect } from "node:net";
import { parseArgs } from "node:util";
import { openBudget } from "./budget.mjs";
import { check } from "./check.mjs";
import { endOnSignals } from "./cut.mjs";
import { link } from "./link.mjs";
import { fingerprint, PROGRAMS } from "./programs.mjs";
import { inside, run, troupe } from "./stage.mjs";
import { ANSWERS, ASKS } from "./texts.mjs";

/** How agent.mjs ends when its program is not the one that was measured. */
const CHANGED = 3;
const text = value => ({ type: "string", ...(value && { default: value }) }), RETRY = 3_000, sleep = ms => new Promise(done => setTimeout(done, ms));
const { values: o } = parseArgs({ options: { container: text(), socket: text("/run/oiksys-requests-agents.sock"), limit: text("20"), errands: text("10"), [ASKS]: text("claude"), [ANSWERS]: text("codex"), [`${ASKS}-model`]: text(), [`${ANSWERS}-model`]: text() } });
const areas = [ASKS, ANSWERS].filter(area => o[area] !== "off"), programs = Object.fromEntries(areas.map(area => [area, o[area]])), models = Object.fromEntries(areas.map(area => [area, o[`${area}-model`]]));
const say = words => console.log(`${new Date().toLocaleTimeString("es-ES")}  ${words}`);
const budget = openBudget({ starts: Number(o.limit), errands: Number(o.errands) }), crew = troupe({ programs, models, print: line => console.log(line) });
let joined = null, ending = false;
endOnSignals(async () => { ending = true; await crew.stopAll(); joined?.leave(); });

const checked = new Map();
/** Nothing starts until this copy of the program has been seen to do nothing but the five actions. Then its mark. */
function measured(name) {
  const mark = fingerprint(name), known = checked.get(name);
  if (known?.mark === mark) return known.result;
  const result = check(name).then(({ closed, extra, happened }) => {
    if (!closed) throw new Error(`${PROGRAMS[name].label} no está cerrado (${extra.join(", ") || happened.join(", ") || "no se ha podido medir"}). No se arranca`);
    say(`${PROGRAMS[name].label}: comprobado, solo las cinco acciones.`);
    return mark;
  });
  checked.set(name, { mark, result });
  result.catch(() => checked.delete(name));
  return result;
}

/** The private way to a server that is open. */
function join() {
  if (!o.container) { const socket = connect(o.socket); return { input: socket, output: socket, leave: () => socket.destroy() }; }
  const child = run(inside(o.container, "attach.mjs", [o.socket]), { stdio: ["pipe", "pipe", "ignore"] });
  child.on("error", () => {});
  return { input: child.stdout, output: child.stdin, leave: () => { child.stdin.end(); child.kill("SIGTERM"); } };
}

async function keepOne(area, place, server) {
  while (server.open && !ending) {
    let mark;
    try { mark = await measured(programs[area]); } catch (error) { say(`${error.message}. Se vuelve a mirar en un minuto.`); await sleep(60_000); continue; }
    if (!server.open || ending) return;
    const began = Date.now();
    const code = await new Promise(ended => { server.gone.then(ended); crew.start(area, { address: place.address, credential: place.agents[area], extra: ["--checked", mark], ended }); });
    if (!server.open || ending) return;
    if (code === CHANGED) { say(`${PROGRAMS[programs[area]].label} se ha actualizado. Se comprueba otra vez antes de seguir.`); continue; }
    say(`El agente de «${area}» se ha parado. Vuelve solo.`);
    await sleep(Date.now() - began < 60_000 ? 10_000 : 1_000);
  }
}

for (let told = false; !ending;) {
  joined = join();
  const server = link(joined.input, joined.output, budget), state = { open: true, gone: server.ended };
  server.ended.then(() => { state.open = false; });
  const place = await Promise.race([server.call("where").catch(() => null), sleep(15_000).then(() => null)]);
  if (place) {
    told = false;
    say(`Dentro. Atentos: ${areas.join(" y ")}.`);
    await Promise.all(areas.map(area => keepOne(area, place, state)));
    if (!ending) { await crew.stopAll(); say("El servidor se ha ido. Vuelven en cuanto esté."); told = true; }
  } else if (!told) { say("No hay ningún servidor abierto. Se espera a que lo haya."); told = true; }
  joined.leave();
  if (!ending) await sleep(RETRY);
}
