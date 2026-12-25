import { configurarTransporte, ErrorOikSys, leer } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { Clients, Figures } from "./Clientes";
import es from "./es";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => { sim = await conSimulador(); });
afterAll(() => sim.cerrar());

it("shows figures, empty responses and failures independently", async () => {
  configurarTransporte(sim.como("ana"));
  const client = (await leer("bff.clientes")).clients.find((c) => c.name.includes("Norte"))!;
  const params = { client_id: client.id, period: "last_30_days" as const };
  const [ads, crm] = await Promise.all([leer("anuncios.totales", params), leer("crm.resultados", params)]);
  const render = (a: typeof ads, c: typeof crm) => renderToString(<table><tbody><tr><Figures ads={{ estado: "listo", datos: a }} crm={{ estado: "listo", datos: c }} /></tr></tbody></table>);
  expect(render(ads, crm)).toContain(es.results);
  expect(render(ads, crm)).toContain(es.contacts);
  expect(render({ ...ads, groups: [] }, { ...crm, sources: [] }).match(new RegExp(es.noData, "g"))).toHaveLength(2);
  const error = new ErrorOikSys(503, "unavailable", "crm.resultados");
  const html = renderToString(<table><tbody><tr><Figures ads={{ estado: "listo", datos: ads }} crm={{ estado: "error", error }} /></tr></tbody></table>);
  expect(html).toContain(es.results);
  expect(html).toContain(es.unavailable);
  const denied = new ErrorOikSys(403, "forbidden", "anuncios.totales");
  const deniedHtml = renderToString(<table><tbody><tr><Figures ads={{ estado: "error", error: denied }} crm={{ estado: "listo", datos: crm }} /></tr></tbody></table>);
  expect(deniedHtml).toContain(es.unavailable);
  expect(deniedHtml).toContain(es.contacts);
});

it("shows the empty state when there are no visible clients", () => {
  expect(renderToString(<Clients clients={[]} />)).toContain(es.none.title);
});
