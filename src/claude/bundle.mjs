import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";
import { es } from "./es.mjs";

const dist = new URL("./dist/", import.meta.url);
async function files() {
  if (!existsSync(dist)) return (await import("./build.mjs")).compile();
  return Object.fromEntries(await Promise.all(["server.cjs", "LICENSE", "sdk-LICENSE", "zod-LICENSE"]
    .map(async name => [name, await readFile(new URL(name, dist))])));
}

// Only the common files are reusable. Every new download starts a separate installation.
let cached;
export async function claudeBundle(address, company) {
  const manifest = {
    manifest_version: "0.3", name: "oiksys-" + createHash("sha256").update(address).digest("hex").slice(0, 16),
    display_name: company, version: "1.0.2", description: es.description, author: { name: "OikSys" },
    license: "AGPL-3.0-only", compatibility: { platforms: ["darwin", "win32"] }, tools_generated: true,
    server: { type: "node", entry_point: "server.cjs", mcp_config: { command: "node", args: ["${__dirname}/server.cjs"] } },
  };
  cached ??= files().catch(error => { cached = undefined; throw error; });
  return zipSync({ ...await cached, "manifest.json": strToU8(JSON.stringify(manifest)),
    "company.json": strToU8(JSON.stringify({ address, installation: randomUUID() })) }, { level: 1 });
}
