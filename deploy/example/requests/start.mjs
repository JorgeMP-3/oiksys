// The portal reads its installation once at import. Give only this process
// the application, so the ordinary example and its catalogue stay unchanged.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function startRequests({ port = 4393, host = "127.0.0.1", dist = null } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "requests-"));
  const previous = process.env.OIKSYS_INSTALLATION_DIR;
  const cleanup = async () => {
    if (previous === undefined) delete process.env.OIKSYS_INSTALLATION_DIR;
    else process.env.OIKSYS_INSTALLATION_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  };
  try {
    await cp(new URL("../", import.meta.url), dir, { recursive: true });
    const file = join(dir, "roles.json"), matrix = JSON.parse(await readFile(file));
    matrix.applications = { requests: { roles: ["studio", "paid", "accounts"], agents: true } };
    await writeFile(file, JSON.stringify(matrix));
    const app = join(dir, "modules/requests");
    await mkdir(app, { recursive: true });
    await cp(new URL("oiksys-modulo.json", import.meta.url), join(app, "oiksys-modulo.json"));
    process.env.OIKSYS_INSTALLATION_DIR = dir;
    const { INSTALLATION_DIR } = await import("../../../src/installation.mjs");
    if (INSTALLATION_DIR !== dir) throw new Error("Start the requests demo in a fresh process");
    const { startExample } = await import("../server.mjs");
    const { createExtension } = await import("./server.mjs");
    const extension = createExtension();
    const portal = await startExample({ port, host, dist, extension, names: extension.names,
      person: extension.people.video, signIn: true, frame: "defecto", views: "si" });
    return { address: portal.address, agents: extension.agents,
      async close() { try { await portal.close(); } finally { await cleanup(); } } };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const demo = await startRequests({ port: Number(process.env.PORT ?? 4393), host: process.env.HOST });
  console.log(`Peticiones: ${demo.address}/`);
  const stop = async () => { await demo.close(); process.exit(0); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
