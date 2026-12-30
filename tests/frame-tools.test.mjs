// Herramientas, the gallery of the frame: what the page says from the menu's own read, and the entry
// that leads the tools group. Models only; no DOM and no build.
import test from "node:test";
import assert from "node:assert/strict";
import PAGES from "../public/_frame/v1/pages.js";
import { galleryFailure, galleryOf } from "../public/_frame/v1/tools-model.js";
import { menuFor } from "../public/_frame/v1/menu-model.js";

const answer = (tools) => ({ schema_version: "oiksys-herramientas.menu.v1", herramientas: tools });
const tool = (name, title, description = "") => ({ nombre: name, titulo: title, descripcion: description, ruta: `/m/${name}/` });

test("the gallery lists the tools of the answer by title, with their own address and nothing else", () => {
  const gallery = galleryOf(answer([tool("resumen", "Resumen de clientes", " Lo de cada cliente "), tool("informes", "Informes comerciales")]));
  assert.deepEqual(gallery, { kind: "ready", tools: [
    { title: "Informes comerciales", text: "", href: "/m/informes/" },
    { title: "Resumen de clientes", text: "Lo de cada cliente", href: "/m/resumen/" }] });
});

test("the edit link requires a positive flag and always uses the tool's menu path", () => {
  const entry = tool("lista-diseno", "Lista");
  assert.equal(galleryOf(answer([{ ...entry, edicion: true }])).tools[0].edit, "/api/herramientas/v1/lista-diseno/edicion");
  for (const allowed of [false, null, "/api/admin/handed-in"]) {
    assert.equal(galleryOf(answer([{ ...entry, edicion: allowed }])).tools[0].edit, undefined);
  }
});

test("a tool without a title or with an address that is not a tool's is left out, as in the menu", () => {
  const odd = [{ ...tool("fuera", "Fuera"), ruta: "https://example.test/m/fuera/" }, { ...tool("otra", "Otra"), ruta: "/anuncios/" },
    { ...tool("sin", "  ") }, { ...tool("arriba", "Arriba"), ruta: "/m/../auth/" }, null, tool("vale", "Vale")];
  assert.deepEqual(galleryOf(answer(odd)).tools.map((item) => item.href), ["/m/vale/"]);
});

test("no tools is a list, not a failure; any other answer is «down», never an empty gallery", () => {
  assert.deepEqual(galleryOf(answer([])), { kind: "ready", tools: [] });
  for (const value of [null, {}, { herramientas: [] }, { schema_version: "oiksys-herramientas.menu.v2", herramientas: [] }, answer("x")])
    assert.deepEqual(galleryOf(value), { kind: "down" });
});

test("why the read failed: an installation without team tools, or the BFF down", () => {
  assert.deepEqual([404, 503, undefined].map((status) => galleryFailure({ status })), ["off", "down", "down"]);
});

test("the gallery leads the tools group for the team where the installation serves tools, with or without a tool", () => {
  const matrix = { sections: [{ id: "home", label: "Inicio", status: "ready" }], roles: [{ id: "studio", access: { home: "full" } }] };
  const menu = (o) => menuFor({ matrix, user: { role: "studio" }, pages: PAGES, labels: { tools: "Galería" }, ...o }).tools;
  const entry = { id: "tools", label: "Galería", href: "/next/herramientas/", icon: "apps" };
  assert.deepEqual(menu({ gallery: true }), [entry]);
  assert.deepEqual(menu({ gallery: true, tools: [tool("informes", "Informes")] }), [entry, { id: "m:informes", label: "Informes", href: "/m/informes/", icon: "apps" }]);
  assert.deepEqual(menu({ gallery: false, tools: [tool("informes", "Informes")] }).map((item) => item.id), ["m:informes"]);
  assert.deepEqual(menu({ gallery: true, user: { role: "client", is_guest: true } }), []);
  assert.deepEqual(menuFor({ matrix, user: { role: "studio" }, gallery: true }).tools, [], "a frame without the page has no entry");
});
