// Tests against the OikSys simulator, with its test people (the kit's simulador/personas.json).
import { configurarTransporte, leer, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { Vista } from "./App";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => {
  sim = await conSimulador();
});
afterAll(() => sim.cerrar());

describe("resumen-clientes contra el simulador", () => {
  it("quien tiene clientes los ve", async () => {
    configurarTransporte(sim.como("ana"));
    const datos = await leer("bff.clientes");
    expect(datos.clients.length).toBeGreaterThan(0);
    const html = renderToString(<Vista estado={{ estado: "listo", datos }} />);
    expect(html).toContain(datos.clients[0].name);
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
    expect(renderToString(<Vista estado={{ estado: "error", error }} />)).toContain("OikSys no responde");
  });
});
