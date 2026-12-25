import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import es from "./es";

it("shows its title while it loads", () => {
  expect(renderToString(<App />)).toContain(es.title);
});

it("calls its own API with the person's identity and says when it is down", async () => {
  const { configurarTransporte, llamar } = await import("@oiksys/cliente");
  const { conSimulador } = await import("../oiksys/pruebas.mjs");
  const { default: manifest } = await import("../oiksys-modulo.json");
  const sim = await conSimulador();
  (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME = manifest.nombre;
  const consulta = manifest.datos_propios.alcance === "cliente" ? { cliente: `cl_${"0".repeat(24)}01` } : {};
  try {
    configurarTransporte(sim.como("ana"));
    await llamar("/notas", { metodo: "POST", consulta, cuerpo: { texto: "Synthetic note" } });
    expect((await llamar<{ notas: unknown[] }>("/notas", { consulta })).notas).toHaveLength(1);
    configurarTransporte(sim.como("invitado"));
    await expect(llamar("/notas", { consulta })).rejects.toMatchObject({ status: 403 });
    configurarTransporte(sim.como("ana", { fallo: "servidor" }));
    await expect(llamar("/notas", { consulta })).rejects.toMatchObject({ noDisponible: true });
  } finally {
    delete (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME;
    await sim.cerrar();
  }
}, 30000);
