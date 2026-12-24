import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { App } from "./App";
it("muestra el estado inicial mientras carga", () => {
  expect(renderToString(<App />)).toContain("Mi herramienta");
});

it("llamar usa el simulador con la identidad y comunica una caída", async () => {
  const { configurarTransporte, llamar } = await import("@oiksys/cliente");
  const { conSimulador } = await import("../oiksys/pruebas.mjs");
  const { default: manifest } = await import("../oiksys-modulo.json");
  const sim = await conSimulador();
  (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME = manifest.nombre;
  const consulta = manifest.datos_propios.alcance === "cliente" ? { cliente: `cl_${"0".repeat(24)}01` } : {};
  try {
    configurarTransporte(sim.como("ana"));
    await llamar("/notas", { metodo: "POST", consulta, cuerpo: { texto: "Nota sintética" } });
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
