// The standalone site has one product name and uses only the blue frame.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../../src/build.mjs";

const portal = process.argv[2];
await build(portal, { marca: "OikSys" });
// The shared builder also emits the previous shell's embedded logo and the two old wordmarks.
for (const path of ["_shell/v1/nav.json", "brand/nexo", "brand/oiksys"]) {
  await rm(join(portal, path), { recursive: true, force: true });
}
