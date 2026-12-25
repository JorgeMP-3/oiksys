// A tool published for one group, checked with the kit of before and of the change.
import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import path from "node:path";
const { comprobarManifiesto } = await import(`${process.argv[2]}/devkit/comprobar/comprobar.mjs`);
const dir = mkdtempSync(path.join(tmpdir(), "tool-"));
writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify({ schema: "oiksys-modulo.v1", nombre: "resumen", titulo: "Resumen", descripcion: "Una herramienta de prueba.", tipo: "herramienta-ligera", ruta: "/m/resumen/", version: "0.1.0", dueno: { nombre: "Ana Ejemplo", correo: "ana@example.com" }, capacidades: [], permisos: [], datos_propios: null, publicacion: { nivel: "grupo", roles: [process.argv[3] ?? "paid"] } }));
const r = comprobarManifiesto(dir); console.log(JSON.stringify(r.errores ?? r).slice(0, 300));
