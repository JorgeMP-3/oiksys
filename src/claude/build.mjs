// In the release image build, or in memory for a checkout. Only the SDK's stdio transport, schemas and Zod go with the bridge.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export async function compile() {
  const { outputFiles, metafile } = await build({ absWorkingDir: here, entryPoints: ["bridge.mjs"], bundle: true,
    platform: "node", target: "node18", format: "cjs", write: false, metafile: true });
  const result = { "server.cjs": outputFiles[0].contents, "LICENSE": await readFile(join(here, "../../LICENSE")) };
  for (const file of Object.keys(metafile.inputs)) {
    if (!file.includes("node_modules/")) continue;
    const root = file.match(/^.*node_modules\/(zod|@modelcontextprotocol\/sdk)\//);
    if (!root) throw new Error("Missing licence for " + file);
    result[root[1].split("/").at(-1) + "-LICENSE"] ??= await readFile(join(here, root[0], "LICENSE"));
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(join(here, "dist"), { recursive: true });
  for (const [file, bytes] of Object.entries(await compile())) await writeFile(join(here, "dist", file), bytes);
}
