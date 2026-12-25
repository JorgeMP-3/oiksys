// Kept for the tools made before the folders of the kit had English names. Their tests start the simulator by this path
// and with these names; what is new uses ../simulator/server.mjs.
import { start } from "../simulator/server.mjs";

export async function arrancar({ puerto, silencioso, herramientas } = {}) {
  const { url, close } = await start({ port: puerto, silent: silencioso, tools: herramientas });
  return { url, cerrar: close };
}
