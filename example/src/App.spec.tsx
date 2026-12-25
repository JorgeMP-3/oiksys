import { configureTransport, type OikSysError } from "@oiksys/client";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startSimulator } from "../oiksys/testing.mjs";
import { View } from "./App";
import { loadClients } from "./data";
import es from "./es";

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => { sim = await startSimulator(); });
afterAll(() => sim.close());

it("shows the clients Ana can see", async () => {
  configureTransport(sim.as("ana"));
  const clients = await loadClients();
  expect(clients).toHaveLength(4);
  expect(clients.map((c) => c.name)).toContain("Motor Ficticio Sur (sintético)");
  const html = renderToString(<View state={{ status: "ready", clients }} />);
  expect(html).toContain(clients[0].name);
  expect(html.split(es.loading)).toHaveLength(9); // two figures for each of the four clients
});

it("Bruno only sees one client", async () => {
  configureTransport(sim.as("bruno"));
  expect(await loadClients()).toHaveLength(1);
});

it("shows nothing without permission", async () => {
  configureTransport(sim.as("carla"));
  const clients = await loadClients();
  expect(clients).toEqual([]);
  expect(renderToString(<View state={{ status: "ready", clients }} />)).toContain(es.none.title);
});

it("says when OikSys does not answer and lets the person try again", async () => {
  configureTransport(sim.as("ana", { fault: "identidad" }));
  const error = await loadClients().catch((e) => e) as OikSysError;
  expect(error.unavailable).toBe(true);
  const html = renderToString(<View state={{ status: "error", error }} />);
  expect(html).toContain(es.down.title);
  expect(html).toContain(es.tryAgain);
});

it("a guest has no access", async () => {
  configureTransport(sim.as("invitado"));
  const error = await loadClients().catch((e) => e) as OikSysError;
  expect(error.status).toBe(403);
  expect(renderToString(<View state={{ status: "error", error }} />)).toContain(es.noAccess.title);
});
