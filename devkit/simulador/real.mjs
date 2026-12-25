// Kept for tools made before the folders of the kit had English names (see servidor.mjs).
import { startReal } from "../simulator/real.mjs";

export { localRequest, personalToken } from "../simulator/real.mjs";
export async function arrancarReal({ puerto, interfacePort, manifiesto, token }) {
  const { url, close } = await startReal({ port: puerto, interfacePort, manifest: manifiesto, token });
  return { url, cerrar: close };
}
