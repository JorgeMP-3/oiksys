// Tests against the OikSys simulator, with its test people (the kit's simulator/people.json).
import { configurarTransporte, leer, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { View } from "./App";
import es from "./es";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => {
  sim = await conSimulador();
});
afterAll(() => sim.cerrar());

describe("resumen-clientes against the simulator", () => {
  it("shows the clients to whoever has them", async () => {
    configurarTransporte(sim.como("ana"));
    const datos = await leer("bff.clientes");
    expect(datos.clients.length).toBeGreaterThan(0);
    const html = renderToString(<View state={{ estado: "listo", datos }} />);
    expect(html).toContain(datos.clients[0].name);
  });

  it("shows neither clients nor an empty list while it loads", () => {
    const html = renderToString(<View state={{ estado: "cargando" }} />);
    expect(html).toContain('data-slot="skeleton"');
    expect(html).not.toContain(es.none.title);
  });

  it("shows nothing without permission", async () => {
    configurarTransporte(sim.como("carla"));
    const datos = await leer("bff.clientes");
    expect(datos.clients).toEqual([]);
    expect(renderToString(<View state={{ estado: "listo", datos }} />)).toContain(es.none.title);
  });

  it("does not let a guest company in", async () => {
    configurarTransporte(sim.como("invitado"));
    const error = (await leer("bff.clientes").catch((e) => e)) as ErrorOikSys;
    expect(error.status).toBe(403);
    expect(renderToString(<View state={{ estado: "error", error }} />)).toContain(es.noAccess.title);
  });

  it("says that OikSys does not answer, and shows no zeros", async () => {
    configurarTransporte(sim.como("ana", { fallo: "identidad" }));
    const error = (await leer("bff.clientes").catch((e) => e)) as ErrorOikSys;
    expect(error.noDisponible).toBe(true);
    expect(renderToString(<View state={{ estado: "error", error }} />)).toContain(es.down.title);
  });
});
