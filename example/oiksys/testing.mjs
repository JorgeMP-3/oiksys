// Written by the kit (./devkit preparar): do not edit by hand. Starts the OikSys simulator for a tool's tests, on a
// free port.
//
//     const sim = await startSimulator();
//     configureTransport(sim.as("carla"));   // reads go to the simulator as that test person
//     …
//     await sim.close();
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// herramientas/<name>/ inside the kit, or a folder next to devkit/ (example/).
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(ROOT, "..", ".."), path.resolve(ROOT, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulator", "server.mjs")))
  ?? path.resolve(ROOT, "..", "..");

/**
 * `folder` is the folder of the tool: this one, or a copy that a test prepares. `fault` is a fault of the simulator for
 * every person.
 */
export async function startSimulator({ fault, folder = ROOT } = {}) {
  const { start } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "server.mjs")).href);
  const { createBlockRelay } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "block-relay.mjs")).href);
  const sim = await start({ port: 0, silent: true, tools: [folder] });
  return {
    url: sim.url,
    createBlockRelay,
    close: sim.close,
    /** The @oiksys/client transport to read as a test person (the simulator's people.json). */
    as: (alias, { fault: own = fault } = {}) => ({
      base: sim.url,
      headers: { cookie: [`oiksys_sim_persona=${alias}`, own ? `oiksys_sim_fallo=${own}` : ""].filter(Boolean).join("; ") },
    }),
  };
}
