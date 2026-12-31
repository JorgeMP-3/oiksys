// Fixed names and templates. Source files are never imported by Node or run in vitest.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { prepare } from "/srv/kit/bin/prepare.mjs";
import { installedModules } from "/srv/kit/installation.mjs";
import { ADDRESS, KIT, NAME, WORK, folderOf, pagesShown, stateOf } from "./paths.mjs";

const seeds = ["mis-clientes-de-diseno", "material-prestado"];
export const names = ["App.tsx", "es.ts", "data.ts", "logic.ts"];
const strings = (file) => readFileSync(file, "utf8");
const { people } = JSON.parse(strings(join(KIT, "company.json")));
const ts = createRequire(join(WORK, seeds[0], "package.json"))("typescript");

function check(ok, message) { if (!ok) throw new Error(message); }
function slug(name) {
  check(typeof name === "string" && NAME.test(name) && !installedModules().reserved.has(name),
    "Use a free slug of 3-32 lowercase letters, digits or hyphens, beginning with a letter, ending in a letter or digit.");
  return name;
}
function object(value, keys) {
  check(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every(k => keys.includes(k)),
    "Allowed fields only: " + keys.join(", "));
}
function line(text, size, key) {
  check(typeof text === "string" && text.trim() && text.length <= size && !/[\p{Cc}\p{Cf}<>]/u.test(text), key + " needs one plain line up to " + size + " characters.");
  return text.trim();
}
const versionOf = name => stateOf(slug(name))?.shown.at(-1) ?? 0;
export function read(name, source = true) {
  const version = versionOf(name);
  check(version, "Unknown page. Call list_pages.");
  const dir = folderOf(name, version);
  const m = JSON.parse(strings(join(dir, "oiksys-modulo.json")));
  const links = Object.fromEntries(people.map(p => [p.alias, ADDRESS + "/m/" + name + "/?persona=" + p.alias]));
  const page = {name, version, title:m.titulo, purpose:m.descripcion, owner:m.dueno.nombre, forkOnly:seeds.includes(name), shared:Boolean(m.datos_propios), links};
  if (source) page.files = Object.fromEntries(names.filter(f => existsSync(join(dir,"src",f))).map(f => [f, strings(join(dir,"src",f))]));
  return page;
}

const asked = {
  "mis-clientes-de-diseno": "rótulos, etiquetas para carpetas, archivadores, imprimir nombres de clientes, tapa o lomo, año",
  "material-prestado": "dónde está el proyector, quién se llevó la cámara, devolver un préstamo, material pendiente o con retraso"
};
export function list() {
  return pagesShown().map(name => ({...read(name,false), askedAs:asked[name]}));
}

function validate(file, text, shared) {
  check(typeof text === "string" && Buffer.byteLength(text) <= 32768 && !text.includes("\0"), file + ": use plain source up to 32768 bytes.");
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const fault = tree.parseDiagnostics[0];
  if (fault) throw new Error(file + ":" + (1 + tree.getLineAndCharacterOfPosition(fault.start).line) + " " + ts.flattenDiagnosticMessageText(fault.messageText," "));
  check(!/(@jsx|@ts-|<reference\s|url\s*\(|sourceMappingURL|@plugin|@config|@import)/i.test(text), file + ": no compiler directives, external assets or CSS imports.");
  const imports = ["react","@oiksys/ui","@oiksys/client","lucide-react","./es","./logic","./data"];
  if (shared) imports.push("./records");
  function inspect(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) check(imports.includes(node.moduleSpecifier.text) && !node.attributes, file + ": import only " + imports.join(", "));
    }
    check(!ts.isImportEqualsDeclaration(node) && !ts.isImportTypeNode(node) && !ts.isMetaProperty(node) &&
      node.kind !== ts.SyntaxKind.ImportKeyword && !(ts.isIdentifier(node) && ["require","process","Worker","SharedWorker","eval"].includes(node.text)),
      file + ": static imports only. Use browser components and the documented hooks.");
    check(!ts.isWhileStatement(node) && !ts.isDoStatement(node) && !(ts.isForStatement(node) && !node.condition),
      file + ": use a bounded iteration over data instead of a potentially unbounded loop.");
    ts.forEachChild(node,inspect);
  }
  inspect(tree);
}

