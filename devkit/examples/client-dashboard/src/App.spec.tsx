import { configurarTransporte, leer, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { AdsView, ClientView, CrmView, WorkDetailView, WorkView } from "./App";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => { sim = await conSimulador(); });
afterAll(() => sim.cerrar());
const clientView = (state: Parameters<typeof ClientView>[0]["state"]) => renderToString(<ClientView state={state}>{clients => <p>{clients.map(c => c.name).join(", ")}</p>}</ClientView>);

describe("panel-cliente contra el simulador", () => {
  it("carla no ve clientes e invitado no tiene acceso", async () => {
    configurarTransporte(sim.como("carla"));
    const data = await leer("bff.clientes");
    expect(data.clients).toEqual([]);
    expect(clientView({ estado: "listo", datos: data })).toContain("No ves ningún cliente");
    configurarTransporte(sim.como("invitado"));
    const error = await leer("bff.clientes").catch(e => e) as ErrorOikSys;
    expect(clientView({ estado: "error", error })).toContain("No tienes acceso");
  });
  it("si la identidad no responde, lo dice", async () => {
    configurarTransporte(sim.como("ana", { fallo: "identidad" }));
    const error = await leer("bff.clientes").catch(e => e) as ErrorOikSys;
    expect(clientView({ estado: "error", error })).toContain("OikSys no responde");
  });
  it("el fallo del CRM solo afecta a su pestaña", async () => {
    configurarTransporte(sim.como("ana", { fallo: "crm" }));
    const client_id = (await leer("bff.clientes")).clients[0].id;
    const [ads, crm, work] = await Promise.all([leer("anuncios.totales", { client_id }), leer("crm.resultados", { client_id }).catch(e => e as ErrorOikSys), leer("plane.encargos", { client_id })]);
    expect(renderToString(<AdsView state={{ estado: "listo", datos: ads }} />)).toContain("Gasto");
    expect(renderToString(<CrmView state={{ estado: "error", error: crm }} />)).toContain("OikSys no responde");
    expect(renderToString(<WorkView client={client_id} state={{ estado: "listo", datos: work }} />)).toContain(work.results[0].name);
  });
  it("bruno ve anuncios pero no piezas de Plane", async () => {
    configurarTransporte(sim.como("bruno"));
    const client_id = (await leer("bff.clientes")).clients[0].id;
    const ads = await leer("anuncios.totales", { client_id });
    const error = await leer("plane.encargos", { client_id }).catch(e => e) as ErrorOikSys;
    expect(renderToString(<AdsView state={{ estado: "listo", datos: ads }} />)).toContain("Gasto");
    expect(renderToString(<WorkView client={client_id} state={{ estado: "error", error }} />)).toContain("No tienes acceso a Plane");
  });
  it("muestra el nombre del estado de la pieza o una raya si falta", async () => {
    configurarTransporte(sim.como("ana"));
    const client_id = (await leer("bff.clientes")).clients[0].id;
    const work_item_id = (await leer("plane.encargos", { client_id })).results[0].id;
    const detail = await leer("plane.encargo", { client_id, work_item_id });
    const empty = renderToString(<WorkDetailView state={{ estado: "listo", datos: detail }} />);
    expect(empty).toContain("Estado: <!-- -->—");
    const work = detail.work_item as Record<string, unknown>;
    const populated = { ...detail, work_item: { ...work, state: { name: "En curso", group: "started" } } };
    const html = renderToString(<WorkDetailView state={{ estado: "listo", datos: populated }} />);
    expect(html).toContain("En curso");
    expect(html).not.toContain("[object Object]");
  });
  it("separa monedas y presenta null como desconocido", async () => {
    configurarTransporte(sim.como("ana"));
    const client_id = (await leer("bff.clientes")).clients[0].id;
    const data = await leer("anuncios.totales", { client_id });
    const group = data.groups[0];
    data.groups = [{ ...group, currency: "EUR", current: { ...group.current, spend: "10", cpl: null } }, { ...group, currency: "USD", current: { ...group.current, spend: "20" } }];
    const html = renderToString(<AdsView state={{ estado: "listo", datos: data }} />);
    expect(html).toContain("EUR"); expect(html).toContain("USD"); expect(html).toContain("10"); expect(html).toContain("20"); expect(html).not.toContain(">30<"); expect(html).toContain("—");
  });
});
