import { configurarTransporte, type ErrorOikSys } from "@oiksys/cliente";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { conSimulador } from "../oiksys/pruebas.mjs";
import { View } from "./App";
import { loadClients } from "./datos";
import es from "./es";

let sim: Awaited<ReturnType<typeof conSimulador>>;
beforeAll(async () => { sim = await conSimulador(); });
afterAll(() => sim.cerrar());

it("shows the clients Ana can see", async () => {
  configurarTransporte(sim.como("ana"));
  const clients = await loadClients();
  expect(clients).toHaveLength(4);
  expect(clients.map((c) => c.name)).toContain("Motor Ficticio Sur (sintético)");
  const html = renderToString(<View state={{ status: "ready", clients }} />);
  expect(html).toContain(clients[0].name);
  expect(html.split(es.loading)).toHaveLength(9); // two figures for each of the four clients
});

it("Bruno only sees one client", async () => {
  configurarTransporte(sim.como("bruno"));
  expect(await loadClients()).toHaveLength(1);
});

it("shows nothing without permission", async () => {
  configurarTransporte(sim.como("carla"));
  const clients = await loadClients();
  expect(clients).toEqual([]);
  expect(renderToString(<View state={{ status: "ready", clients }} />)).toContain(es.none.title);
});

it("says when OikSys does not answer and lets the person try again", async () => {
  configurarTransporte(sim.como("ana", { fallo: "identidad" }));
  const error = await loadClients().catch((e) => e) as ErrorOikSys;
  expect(error.noDisponible).toBe(true);
  const html = renderToString(<View state={{ status: "error", error }} />);
  expect(html).toContain(es.down.title);
  expect(html).toContain(es.tryAgain);
});

it("a guest has no access", async () => {
  configurarTransporte(sim.como("invitado"));
  const error = await loadClients().catch((e) => e) as ErrorOikSys;
  expect(error.status).toBe(403);
  expect(renderToString(<View state={{ status: "error", error }} />)).toContain(es.noAccess.title);
});
