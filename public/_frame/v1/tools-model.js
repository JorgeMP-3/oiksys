// OikSys frame v1 · Tools, the gallery: what the page says from GET /api/herramientas/v1
// (oiksys-herramientas.menu.v1), the same read as the menu. It lists the published team tools this person may use;
// the BFF decides which, and each tool still reads with the viewer's permissions. No DOM here.
import { TOOL_ROUTE } from "./menu-model.js";

const text = (value) => (typeof value === "string" ? value.trim() : "");

/**
 * @param {object} value  the answer of /api/herramientas/v1
 * @returns {{ kind: "down" } | { kind: "ready", tools: { title: string, text: string, href: string, edit?: string }[] }}
 *   tools by title; one without a valid address or a title is left out, as in the menu. An empty list is «none yet».
 */
export function galleryOf(value) {
  if (value?.schema_version !== "oiksys-herramientas.menu.v1" || !Array.isArray(value.herramientas)) return { kind: "down" };
  const tools = value.herramientas
    .filter((tool) => typeof tool?.ruta === "string" && TOOL_ROUTE.test(tool.ruta) && text(tool.titulo))
    .map((tool) => ({ title: text(tool.titulo), text: text(tool.descripcion), href: tool.ruta,
      ...(tool.edicion === true && { edit: `/api/herramientas/v1/${tool.ruta.split("/")[2]}/edicion` }) }))
    .sort((a, b) => a.title.localeCompare(b.title, "es"));
  return { kind: "ready", tools };
}

/** Why the list could not be read: "off" (the installation serves no team tools) or "down". */
export const galleryFailure = (error) => (error?.status === 404 ? "off" : "down");
