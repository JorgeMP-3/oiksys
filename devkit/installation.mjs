// The OikSys this kit works for, from installation.json: its public origin and the GitHub repository that receives
// the proposals ("owner/name", or null when there is none: the kit then only prints the text to send).
// The file in the repository is an invented company. An installation gives its team a kit with its own file.
import { readFileSync } from "node:fs";

export function installation(file = process.env.OIKSYS_KIT_INSTALLATION || new URL("installation.json", import.meta.url)) {
  const { origin, proposals } = JSON.parse(readFileSync(file, "utf8"));
  if (typeof origin !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(origin)) throw new Error("installation.json: origin tiene que ser una dirección https sin ruta");
  if (proposals !== null && !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(proposals ?? "")) throw new Error("installation.json: proposals tiene que ser dueño/repositorio o null");
  return { origin, proposals };
}
export const { origin: ORIGIN, proposals: PROPOSALS } = installation();
