// The portal decides and registers. This writer has no database, network, or Git key. It can only stage a
// previously checked digest and switch its link. A second check after copying binds the staged bytes to it.
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { UUID } from "../../src/roles.mjs";
import { TOOL_NAME, validateManifest } from "../../src/tools.mjs";
import { bundleDigest } from "../../src/tool-registry.mjs";
import { checkArea } from "./bundle.mjs";
import { listen } from "./socket.mjs";

const exists = file => lstat(file).catch(error => { if (error.code !== "ENOENT") throw error; });
const versionNumber = /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/;

export async function publishCopy(root, { command, id, name, version, digest, previous }) {
  if (!UUID.test(id) || !TOOL_NAME.test(name) || !versionNumber.test(version) || !/^[a-f0-9]{64}$/.test(digest)
    || !(previous === null || versionNumber.test(previous)) || ![id, name, version, digest].every(v => typeof v === "string")
    || !["prepare", "activate"].includes(command)) throw new Error("invalid_command");
  const live = join(root, name), pending = join(root, ".pending-" + id);
  const target = previous === null ? pending : live, copy = join(target, version);
  const current = async () => {
    const folder = await exists(live);
    if (previous === null ? folder : !folder?.isDirectory() || await readlink(join(live, "actual")) !== previous)
      throw new Error("tool_identity_mismatch");
  };
  await current();
  if (command === "prepare") {
    const source = join(root, ".handed-in", digest);
    if (!(await exists(source))?.isDirectory() || await bundleDigest(source) !== digest) throw new Error("review_digest_mismatch");
    const manifest = validateManifest(JSON.parse(await readFile(join(source, "oiksys-modulo.json"), "utf8")));
    if (manifest?.nombre !== name || manifest.version !== version || manifest.publicacion.nivel === "personal") throw new Error("invalid_manifest");
    await checkArea(root, name, manifest.area);
    if (previous === null && !await exists(pending)) await mkdir(pending, { mode: 0o755 });
    if (!(await exists(target))?.isDirectory()) throw new Error("invalid_tool_directory");
    if (!await exists(copy)) {
      const work = await mkdtemp(join(root, ".incoming-"));
      try {
        const dist = join(work, "dist");
        await cp(source, dist, { recursive: true });
        if (await bundleDigest(dist) !== digest) throw new Error("review_digest_mismatch");
        await rename(dist, copy);
      } finally { await rm(work, { recursive: true, force: true }); }
    }
  }
  if (!(await exists(target))?.isDirectory() || !(await exists(copy))?.isDirectory() || await bundleDigest(copy) !== digest)
    throw new Error("tool_bundle_collision");
  if (command === "activate") {
    const next = join(target, ".next");
    await rm(next, { force: true });
    await symlink(version, next);
    await current();
    await rename(next, join(target, "actual"));
    if (previous === null) await rename(pending, live);
  }
  return { ok: true };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = "/tools";
  for (const name of await readdir(root)) {
    if (/^\.incoming-[A-Za-z0-9]{6}$/.test(name)) await rm(join(root, name), { recursive: true, force: true });
  }
  // Serialize even if a portal goes away in the middle of a request and another takes its lock.
  let tail = Promise.resolve();
  await listen(createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/publish") return res.writeHead(404).end();
      let text = "";
      for await (const chunk of req.setEncoding("utf8")) {
        text += chunk;
        if (text.length > 512) throw new Error("invalid_command");
      }
      const operation = JSON.parse(text);
      const done = tail.then(() => publishCopy(root, operation));
      tail = done.catch(() => {});
      const result = await done;
      res.writeHead(200).end(JSON.stringify(result));
    } catch (error) {
      const code = /^[a-z_]+$/.test(error.message) ? error.message : "failed";
      res.writeHead(409).end(JSON.stringify({ error: code }));
    }
  }), "/run/publisher/portal.sock");
}
