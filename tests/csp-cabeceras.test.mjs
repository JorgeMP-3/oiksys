import { test } from "node:test";
import assert from "node:assert/strict";
import { CSP, CSP_INFORMES, REPORTING_ENDPOINTS } from "../src/serve.mjs";
import { cspHerramienta, cspPagina, CSP_FICHERO } from "../src/herramientas.mjs";
import { VISTA_CSP } from "../src/webs.mjs";

test("the CSPs of the BFF report without altering their other directives; Vista stays intact", () => {
  const origen = "https://oiksys.example", nombre = "ejemplo";
  const shell = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src https://vista.oiksys.example; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  const herramienta = `default-src 'none'; script-src ${origen}/herramientas/guarda.js ${origen}/m/${nombre}/ ${origen}/_shell/v1/; style-src ${origen}/m/${nombre}/ ${origen}/_shell/v1/ ${origen}/styles.css ${origen}/nexo-ui.css; img-src ${origen}/m/${nombre}/ data:; font-src ${origen}/m/${nombre}/ ${origen}/brand/ ${origen}/_frame/v1/fonts/ data:; media-src ${origen}/m/${nombre}/; connect-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${origen}; sandbox allow-scripts`;
  assert.equal(CSP_INFORMES, "; report-uri /api/bff/v1/csp-informes; report-to csp");
  assert.equal(REPORTING_ENDPOINTS, 'csp="/api/bff/v1/csp-informes"');
  assert.equal(CSP, shell + CSP_INFORMES);
  assert.equal(cspPagina(CSP, origen, nombre), shell.replace("frame-src https://vista.oiksys.example", `frame-src ${origen}/m/${nombre}/`) + CSP_INFORMES);
  assert.equal(cspHerramienta(origen, nombre), herramienta + "; report-uri /api/bff/v1/csp-informes");
  assert.equal(CSP_FICHERO, "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes");
  assert.doesNotMatch(VISTA_CSP, /report-uri|report-to/);
});
