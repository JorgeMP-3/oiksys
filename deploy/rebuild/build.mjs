// This process is disposable. Even a stylesheet can ask Tailwind to load a JavaScript plugin.
// Never run it in the collector, nor give it the expected output or the supervisor's socket.
import { copyFile, mkdir, symlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { build } from "vite";
import tailwindcss from "@tailwindcss/vite";

await mkdir("/work/tool");
process.chdir("/work/tool");
for await (const line of createInterface({ input: process.stdin })) {
  const [path, content] = JSON.parse(line);
  if (path.split("/").some(part => ["", ".", "..", "node_modules", "dist"].includes(part))) throw new Error("invalid_path");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(content, "base64"), { flag: "wx" });
}
await symlink("/app/node_modules", "node_modules");
// Use the release's build instructions. No install, package scripts, Vite or PostCSS config from the tree.
await mkdir("oiksys/ui", { recursive: true });
for (const name of ["vite.mjs", "es.mjs", "ui/vite.mjs"]) await copyFile("/app/kit/" + name, "oiksys/" + name);
const { tool } = await import("/work/tool/oiksys/vite.mjs");
await build({ configFile: false, envFile: false, css: { postcss: { plugins: [] } }, plugins: [tailwindcss(), tool()], logLevel: "silent" });
