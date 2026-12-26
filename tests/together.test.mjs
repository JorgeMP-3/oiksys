import assert from "node:assert/strict";
import test from "node:test";
import { together } from "../public/_frame/v1/together.js";

test("a figure and its sign are drawn on one line, and nothing else changes", () => {
  const seen = (text) => together(text).replaceAll("\u00a0", "_");
  assert.equal(seen("Carrusel Escapada Salina 239 €"), "Carrusel Escapada Salina 239_€");
  assert.equal(seen("Desde $ 20, o el 15 % menos, en 24 h y 3 min"), "Desde $_20, o el 15_% menos, en 24_h y 3_min");
  assert.equal(seen("Doce metros, de 40 × 20, y 1080 × 1350"), "Doce metros, de 40_×_20, y 1080_×_1350");
  assert.equal(seen("La oferta es del 12 dic al 3 ene, con 2 meses"), "La oferta es del 12_dic al 3_ene, con 2 meses");
  assert.equal(seen("3 anuncios, 2 semanas y 1080x1350"), "3 anuncios, 2 semanas y 1080x1350");
  assert.equal(together(null), null);
  assert.equal(together(undefined), undefined);
});
