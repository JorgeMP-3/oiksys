import { configurarTransporte, ErrorOikSys, leer } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { Clientes, Figures } from "./Clientes";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => { sim = await conSimulador(); });
afterAll(() => sim.cerrar());

it("shows figures, empty responses and failures independently", async () => {
  configurarTransporte(sim.como("ana"));
  const client = (await leer("bff.clientes")).clients.find((c) => c.name.includes("Norte"))!;
  const params = { client_id: client.id, period: "last_30_days" as const };
  const [ads, crm] = await Promise.all([leer("anuncios.totales", params), leer("crm.resultados", params)]);
  const render = (a: typeof ads, c: typeof crm) => renderToString(<table><tbody><tr><Figures ads={{ estado: "listo", datos: a }} crm={{ estado: "listo", datos: c }} /></tr></tbody></table>);
  expect(render(ads, crm)).toContain("resultados");
  expect(render(ads, crm)).toContain("contactos");
  expect(render({ ...ads, groups: [] }, { ...crm, sources: [] }).match(/Sin datos/g)).toHaveLength(2);
  const error = new ErrorOikSys(503, "unavailable", "crm.resultados");
  const html = renderToString(<table><tbody><tr><Figures ads={{ estado: "listo", datos: ads }} crm={{ estado: "error", error }} /></tr></tbody></table>);
  expect(html).toContain("resultados");
  expect(html).toContain("No disponible");
  const denied = new ErrorOikSys(403, "forbidden", "anuncios.totales");
  const deniedHtml = renderToString(<table><tbody><tr><Figures ads={{ estado: "error", error: denied }} crm={{ estado: "listo", datos: crm }} /></tr></tbody></table>);
  expect(deniedHtml).toContain("No disponible");
  expect(deniedHtml).toContain("contactos");
});

it("shows the empty state when there are no visible clients", () => {
  expect(renderToString(<Clientes clientes={[]} />)).toContain("No ves ningún cliente");
});
