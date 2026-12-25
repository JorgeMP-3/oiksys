// The portal reads its installation once at import. Give only this process
// the application, so the ordinary example and its catalogue stay unchanged.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @param {{ company?: "agency" | "workshop", port?: number, host?: string, dist?: string | null, desk?: "acted" | object | Function, other?: string | null }} [o]
 *   desk: who answers for the agents; "acted", the stand-ins of acted.mjs. Without it nobody does, and the page has no «Tu agente».
 *   other: the address of the same demonstration in the other company, for its guide
 */
export async function startRequests({ company = "agency", port = 4393, host = "127.0.0.1", dist = null, desk = null, other = process.env.REQUESTS_OTHER || null } = {}) {
  if (!["agency", "workshop"].includes(company)) throw new Error("Unknown example");
  const workshop = company === "workshop";
  const config = JSON.parse(await readFile(new URL(workshop ? "../../workshop/requests.json" : "agency.json", import.meta.url)));
  const dir = await mkdtemp(join(tmpdir(), "requests-"));
  const previous = process.env.OIKSYS_INSTALLATION_DIR;
  const cleanup = async () => {
    if (previous === undefined) delete process.env.OIKSYS_INSTALLATION_DIR;
    else process.env.OIKSYS_INSTALLATION_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  };
  try {
    await cp(new URL(workshop ? "../../workshop/" : "../", import.meta.url), dir, { recursive: true });
    const change = async (name, edit) => { const file = join(dir, name), own = JSON.parse(await readFile(file)); edit(own); await writeFile(file, JSON.stringify(own)); };
    const roles = [...new Set(Object.values(config.areas).map(a => a.role))];
    await change("roles.json", matrix => {
      matrix.applications = { ...matrix.applications, requests: { roles, agents: true } };
      // Second in the menu, so that on a phone it is in the bar.
      for (const role of matrix.roles) if (roles.includes(role.id) && role.menu) role.menu.splice(1, 0, "requests");
    });
    await change("site.json", site => { site.installation.applicationIcons = { ...site.installation.applicationIcons, requests: "tray" }; });
    const app = join(dir, "modules/requests");
    await mkdir(app, { recursive: true });
    await cp(new URL("oiksys-modulo.json", import.meta.url), join(app, "oiksys-modulo.json"));
    process.env.OIKSYS_INSTALLATION_DIR = dir;
    const { INSTALLATION_DIR } = await import("../../../src/installation.mjs");
    if (INSTALLATION_DIR !== dir) throw new Error("Start the requests demo in a fresh process");
    const portal = workshop ? null : await (await import("./agency-work.mjs")).agencyWork(config);
    const { createExtension } = await import("./server.mjs");
    if (desk === "acted") desk = (await import("./acted.mjs")).actedDesk;
    const extension = { ...createExtension(config, { desk, other }), ...portal };
    const startExample = workshop ? (await import("../../workshop/server.mjs")).startWorkshop
      : (await import("../server.mjs")).startExample;
    const { lead } = config.areas[config.change.from];
    const example = await startExample({ port, host, dist, extension, names: extension.names, lead, person: extension.people[lead], signIn: true, views: "si" });
    return { address: example.address, agents: extension.agents,
      async close() { try { await example.close(); } finally { await cleanup(); } } };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { PORT, HOST, REQUESTS_COMPANY, REQUESTS_DIST } = process.env;
  const demo = await startRequests({ port: Number(PORT ?? 4393), host: HOST, company: REQUESTS_COMPANY, desk: "acted", dist: REQUESTS_DIST || null });
  console.log(`Peticiones is ready: ${demo.address}/  (invented data; stop with Ctrl+C)`);
  const stop = async () => { await demo.close(); process.exit(0); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
