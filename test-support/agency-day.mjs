// From this checkout, on the host of the invented agency or of a copy:
//   node test-support/agency-day.mjs <incus-container> /path/to/muestra
// The installed applications read both sizes from that folder. The company to look at uses the small pictures
// in the repository and the four big ones needed to decide. Neither needs a connection outside the machine.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import sample from "./agency/day.json" with { type: "json" };

export async function dayPictures(folder) {
  const pictures = {};
  for (const piece of sample.pieces) for (const { file, image } of piece.versions) {
    const read = size => readFile(folder ? join(folder, "piezas", size ? "mini" : "", file)
      : new URL("./agency/pieces/" + size + image, import.meta.url), "base64");
    pictures[image] = { small: await read("small/"), large: folder || piece.original ? await read("") : undefined };
  }
  return pictures;
}

// Each container runs just its own part, in its usual directory, with its own code. Only the sample travels
// on stdin. The second line releases the transaction. End of input without that line rolls it back.
async function participant(run) {
  const { createInterface } = await import("node:readline");
  const lines = createInterface({ input: process.stdin }), input = lines[Symbol.asyncIterator]();
  const limit = setTimeout(() => process.exit(1), 30_000);
  try {
    await run(JSON.parse((await input.next()).value), async prepared => {
      console.log(JSON.stringify(prepared));
      if ((await input.next()).value !== "commit") throw Error("Cancelled");
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally { lines.close(); clearTimeout(limit); }
}

async function install(target, folder) {
  if (!target || !folder || !/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(target)) throw Error("Usage: node test-support/agency-day.mjs <incus-container> /path/to/muestra");
  const pictures = await dayPictures(folder), children = [];
  async function prepare(app, data) {
    const portal = app === "portal", name = portal ? app : "app-" + app;
    const source = await readFile(new URL(portal ? "./agency/portal.mjs" : "./agency/applications.mjs", import.meta.url), "utf8");
    const run = portal ? "installedPortal" : `installedApplication.bind(null, "${app}")`;
    const program = `${source}\nawait (${participant})(${run});`;
    const child = spawn("incus", ["exec", target, "--", "docker", "exec", "-i", "oiksys-" + name + "-1",
      "node", "--input-type=module", "-e", program], { stdio: ["pipe", "pipe", "inherit"] });
    const closed = once(child, "close").then(([code]) => code, () => 1);
    children.push({ app, child, closed });
    child.stdin.on("error", () => {}); // The exit status also reports a broken pipe.
    const output = createInterface({ input: child.stdout });
    child.stdin.write(JSON.stringify(data) + "\n");
    for await (const line of output) return JSON.parse(line);
    throw Error("Could not prepare " + app);
  }
  try {
    const { day, lines, visits, pieces } = await prepare("portal", sample);
    const appointments = await prepare("appointments", { day, items: visits });
    const campaigns = await prepare("campaigns", { day, items: pieces, pictures });
    if (children.some(({ child }) => !child.stdin.writable)) throw Error("Lost a container");
    for (const { child } of children) child.stdin.end("commit\n");
    for (const { app, closed } of children) if (await closed !== 0) throw Error("Check " + app + " and repeat the command");
    for (const line of [...lines, ...appointments, ...campaigns]) console.log(line);
  } finally {
    for (const { child } of children) if (!child.stdin.writableEnded) child.stdin.end();
    await Promise.all(children.map(({ closed }) => closed));
  }
}

if (process.argv[1] === import.meta.filename) {
  try { await install(...process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
