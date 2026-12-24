import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { cargarCatalogo } from "../catalogo/catalogo.mjs";
import { comprobar } from "../comprobar/comprobar.mjs";
import { DEVKIT } from "./preparar.mjs";
import { run } from "./entorno.mjs";
import { PROPOSALS } from "../installation.mjs";

export async function propose(dir, dry) {
  const lines = [];
  const result = await comprobar(dir, { informar: (line) => { lines.push(line); console.log(line); } });
  if (!result.ok) return 1;
  const manifest = JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json"), "utf8"));
  const template = JSON.parse(readFileSync(path.join(DEVKIT, "plantillas/herramienta-ligera/oiksys-modulo.json"), "utf8"));
  if (!manifest.descripcion.trim() || manifest.descripcion === template.descripcion || !manifest.dueno.nombre.trim() || !manifest.dueno.correo.trim() || manifest.dueno.nombre === template.dueno.nombre || manifest.dueno.correo === template.dueno.correo) {
    console.error("Completa la descripción y el dueño en oiksys-modulo.json; sustituye los textos de ejemplo.");
    return 1;
  }
  if (manifest.publicacion.nivel === "personal") {
    console.error("Una herramienta personal es solo para uso local. Para proponerla, elige grupo con roles o general.");
    return 1;
  }
  // Empty at the root of a repository, also when the path goes through a link.
  const prefix = run("git", ["rev-parse", "--show-prefix"], { cwd: dir });
  if (prefix.status === 0 && !prefix.stdout.trim()) {
    console.log("Esta herramienta ya tiene repositorio. Sube version en el manifiesto, prueba y abre una PR; si actualizaste el kit, ejecuta devkit preparar y vuelve a comprobar. Consulta publicar.md §4.");
    return 0;
  }
  const commit = run("git", ["-C", DEVKIT, "rev-parse", "HEAD"]);
  const kit = commit.status === 0 ? commit.stdout.trim() : "desconocida";
  const caps = cargarCatalogo().capacidades;
  const capabilities = manifest.capacidades.map((cap) => {
    const info = caps.find((item) => item.id === cap.id);
    return `- ${cap.id} v${cap.version}: ${info.permisos.join(", ") || "ninguno"}`;
  }).join("\n") || "- Ninguna";
  const body = `## Herramienta\n\n- Nombre: ${manifest.nombre}\n- Título: ${manifest.titulo}\n- Descripción: ${manifest.descripcion}\n- Dueño: ${manifest.dueno.nombre} (${manifest.dueno.correo})\n- Nivel: ${manifest.publicacion.nivel}\n- Roles: ${manifest.publicacion.roles?.join(", ") || "no aplica"}\n- Versión: ${manifest.version}\n- Versión del kit: ${kit}\n\n## Capacidades y permisos\n\n${capabilities}\n\n## Comprobación completa\n\n${lines.join("\n")}\n`;
  const title = `Nueva herramienta: ${manifest.nombre}`;
  const manual = () => console.log(`\n${body}\n` + (PROPOSALS
    ? `Guarda el texto en un archivo y ejecuta:\n  gh issue create -R ${PROPOSALS} --title "${title}" --body-file <archivo>\nO pégalo en https://github.com/${PROPOSALS}/issues/new`
    : "Envía este texto a quien administra tu OikSys."));
  if (!PROPOSALS || dry || !stdin.isTTY || !stdout.isTTY) { manual(); return 0; }
  console.log(`\n${body}`);
  const prompt = createInterface({ input: stdin, output: stdout });
  const answer = await prompt.question("¿Comprobar tu sesión y crear esta issue? Se usará la conexión a GitHub. [s/N] ");
  prompt.close();
  if (!/^s(?:i|í)?$/i.test(answer.trim())) { console.log("No se ha creado la issue."); return 0; }
  if (run("gh", ["auth", "status"]).status !== 0) {
    console.log("No se ha podido comprobar la sesión de gh. Puedes proponerla manualmente.");
    manual();
    return 0;
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "oiksys-proponer-"));
  try {
    const file = path.join(tmp, "issue.md");
    writeFileSync(file, body);
    const created = run("gh", ["issue", "create", "-R", PROPOSALS, "--title", title, "--body-file", file], { stdio: "inherit" });
    if (created.status !== 0) { console.error("No se pudo crear la issue."); return 1; }
    return 0;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
