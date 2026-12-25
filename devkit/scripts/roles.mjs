// Package the example IDs for a standalone kit without copying any agency rules into the checker.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const inCore = existsSync(new URL("../../deploy/example/roles.json", import.meta.url));
export const snapshot = new URL("../default-roles.json", import.meta.url);
export function defaultRoles() {
  const { roles } = JSON.parse(readFileSync(new URL("../../deploy/example/roles.json", import.meta.url), "utf8"));
  return JSON.stringify({ roles: roles.map(({ id }) => ({ id })) }, null, 2) + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!inCore) throw new Error("Run this in the OikSys repository");
  writeFileSync(snapshot, defaultRoles());
}
