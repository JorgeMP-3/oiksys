// A copy can be incomplete. Only the identity, the read-only scope and what might leave the computer matter here.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { checkSecrets } from "../check/check.mjs";
import { ADMINISTRATOR, installedModules, REPOSITORIES } from "../installation.mjs";
import { handIn, keep, kept, savedFiles } from "./hand-in.mjs";
import { packed, withHome, withPeople } from "./pack.mjs";
import { oiksysFiles } from "./prepare.mjs";
import es from "./es.mjs";

const stop = (message) => { console.error(message); return 1; };

export async function save(dir, approved) {
  if (!REPOSITORIES) return stop(es.noRepositories);
  const { errors } = checkSecrets(dir);
  if (errors.length) return stop(errors.join("\n"));
  const { files, left } = packed(dir);
  const temp = mkdtempSync(path.join(os.tmpdir(), "oiksys-save-"));
  const copy = path.join(temp, "copy"), draft = path.join(temp, "draft.git");
  try {
    // Check and stage the same bytes, even while the editor is writing.
    for (const file of files) {
      mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
      writeFileSync(path.join(copy, file), readFileSync(path.join(dir, file)));
    }
    const secrets = checkSecrets(copy).errors;
    if (secrets.length) return stop(secrets.join("\n"));
    let manifest;
    try { manifest = JSON.parse(readFileSync(path.join(copy, "oiksys-modulo.json"))); }
    catch { return stop(es.draftManifest); }
    const name = manifest?.nombre;
    if (typeof name !== "string" || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(name) || installedModules().reserved.has(name)) return stop(es.draftManifest);
    const { capabilities } = loadCatalogue();
    if (manifest.tipo !== "herramienta-ligera" || !Array.isArray(manifest.capacidades)
      || manifest.capacidades.some((item) => !capabilities.some((cap) => cap.id === item?.id && cap.tipo === "lectura"))) return stop(es.draftOnlyReads);
    const personal = withHome(copy, files);
    if (personal.length) return stop(es.homeInside(personal));
    const people = withPeople(copy, files, [manifest.dueno?.correo, ADMINISTRATOR?.mail]);
    if (people.length) return stop(es.peopleInside(people));

    const tree = kept(manifest, keep(manifest, copy, files, draft), draft);
    const code = createHash("sha256").update(REPOSITORIES + "/" + tree).digest("hex").slice(0, 12);
    if (approved && approved !== code) return stop(es.draftChanged);
    const previous = savedFiles(dir, name, REPOSITORIES);
    if (!approved && files.some((file) => !previous.has(file))) {
      // Only group unchanged kit files. Anything added or edited there must be visible too.
      const kit = oiksysFiles(undefined, { wanted: manifest.capacidades });
      const visible = files.filter((file) => !file.startsWith("oiksys/") || !kit[path.normalize(file.slice(7))]?.equals(readFileSync(path.join(copy, file))));
      console.log(es.draftList(`${REPOSITORIES}/${name}`, visible, left, code));
      return 0;
    }
    await handIn(dir, { nombre: name, titulo: name }, tree, { address: REPOSITORIES, draft });
    console.log(es.saved);
    return 0;
  } catch (error) {
    if (!Object.hasOwn(es.handInFailed, error.code)) throw error;
    return stop(`${es.handInFailed[error.code](error.detail)}\n${es.notSaved}`);
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
