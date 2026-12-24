// Tests against the OikSys simulator, with its test people (the kit's simulador/personas.json).
import { configurarTransporte, leer, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { Vista } from "./App";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => {
  sim = await conSimulador();
});
afterAll(() => sim.cerrar());

describe("mi-herramienta contra el simulador", () => {
  it("quien tiene clientes los ve", async () => {
    configurarTransporte(sim.como("ana"));
    const datos = await leer("bff.clientes");
    expect(datos.clients.length).toBeGreaterThan(0);
    const html = renderToString(<Vista estado={{ estado: "listo", datos }} />);
    expect(html).toContain(datos.clients[0].name);
  });

  // The optional Inicio block uses the same view and remains off until declared in the manifest.
  it("[bloque:resumen] sin permiso", async () => {
    configurarTransporte(sim.como("carla"));
    const datos = await leer("bff.clientes");
    expect(datos.clients).toEqual([]);
    expect(renderToString(<Vista estado={{ estado: "listo", datos }} />)).toContain("No ves ningún cliente");
  });

  it("un bloque de cliente no puede pedir otro cliente", async () => {
    const relay = sim.createBlockRelay({ block: { lugar: "cliente" }, capabilities: [{ id: "ejemplo.cliente", metodo: "GET", por_cliente: true, ruta: "/api/anuncios/v1/clients/{client_id}", parametros: [] }] }, () => "cl_primero", sim.url);
    const response = await relay({ v: 1, id: "prueba", capacidad: "ejemplo.cliente", params: { client_id: "cl_otro" } });
    expect(response.code).toBe("cliente_no_permitido");
  });

  it("sin permiso no se ve nada", async () => {
    configurarTransporte(sim.como("carla"));
    const datos = await leer("bff.clientes");
    expect(datos.clients).toEqual([]);
    expect(renderToString(<Vista estado={{ estado: "listo", datos }} />)).toContain("No ves ningún cliente");
  });

  it("a una empresa invitada OikSys no le deja entrar", async () => {
    configurarTransporte(sim.como("invitado"));
    const error = (await leer("bff.clientes").catch((e) => e)) as ErrorOikSys;
    expect(error.status).toBe(403);
    expect(renderToString(<Vista estado={{ estado: "error", error }} />)).toContain("No tienes acceso");
  });

  it("si OikSys no responde, lo dice y no enseña ceros", async () => {
    configurarTransporte(sim.como("ana", { fallo: "identidad" }));
    const error = (await leer("bff.clientes").catch((e) => e)) as ErrorOikSys;
    expect(error.noDisponible).toBe(true);
    const html = renderToString(<Vista estado={{ estado: "error", error }} />);
    expect(html).toContain('data-oiksys-marca="{marca} no responde ahora"');
    const template = html.match(/data-oiksys-marca="([^"]+)"/)?.[1];
    const element = { dataset: { oiksysMarca: template }, textContent: "" };
    const document = { querySelectorAll: () => [element], documentElement: {} };
    const shell = await (await fetch(`${sim.url}/_shell/v1/marca.js`)).text();
    runInNewContext(shell.replace('const marca = "OikSys"', 'const marca = "Acme"'), {
      document,
      MutationObserver: class { observe() {} },
    });
    expect(element.textContent).toBe("Acme no responde ahora");
  });
});
