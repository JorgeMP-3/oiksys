// Hand in the file from another person's kit. Never open its instructions, install packages, run checks that
// invoke a program in its folder, build, or load its code. The only executables used to upload belong to the kit's host.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkBuild, checkManifest, checkSecrets } from "../check/check.mjs";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { ADMINISTRATOR, REPOSITORIES } from "../installation.mjs";
import { keep, kept } from "./hand-in.mjs";
import { sourceFile, withHome, withPeople } from "./pack.mjs";
import { oiksysDifferences } from "./prepare.mjs";
import { upload } from "./propose.mjs";
import { readZip } from "./zip.mjs";
import es from "./es.mjs";

const valid = (ok) => { if (!ok) throw new Error("invalid_tool"); };
const safePart = (part) => part && part !== "." && !/[. ]$|[\\<>:"|?*\x00-\x1f\x7f]|\p{Cf}/u.test(part)
  && Buffer.byteLength(part) <= 200 && !/^(?:node_modules|\.git|(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?)$/i.test(part);
const asset = (parts) => parts[0] === "dist" && parts.every((part) => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(part))
  && /\.(?:html|js|css|svg|png|webp|jpe?g|gif|ico|woff2|json|txt)$/i.test(parts.at(-1));

function unpack(file, copy) {
  const paths = new Map(), files = [];
  let root, note;
  for (const [name, content] of readZip(file)) {
    const [folder, ...parts] = name.split("/"), relative = parts.join("/");
    root ??= folder;
    valid(/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(root) && folder === root && parts.length && parts.every(safePart)
      && Buffer.byteLength(relative) <= 1000);
    // Count directories too, and refuse collisions even on case-insensitive or Unicode-normalising file systems.
    let prefix = "";
    for (const part of parts) {
      prefix += part;
      const key = prefix.normalize("NFC").toLowerCase();
      valid(!paths.has(key) || (paths.get(key) === prefix && prefix !== relative));
      paths.set(key, prefix);
      valid(paths.size <= 2000);
      prefix += "/";
    }
    if (relative === "PROPUESTA.md") { note = content.toString("utf8"); continue; }
    valid(sourceFile(relative) || asset(parts));
    const target = path.join(copy, ...parts);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content, { flag: "wx", mode: 0o600 });
    files.push(relative);
  }
  const header = note?.match(/^<!-- oiksys-transfer-v1 ([0-9a-f-]{36}) ([0-9a-f]{40}) -->\n/);
  valid(header && files.includes("index.html") && files.includes("package.json") && files.includes("pnpm-lock.yaml"));
  const { errors, manifest } = checkManifest(copy);
  valid(!errors.length && manifest.nombre === root && manifest.tipo === "herramienta-ligera" && manifest.publicacion.nivel !== "personal");
  const { capabilities } = loadCatalogue();
  valid(manifest.capacidades.every((item) => capabilities.some((cap) => cap.id === item.id && cap.tipo === "lectura")));
  valid(!oiksysDifferences(copy).length && !checkSecrets(copy).errors.length && !checkBuild(copy, manifest).errors.length);
  valid(!withHome(copy, files).length && !withPeople(copy, files, [manifest.dueno.correo, ADMINISTRATOR?.mail]).length);
  return { files, manifest, reference: header[1], expected: header[2] };
}

export async function forward(file, approved) {
  if (!REPOSITORIES) { console.error(es.noRepositories); return 1; }
  const temp = mkdtempSync(path.join(os.tmpdir(), "oiksys-forward-"));
  const copy = path.join(temp, "copy"), staging = path.join(temp, "staging.git");
  try {
    let checked;
    try { checked = unpack(file, copy); }
    catch { console.error(es.invalidArchive); return 1; }
    const { files, manifest, reference, expected } = checked;
    const tree = kept(manifest, keep(manifest, copy, files, staging), staging);
    if (tree !== expected) { console.error(es.invalidArchive); return 1; }
    const code = createHash("sha256").update([REPOSITORIES, reference, tree].join("/")).digest("hex").slice(0, 12);
    if (!approved) {
      console.log(es.goesUp(manifest, REPOSITORIES, files.filter((name) => !/^(oiksys|dist)\//.test(name)), []));
      console.log(es.askSender(manifest, code));
      return 0;
    }
    if (approved !== code) { console.error(es.archiveChanged); return 1; }
    return await upload(copy, manifest, tree, { reference, staging });
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
