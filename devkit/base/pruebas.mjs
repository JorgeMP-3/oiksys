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

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// herramientas/<nombre>/ inside the kit, or a folder next to devkit/ (ejemplo/).
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(RAIZ, "..", ".."), path.resolve(RAIZ, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulador", "servidor.mjs")))
  ?? path.resolve(RAIZ, "..", "..");

export async function conSimulador({ fallo } = {}) {
  const { arrancar } = await import(pathToFileURL(path.join(DEVKIT, "simulador", "servidor.mjs")).href);
  const { createBlockRelay } = await import(pathToFileURL(path.join(DEVKIT, "simulador", "block-relay.mjs")).href);
  const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [RAIZ] });
  return {
    url: sim.url,
    createBlockRelay,
    cerrar: sim.cerrar,
    /** The @oiksys/cliente transport to read as a test person (the simulator's personas.json). */
    como: (alias, { fallo: f = fallo } = {}) => ({
      base: sim.url,
      cabeceras: { cookie: [`oiksys_sim_persona=${alias}`, f ? `oiksys_sim_fallo=${f}` : ""].filter(Boolean).join("; ") },
    }),
  };
}
