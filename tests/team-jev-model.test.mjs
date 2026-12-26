// The tab «Lectura de Jev» of Administración, with no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { jevNotices, jevRows, parseJev, noDataMessage, usd } from "../modulos/equipo/web/jev-model.js";

const state = (over = {}) => ({ schema_version: "oiksys.jev-estado.v1", generado_en: "2026-11-05T14:35:10+01:00",
  pasada: { id: "x", perfil: "analysis-jev.v2-images.v1" }, ajustes: { origen: "bff", imagenes: true, fotogramas: false },
  presupuestos: [{ id: "visual_diario", gastado_nano: 0, limite_nano: 0, techo_nano: 5e8 }, { id: "mensual", gastado_nano: 1e9, limite_nano: 38e9, techo_nano: null },
    { id: "visual_mensual", gastado_nano: 12.6e9, limite_nano: 15e9, techo_nano: 15e9 }, { id: "desconocido", gastado_nano: 1, limite_nano: 1, techo_nano: null }],
  experimentos: [{ id: "fotogramas", gastado_nano: 1.2e9, techo_nano: 1e9 }],
  resultado: { estado: "ok", clientes: 8, agotadas: 0, fallidas: 0 }, ...over });

test("jev-model: rows in the order of the contract, with what is left and its level", () => {
  const { budgets, experiments } = jevRows(state());
  assert.deepEqual(budgets.map(r => [r.id, r.level]), [["mensual", "ok"], ["visual_mensual", "casi"], ["visual_diario", "cero"]]);
  assert.deepEqual(experiments.map(r => [r.id, r.level, r.remaining, r.ratio, r.period]), [["fotogramas", "agotado", 0, 1, "total"]], "overspending never makes the remaining budget negative");
  assert.equal(usd(2_400_000_000), "2,40 USD");
});

test("jev-model: notices, from the most serious to the least", () => {
  assert.deepEqual(jevNotices(null), []);
  const notices = jevNotices(state({ resultado: { estado: "budget_exhausted", clientes: 8, agotadas: 2, fallidas: 1 },
    ajustes: { origen: "ultimo_bueno", imagenes: true, fotogramas: false } }), { imagenes: true, fotogramas: true });
  assert.deepEqual(notices.map(a => a.level), ["bad", "bad", "warn", "warn", "warn", "info"]);
  assert.equal(notices[0].level, "bad"); assert.match(notices[0].text, /2 de 8 clientes \(budget_exhausted\)/);
  assert.ok(notices.some(a => a.level === "bad" && /Fotogramas de los vídeos» está agotado/.test(a.text)));
  assert.ok(notices.some(a => a.level === "warn" && /casi agotado: quedan 2,40 USD/.test(a.text)));
  assert.ok(notices.some(a => a.level === "warn" && /falló en 1 de 8/.test(a.text)));
  assert.ok(notices.some(a => a.level === "warn" && /usó la última respuesta guardada del panel/.test(a.text)));
  assert.equal(notices.at(-1).level, "info"); assert.match(notices.at(-1).text, /fotogramas no\. Lo de aquí vale desde la siguiente/);
  assert.equal(jevNotices(state(), { imagenes: true, fotogramas: false }).filter(a => a.level === "info").length, 0);
});

test("jev-model: with no recent state there are no figures, only when the last one was", () => {
  assert.equal(parseJev({}), null);
  const stale = parseJev({ schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: false, generado_en: "2026-11-03T14:35:10+01:00", estado: state() });
  assert.equal(stale.state, null, "even if a state arrived, with reciente=false it is not used");
  assert.match(noDataMessage(stale), /3 nov 2026.*hace más de 26 horas/);
  assert.equal(noDataMessage(parseJev({ schema_version: "oiksys.jev-lectura.v1", reciente: false, generado_en: null, estado: null })), "Todavía no ha llegado ninguna.");
});
