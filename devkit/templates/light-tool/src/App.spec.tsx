// Tests against the OikSys simulator, with its test people (the kit's simulator/people.json).
import { configureTransport, readCapability, type OikSysError } from "@oiksys/client";
import { renderToString } from "react-dom/server";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSimulator } from "../oiksys/testing.mjs";
import { View } from "./App";
import es from "./es";

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => {
  sim = await startSimulator();
});
afterAll(() => sim.close());

describe("mi-herramienta against the simulator", () => {
  it("shows the clients to whoever has them", async () => {
    configureTransport(sim.as("ana"));
    const data = await readCapability("bff.my-clients");
    expect(data.clients.length).toBeGreaterThan(0);
    const html = renderToString(<View state={{ status: "ready", data }} />);
    expect(html).toContain(data.clients[0].name);
  });

  // The optional block uses the same view and remains off until the manifest declares it. The kit looks for this name:
  // what comes between brackets and "without permission" stay as they are.
  it("[block:resumen] without permission", async () => {
    configureTransport(sim.as("carla"));
    const data = await readCapability("bff.my-clients");
    expect(data.clients).toEqual([]);
    expect(renderToString(<View state={{ status: "ready", data }} />)).toContain(es.none.title);
  });

  it("does not let a client block ask for another client", async () => {
    const relay = sim.createBlockRelay({ block: { lugar: "cliente" }, capabilities: [{ id: "ejemplo.cliente", metodo: "GET", por_cliente: true, ruta: "/api/anuncios/v1/clients/{client_id}", parametros: [] }] }, () => "cl_first", sim.url);
    const response = await relay({ v: 1, id: "test", capacidad: "ejemplo.cliente", params: { client_id: "cl_other" } });
    expect(response.code).toBe("cliente_no_permitido");
  });

  it("shows nothing without permission", async () => {
    configureTransport(sim.as("carla"));
    const data = await readCapability("bff.my-clients");
    expect(data.clients).toEqual([]);
    expect(renderToString(<View state={{ status: "ready", data }} />)).toContain(es.none.title);
  });

  it("does not let a guest company in", async () => {
    configureTransport(sim.as("invitado"));
    const error = (await readCapability("bff.my-clients").catch((e) => e)) as OikSysError;
    expect(error.status).toBe(403);
    expect(renderToString(<View state={{ status: "error", error }} />)).toContain(es.noAccess.title);
  });

  it("says that OikSys does not answer, and shows no zeros", async () => {
    configureTransport(sim.as("ana", { fault: "identidad" }));
    const error = (await readCapability("bff.my-clients").catch((e) => e)) as OikSysError;
    expect(error.unavailable).toBe(true);
    const html = renderToString(<View state={{ status: "error", error }} />);
    expect(html).toContain(`data-oiksys-marca="${es.down.marca}"`);
    // The page of OikSys changes {marca} for the name of the installation.
    const element = { dataset: { oiksysMarca: es.down.marca }, textContent: "" };
    const document = { querySelectorAll: () => [element], documentElement: {} };
    const shell = await (await fetch(`${sim.url}/_shell/v1/marca.js`)).text();
    runInNewContext(shell.replace('const name = "OikSys"', 'const name = "Acme"'), {
      document,
      MutationObserver: class { observe() {} },
    });
    expect(element.textContent).toBe(es.down.marca.replace("{marca}", "Acme"));
  });
});
