// Tests against the OikSys simulator, with its test people (the kit's simulator/people.json).
import { configureTransport, readCapability, type OikSysError } from "@oiksys/client";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSimulator } from "../oiksys/testing.mjs";
import { View } from "./App";
import es from "./es";

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => {
  sim = await startSimulator();
});
afterAll(() => sim.close());

describe("resumen-clientes against the simulator", () => {
  it("shows the clients to whoever has them", async () => {
    configureTransport(sim.as("ana"));
    const data = await readCapability("bff.my-clients");
    expect(data.clients.length).toBeGreaterThan(0);
    const html = renderToString(<View state={{ status: "ready", data }} />);
    expect(html).toContain(data.clients[0].name);
  });

  it("shows neither clients nor an empty list while it loads", () => {
    const html = renderToString(<View state={{ status: "loading" }} />);
    expect(html).toContain('data-slot="skeleton"');
    expect(html).not.toContain(es.none.title);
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
    expect(renderToString(<View state={{ status: "error", error }} />)).toContain(es.down.title);
  });
});
