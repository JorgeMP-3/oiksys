import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import es from "./es";
import { recordsOf } from "./records";

it("shows its title while it loads", () => {
  expect(renderToString(<App />)).toContain(es.title);
});

it("calls its own API with the person's identity and says when it is down", async () => {
  const { configureTransport, callOwnApi } = await import("@oiksys/client");
  const { startSimulator } = await import("../oiksys/testing.mjs");
  const { default: manifest } = await import("../oiksys-modulo.json");
  const sim = await startSimulator();
  (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME = manifest.nombre;
  const query = manifest.datos_propios.alcance === "cliente" ? { cliente: `cl_${"0".repeat(24)}01` } : {};
  try {
    configureTransport(sim.as("ana"));
    await callOwnApi("/notes", { method: "POST", query, body: { text: "Synthetic note" } });
    expect((await callOwnApi<{ notes: unknown[] }>("/notes", { query })).notes).toHaveLength(1);
    configureTransport(sim.as("invitado"));
    await expect(callOwnApi("/notes", { query })).rejects.toMatchObject({ status: 403 });
    configureTransport(sim.as("ana", { fault: "servidor" }));
    await expect(callOwnApi("/notes", { query })).rejects.toMatchObject({ unavailable: true });
  } finally {
    delete (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME;
    await sim.close();
  }
}, 30000);

it("reads each record from its text, and leaves out what is not one", () => {
  expect(recordsOf<{ what: string }>([{ id: "1", text: '{"what":"Milk"}' }, { id: "2", text: "A loose note" }, { id: "3", text: "null" }]))
    .toEqual([{ id: "1", what: "Milk" }]);
});
