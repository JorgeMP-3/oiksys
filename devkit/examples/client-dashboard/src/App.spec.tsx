import { configureTransport, readCapability, type OikSysError } from "@oiksys/client";
import { ToolBoundary } from "@oiksys/ui";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSimulator } from "../oiksys/testing.mjs";
import { AdsView, ClientView, CrmView, WorkDetailView, WorkView } from "./App";
import es from "./es";

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => { sim = await startSimulator(); });
afterAll(() => sim.close());
const clientView = (state: Parameters<typeof ClientView>[0]["state"]) => renderToString(<ClientView state={state}>{clients => <p>{clients.map(c => c.name).join(", ")}</p>}</ClientView>);

describe("panel-cliente against the simulator", () => {
  it("carla sees no clients and a guest has no access", async () => {
    configureTransport(sim.as("carla"));
    const data = await readCapability("bff.clientes");
    expect(data.clients).toEqual([]);
    expect(clientView({ status: "ready", data: data })).toContain(es.noClients.title);
    configureTransport(sim.as("invitado"));
    const error = await readCapability("bff.clientes").catch(e => e) as OikSysError;
    expect(clientView({ status: "error", error })).toContain(es.noAccess.title);
  });
  // Without a browser React does not call the boundary by itself: this gives it the state React would.
  it("says that it could not be shown, with a way to try again, when a screen fails", () => {
    const boundary = new ToolBoundary({ children: <p>the tool</p> });
    expect(renderToString(boundary.render())).toContain("the tool");
    boundary.state = ToolBoundary.getDerivedStateFromError();
    const html = renderToString(boundary.render());
    expect(html).toContain("No se ha podido mostrar"); expect(html).toContain("Reintentar"); expect(html).not.toContain("the tool");
  });
  it("says when the identity does not answer", async () => {
    configureTransport(sim.as("ana", { fault: "identidad" }));
    const error = await readCapability("bff.clientes").catch(e => e) as OikSysError;
    expect(clientView({ status: "error", error })).toContain(es.down.title);
  });
  it("a failure of the CRM only affects its tab", async () => {
    configureTransport(sim.as("ana", { fault: "crm" }));
    const client_id = (await readCapability("bff.clientes")).clients[0].id;
    const [ads, crm, work] = await Promise.all([readCapability("anuncios.totales", { client_id }), readCapability("crm.resultados", { client_id }).catch(e => e as OikSysError), readCapability("plane.encargos", { client_id })]);
    expect(renderToString(<AdsView state={{ status: "ready", data: ads }} />)).toContain(es.ads.spend);
    expect(renderToString(<CrmView state={{ status: "error", error: crm }} />)).toContain(es.down.title);
    expect(renderToString(<WorkView client={client_id} state={{ status: "ready", data: work }} />)).toContain(work.results[0].name);
  });
  it("bruno sees ads but no work of Plane", async () => {
    configureTransport(sim.as("bruno"));
    const client_id = (await readCapability("bff.clientes")).clients[0].id;
    const ads = await readCapability("anuncios.totales", { client_id });
    const error = await readCapability("plane.encargos", { client_id }).catch(e => e) as OikSysError;
    expect(renderToString(<AdsView state={{ status: "ready", data: ads }} />)).toContain(es.ads.spend);
    expect(renderToString(<WorkView client={client_id} state={{ status: "error", error }} />)).toContain(es.noAccess.plane);
  });
  it("shows the name of the state of a work item, or a dash without one", async () => {
    configureTransport(sim.as("ana"));
    const client_id = (await readCapability("bff.clientes")).clients[0].id;
    const work_item_id = (await readCapability("plane.encargos", { client_id })).results[0].id;
    const detail = await readCapability("plane.encargo", { client_id, work_item_id });
    const empty = renderToString(<WorkDetailView state={{ status: "ready", data: detail }} />);
    expect(empty).toContain(`${es.work.state}<!-- -->: <!-- -->—`);
    const work = detail.work_item as Record<string, unknown>;
    const populated = { ...detail, work_item: { ...work, state: { name: "En curso", group: "started" } } };
    const html = renderToString(<WorkDetailView state={{ status: "ready", data: populated }} />);
    expect(html).toContain("En curso");
    expect(html).not.toContain("[object Object]");
  });
  it("keeps currencies apart and shows null as unknown", async () => {
    configureTransport(sim.as("ana"));
    const client_id = (await readCapability("bff.clientes")).clients[0].id;
    const data = await readCapability("anuncios.totales", { client_id });
    const group = data.groups[0];
    data.groups = [{ ...group, currency: "EUR", current: { ...group.current, spend: "10", cpl: null } }, { ...group, currency: "USD", current: { ...group.current, spend: "20" } }];
    const html = renderToString(<AdsView state={{ status: "ready", data: data }} />);
    expect(html).toContain("EUR"); expect(html).toContain("USD"); expect(html).toContain("10"); expect(html).toContain("20"); expect(html).not.toContain(">30<"); expect(html).toContain("—");
  });
});
