import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const manifest = {
  schema: "oiksys-modulo.v1", nombre: "cita", titulo: "Citas", descripcion: "Las citas del día.",
  tipo: "aplicacion", ruta: "/citas/", version: "1.0.0", dueno: { nombre: "Persona", correo: "persona@example.invalid" },
  capacidades: [], permisos: [], datos_propios: null, publicacion: { nivel: "general" },
  servidor: { salud: "/api/citas/salud", protegida: "/api/citas/v1/lista", timeout_s: 5 },
  acceso: { por_cliente: true, acciones: { leer: "Leer", confirmar: "Confirmar" } },
  interfaz: { menu: true, inicio: "/api/citas/v1/inicio", cliente: "/api/citas/v1/cliente", busqueda: ["confirmar"] },
};

export async function put(dir, name, value) {
  const folder = join(dir, "modules", name);
  await mkdir(folder, { recursive: true });
  const file = join(folder, "oiksys-modulo.json");
  await writeFile(file, JSON.stringify(value));
  return file;
}
