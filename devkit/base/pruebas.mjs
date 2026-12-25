// Written by the kit (./devkit preparar): do not edit by hand. Starts the OikSys simulator for a tool's tests, on a
// free port.
//
//     const sim = await conSimulador();
//     configurarTransporte(sim.como("carla"));   // reads go to the simulator as that test person
//     …
//     await sim.cerrar();
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// herramientas/<name>/ inside the kit, or a folder next to devkit/ (ejemplo/).
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(ROOT, "..", ".."), path.resolve(ROOT, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulator", "server.mjs")))
  ?? path.resolve(ROOT, "..", "..");

/**
 * The names are in Spanish because the tests of a tool use them. `carpeta` is the folder of the tool: this one, or a
 * copy that a test prepares. `fallo` is a fault of the simulator for every person.
 */
export async function conSimulador({ fallo, carpeta = ROOT } = {}) {
  const { start } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "server.mjs")).href);
  const { createBlockRelay } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "block-relay.mjs")).href);
  const sim = await start({ port: 0, silent: true, tools: [carpeta] });
  return {
    url: sim.url,
    createBlockRelay,
    cerrar: sim.close,
    /** The @oiksys/cliente transport to read as a test person (the simulator's people.json). */
    como: (alias, { fallo: own = fallo } = {}) => ({
      base: sim.url,
      cabeceras: { cookie: [`oiksys_sim_persona=${alias}`, own ? `oiksys_sim_fallo=${own}` : ""].filter(Boolean).join("; ") },
    }),
  };
}
