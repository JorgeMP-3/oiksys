import { configurarTransporte, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { Vista } from "./App";
import { cargarClientes } from "./datos";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => { sim = await conSimulador(); });
afterAll(() => sim.cerrar());

it("muestra los clientes que puede ver Ana", async () => {
  configurarTransporte(sim.como("ana"));
  const clientes = await cargarClientes();
  expect(clientes).toHaveLength(4);
  expect(clientes.map((c) => c.nombre)).toContain("Motor Ficticio Sur (sintético)");
  const html = renderToString(<Vista estado={{ estado: "listo", clientes }} />);
  expect(html).toContain(clientes[0].nombre);
  expect(html.match(/Cargando…/g)).toHaveLength(8);
});

it("Bruno ve únicamente su cliente", async () => {
  configurarTransporte(sim.como("bruno"));
  expect(await cargarClientes()).toHaveLength(1);
});

it("sin permiso no se ve nada", async () => {
  configurarTransporte(sim.como("carla"));
  const clientes = await cargarClientes();
  expect(clientes).toEqual([]);
  expect(renderToString(<Vista estado={{ estado: "listo", clientes }} />)).toContain("No ves ningún cliente");
});

it("si OikSys no responde lo muestra y permite reintentar", async () => {
  configurarTransporte(sim.como("ana", { fallo: "identidad" }));
  const error = await cargarClientes().catch((e) => e) as ErrorOikSys;
  expect(error.noDisponible).toBe(true);
  const html = renderToString(<Vista estado={{ estado: "error", error }} />);
  expect(html).toContain("Datos no disponibles");
  expect(html).toContain("Reintentar");
});

it("un invitado no tiene acceso", async () => {
  configurarTransporte(sim.como("invitado"));
  const error = await cargarClientes().catch((e) => e) as ErrorOikSys;
  expect(error.status).toBe(403);
  expect(renderToString(<Vista estado={{ estado: "error", error }} />)).toContain("No tienes acceso");
});
