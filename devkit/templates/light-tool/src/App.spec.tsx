// Tests against the OikSys simulator, with its test people (the kit's simulator/people.json).
import { configurarTransporte, leer, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { View } from "./App";
import es from "./es";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => {
  sim = await conSimulador();
});
afterAll(() => sim.cerrar());

describe("mi-herramienta against the simulator", () => {
  it("shows the clients to whoever has them", async () => {
    configurarTransporte(sim.como("ana"));
    const datos = await leer("bff.clientes");
    expect(datos.clients.length).toBeGreaterThan(0);
    const html = renderToString(<View state={{ estado: "listo", datos }} />);
    expect(html).toContain(datos.clients[0].name);
  });

  // The optional block uses the same view and remains off until the manifest declares it. The kit looks for this name:
  // what comes between brackets and "sin permiso" stay as they are.
  it("[bloque:resumen] sin permiso", async () => {
    configurarTransporte(sim.como("carla"));
    const datos = await leer("bff.clientes");
    expect(datos.clients).toEqual([]);
    expect(renderToString(<View state={{ estado: "listo", datos }} />)).toContain(es.none.title);
  });

  it("does not let a client block ask for another client", async () => {
    const relay = sim.createBlockRelay({ block: { lugar: "cliente" }, capabilities: [{ id: "ejemplo.cliente", metodo: "GET", por_cliente: true, ruta: "/api/anuncios/v1/clients/{client_id}", parametros: [] }] }, () => "cl_first", sim.url);
    const response = await relay({ v: 1, id: "test", capacidad: "ejemplo.cliente", params: { client_id: "cl_other" } });
    expect(response.code).toBe("cliente_no_permitido");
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
    const html = renderToString(<View state={{ estado: "error", error }} />);
    expect(html).toContain(`data-oiksys-marca="${es.down.marca}"`);
    // The page of OikSys changes {marca} for the name of the installation.
    const element = { dataset: { oiksysMarca: es.down.marca }, textContent: "" };
    const document = { querySelectorAll: () => [element], documentElement: {} };
    const shell = await (await fetch(`${sim.url}/_shell/v1/marca.js`)).text();
    runInNewContext(shell.replace('const marca = "OikSys"', 'const marca = "Acme"'), {
      document,
      MutationObserver: class { observe() {} },
    });
    expect(element.textContent).toBe(es.down.marca.replace("{marca}", "Acme"));
  });
});