export function change(input) {
  object(input,["name","base","from","title","purpose","shared","files","edits"]);
  const name = slug(input.name);
  check(!seeds.includes(name), "Colleague's original. Use from, its base version, and a new name to make a copy.");
  const current = versionOf(name);
  check(!input.from || !current, "Copy to a free name.");
  const before = input.from !== undefined ? read(input.from) : current ? read(name) : null;
  check((before?.version ?? 0) === input.base, "Version mismatch. Read the page again and pass its version as base, or 0 for a new page.");
  if (!current) check(pagesShown().length < 20, "Trial full.");
  const shared = input.shared ?? before?.shared ?? false;
  check(typeof shared === "boolean" && (!before || shared === before.shared), "Keep the original storage mode.");
  const title = line(input.title ?? before?.title, 75, "title");
  const purpose = line(input.purpose ?? before?.purpose, 240, "purpose");
  const files = before?.files ?? {};
  if (input.files !== undefined) { object(input.files,names); Object.assign(files,input.files); }
  const edits = input.edits ?? [];
  check(Array.isArray(edits) && edits.length <= 30, "Send up to 30 edits.");
  for (const edit of edits) {
    object(edit,["file","find","replace"]);
    const {file,find,replace} = edit;
    check(names.includes(file) && typeof files[file] === "string" && typeof find === "string" && find && typeof replace === "string", "Each edit needs file, nonempty find and replace.");
    const at = files[file].indexOf(find);
    check(at >= 0 && at === files[file].lastIndexOf(find), file + ": find must match exactly once. Read again and include surrounding text.");
    files[file] = files[file].replace(find, () => replace);
  }
  check(files["App.tsx"] && files["es.ts"], "Send both App.tsx (named App) and es.ts for Spanish strings.");
  for (const [file,text] of Object.entries(files)) validate(file,text,shared);
  return {name,title,purpose,shared,files};
}

// Every attempt starts fresh, even after a failure. Only the four text fields can reach src.
export function stage(root,{name,title,purpose,shared,files}) {
  const dir = join(root,name);
  const template = join(KIT,"templates",shared ? "full-module" : "light-tool");
  cpSync(template,dir,{recursive:true});
  const src = join(dir,"src");
  rmSync(src,{recursive:true});
  mkdirSync(src);
  for (const file of ["main.tsx","index.css",...(shared ? ["records.ts"] : [])]) cpSync(join(template,"src",file),join(src,file));
  for (const [file,text] of Object.entries(files)) writeFileSync(join(src,file),text,{flag:"wx"});
  // A4 is fixed by the trial. CSS/JS build plugins cannot be supplied by a caller.
  const sheet = join(import.meta.dirname,"pages",seeds[0],"src/print.css");
  writeFileSync(join(src,"index.css"),"\n"+strings(sheet),{flag:"a"});
  const manifest = join(dir,"oiksys-modulo.json");
  const m = JSON.parse(strings(manifest));
  const all = Object.values(files).join("\n");
  const capacidades = ["bff.my-name","bff.my-team","bff.my-clients","bff.clientes"].filter(id=>all.includes(id)).map(id=>({id,version:"1"}));
  Object.assign(m,{nombre:name, titulo:title, descripcion:purpose, ruta:"/m/"+name+"/", dueno:{nombre:"Nora Vidal",correo:"nora@tejado.test"}, capacidades,
    permisos: all.includes("bff.clientes") ? ["anuncios:leer"] : []});
  if (shared) Object.assign(m.datos_propios,{alcance:"herramienta",que:purpose,datos_personales:true});
  writeFileSync(manifest,JSON.stringify(m));
  const html = join(dir,"index.html");
  writeFileSync(html,strings(html).replaceAll("mi-herramienta",name).replaceAll("Mi herramienta",() => title.replaceAll("&","&amp;").replaceAll('"',"&quot;")));
  prepare(dir);
  symlinkSync(join(WORK,seeds[Number(shared)],"node_modules"),join(dir,"node_modules"));
}
