// The tab «Lectura de Jev» of Administración (#634), with no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { jevAvisos, jevRows, parseJev, sinDatos, usd } from "../modulos/equipo/web/jev-model.js";

const estado = (over = {}) => ({ schema_version: "oiksys.jev-estado.v1", generado_en: "2026-11-05T14:35:10+01:00",
  pasada: { id: "x", perfil: "analysis-jev.v2-images.v1" }, ajustes: { origen: "bff", imagenes: true, fotogramas: false },
  presupuestos: [{ id: "visual_diario", gastado_nano: 0, limite_nano: 0, techo_nano: 5e8 }, { id: "mensual", gastado_nano: 1e9, limite_nano: 38e9, techo_nano: null },
    { id: "visual_mensual", gastado_nano: 12.6e9, limite_nano: 15e9, techo_nano: 15e9 }, { id: "desconocido", gastado_nano: 1, limite_nano: 1, techo_nano: null }],
  experimentos: [{ id: "fotogramas", gastado_nano: 1.2e9, techo_nano: 1e9 }],
  resultado: { estado: "ok", clientes: 8, agotadas: 0, fallidas: 0 }, ...over });

test("jev-model: rows in the order of the contract, with what is left and its level", () => {
  const { presupuestos, experimentos } = jevRows(estado());
  assert.deepEqual(presupuestos.map(r => [r.id, r.nivel]), [["mensual", "ok"], ["visual_mensual", "casi"], ["visual_diario", "cero"]]);
  assert.deepEqual(experimentos.map(r => [r.id, r.nivel, r.queda, r.ratio, r.periodo]), [["fotogramas", "agotado", 0, 1, "total"]], "lo gastado de más no da un «queda» negativo");
  assert.equal(usd(2_400_000_000), "2,40 USD");
});

test("jev-model: notices, from the most serious to the least", () => {
  assert.deepEqual(jevAvisos(null), []);
  const avisos = jevAvisos(estado({ resultado: { estado: "budget_exhausted", clientes: 8, agotadas: 2, fallidas: 1 },
    ajustes: { origen: "ultimo_bueno", imagenes: true, fotogramas: false } }), { imagenes: true, fotogramas: true });
  assert.deepEqual(avisos.map(a => a.nivel), ["bad", "bad", "warn", "warn", "warn", "info"]);
  assert.equal(avisos[0].nivel, "bad"); assert.match(avisos[0].texto, /2 de 8 clientes \(budget_exhausted\)/);
  assert.ok(avisos.some(a => a.nivel === "bad" && /Fotogramas de los vídeos» está agotado/.test(a.texto)));
  assert.ok(avisos.some(a => a.nivel === "warn" && /casi agotado: quedan 2,40 USD/.test(a.texto)));
  assert.ok(avisos.some(a => a.nivel === "warn" && /falló en 1 de 8/.test(a.texto)));
  assert.ok(avisos.some(a => a.nivel === "warn" && /usó la última respuesta guardada del panel/.test(a.texto)));
  assert.equal(avisos.at(-1).nivel, "info"); assert.match(avisos.at(-1).texto, /fotogramas no\. Lo de aquí vale desde la siguiente/);
  assert.equal(jevAvisos(estado(), { imagenes: true, fotogramas: false }).filter(a => a.nivel === "info").length, 0);
});

test("jev-model: with no recent state there are no figures, only when the last one was", () => {
  assert.equal(parseJev({}), null);
  const viejo = parseJev({ schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: false, generado_en: "2026-11-03T14:35:10+01:00", estado: estado() });
  assert.equal(viejo.estado, null, "aunque llegara un estado, con reciente=false no se usa");
  assert.match(sinDatos(viejo), /3 nov 2026.*hace más de 26 horas/);
  assert.equal(sinDatos(parseJev({ schema_version: "oiksys.jev-lectura.v1", reciente: false, generado_en: null, estado: null })), "Todavía no ha llegado ninguna.");
});
