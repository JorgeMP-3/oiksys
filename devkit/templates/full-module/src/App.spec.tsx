import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import es from "./es";
import { readBooks, recordsOf } from "./records";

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

it("a client that cannot be read does not hide the others, and one the person stops seeing leaves nothing", async () => {
  const { configureTransport, callOwnApi } = await import("@oiksys/client");
  const { startSimulator } = await import("../oiksys/testing.mjs");
  const { default: manifest } = await import("../oiksys-modulo.json");
  if (manifest.datos_propios.alcance !== "cliente") return; // the rows of this page do not belong to a client
  const sim = await startSimulator();
  (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME = manifest.nombre;
  const [first, second] = ["01", "02"].map((n) => ({ cliente: `cl_${"0".repeat(24)}${n}` }));
  try {
    configureTransport(sim.as("ana"));
    for (const query of [first, second]) await callOwnApi("/notes", { method: "POST", query, body: { text: '{"what":"Milk"}' } });
    const all = await readBooks<{ what: string }>([first, second]);
    // Whose each row is, server/index.test.mjs says. Here, only which clients have been read.
    expect(all.map((book) => Boolean(book.records?.length))).toEqual([true, true]);
    configureTransport(sim.as("bruno"));
    const some = await readBooks([first, second], all);
    expect(some.map((book) => Boolean(book.records))).toEqual([true, false]);
    expect(some[1].error?.status).toBe(404);
    configureTransport(sim.as("bruno", { fault: "servidor" }));
    const kept = await readBooks([first, second], some);
    expect(kept.map((book) => Boolean(book.records))).toEqual([true, false]);
    expect(kept.every((book) => book.error?.unavailable)).toBe(true);
  } finally {
    delete (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME;
    await sim.close();
  }
}, 30000);
