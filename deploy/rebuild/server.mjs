// Networkless supervisor. No repository code is loaded here. The only shared mount holds this
// listener, owned by root and accessible to the collector's group. The compiler has neither identity.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { lstat, readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { listen } from "../herramientas/socket.mjs";
import { pageDigest } from "../herramientas/page-digest.mjs";

const unprivileged = {
  uid: 65534, gid: 65534, stdio: ["pipe", "ignore", "ignore"],
  env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/work", TMPDIR: "/work", GOMAXPROCS: "2", RAYON_NUM_THREADS: "2" },
};

// Docker's init reaps orphans. Even a detached child must be gone before inspecting files or
// taking another request. On timeout, survivors or a failed cleanup, discard the entire namespace.
async function alone() {
  for (let i = 0; i < 10; i++) {
    if (!(await readdir("/proc")).some(name => /^\d+$/.test(name) && name !== "1" && Number(name) !== process.pid)) return;
    await wait(50);
  }
  process.exit(1);
}

async function result(dir, files = new Map(), prefix = "", budget = { left: 40_000_000 }) {
  if (!(await lstat(dir)).isDirectory()) throw new Error("invalid_output");
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name, relative = prefix + entry.name;
    if (entry.name === ".vite" && entry.isDirectory()) continue;
    if (entry.isDirectory()) await result(path, files, relative + "/", budget);
    else {
      const stat = await lstat(path);
      if (!stat.isFile() || stat.size > 5_000_000 || (budget.left -= stat.size) < 0 || files.size >= 2000) throw new Error("invalid_output");
      files.set(relative, await readFile(path));
    }
  }
  return files;
}

// /draft returns no HTML, paths or additional assets. The portal places the two bundles
// in the authenticated document, behind the same guard, without public asset URLs.
async function bundles() {
  const files = await result("/work/tool/dist");
  const one = suffix => {
    const entries = [...files].filter(([name]) => name.startsWith("assets/") && name.endsWith(suffix));
    if (entries.length !== 1) throw new Error("invalid_output");
    return entries[0][1].toString("utf8");
  };
  if (files.size !== 3 || !files.has("index.html")) throw new Error("invalid_output");
  const script = one(".js"), style = one(".css");
  if (/<\/(script|style)|<!--|\r|\0/i.test(script + style) || Buffer.byteLength(script + style) > 1_000_000) throw new Error("invalid_output");
  // A file inlined by Vite would not count as a fourth file. Draft CSS needs no assets.
  // The trusted portal adds its own font only after this check.
  if (/data:|(?:url|image-set)\s*\(/i.test(style))
    return JSON.stringify({ error: "Use the built-in page styles without images or other CSS assets." });
  return JSON.stringify({ script, style });
}

// CPU of the whole cgroup, including Vite's helpers. A host under load can take much longer
// than the job itself. The wall deadline also covers a stalled pipe or an unavailable counter.
async function cpu() {
  try {
    const stat = await readFile("/sys/fs/cgroup/cpu.stat", "utf8");
    return Number(/^usage_usec (\d+)$/m.exec(stat)?.[1]) / 1e6;
  } catch { return NaN; }
}

async function run(input, draft) {
  const job = spawn(process.execPath, ["deploy/rebuild/build.mjs", ...(draft ? ["draft"] : [])], unprivileged);
  job.stdin.on("error", () => {}); // The build may refuse the first file.
  input.pipe(job.stdin);
  const [code] = await once(job, "exit");
  await alone();
  if (draft && code === 2) {
    const file = "/work/diagnostic", stat = await lstat(file);
    if (stat.isFile() && stat.size <= 6000) return JSON.stringify({ error: await readFile(file, "utf8") });
  }
  if (code !== 0) return "failed";
  try { return draft ? await bundles() : pageDigest(await result("/work/tool/dist")); }
  catch { return "failed"; }
}

let busy = false;
await listen(createServer(async (req, res) => {
  const draft = req.url === "/draft";
  if (req.method !== "POST" || (!draft && req.url !== "/build") || busy) return res.writeHead(503).end();
  busy = true;
  // A cut in the input would otherwise keep the compiler waiting for more lines until the deadline.
  req.on("close", () => { if (!req.complete) process.exit(1); });
  const timer = setTimeout(() => process.exit(1), draft ? 240_000 : 35_000);
  const start = draft && await cpu();
  const monitor = draft && setInterval(async () => {
    if (await cpu() - start > 60) res.writeHead(422).end("cpu", () => process.exit(1));
  }, 1000);
  try {
    const digest = await run(req, draft);
    const cleanup = spawn(process.execPath, ["deploy/rebuild/clean.mjs"], unprivileged);
    if ((await once(cleanup, "exit"))[0] !== 0) process.exit(1);
    res.end(digest);
    busy = false;
    clearTimeout(timer);
    clearInterval(monitor);
  } catch { process.exit(1); }
}), "/run/rebuild/build.sock", 0o660);
