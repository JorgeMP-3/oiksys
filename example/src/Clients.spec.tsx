import { configureTransport, OikSysError, readCapability } from "@oiksys/client";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startSimulator } from "../oiksys/testing.mjs";
import { Clients, Figures } from "./Clients";
import es from "./es";

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => { sim = await startSimulator(); });
afterAll(() => sim.close());

it("shows figures, empty responses and failures independently", async () => {
  configureTransport(sim.as("ana"));
  const client = (await readCapability("bff.clientes")).clients.find((c) => c.name.includes("Norte"))!;
  const params = { client_id: client.id, period: "last_30_days" as const };
  const [ads, crm] = await Promise.all([readCapability("anuncios.totales", params), readCapability("crm.resultados", params)]);
  const render = (a: typeof ads, c: typeof crm) => renderToString(<table><tbody><tr><Figures ads={{ status: "ready", data: a }} crm={{ status: "ready", data: c }} /></tr></tbody></table>);
  expect(render(ads, crm)).toContain(es.results);
  expect(render(ads, crm)).toContain(es.contacts);
  expect(render({ ...ads, groups: [] }, { ...crm, sources: [] }).match(new RegExp(es.noData, "g"))).toHaveLength(2);
  const error = new OikSysError(503, "unavailable", "crm.resultados");
  const html = renderToString(<table><tbody><tr><Figures ads={{ status: "ready", data: ads }} crm={{ status: "error", error }} /></tr></tbody></table>);
  expect(html).toContain(es.results);
  expect(html).toContain(es.unavailable);
  const denied = new OikSysError(403, "forbidden", "anuncios.totales");
  const deniedHtml = renderToString(<table><tbody><tr><Figures ads={{ status: "error", error: denied }} crm={{ status: "ready", data: crm }} /></tr></tbody></table>);
  expect(deniedHtml).toContain(es.unavailable);
  expect(deniedHtml).toContain(es.contacts);
});

it("shows the empty state when there are no visible clients", () => {
  expect(renderToString(<Clients clients={[]} />)).toContain(es.none.title);
});
