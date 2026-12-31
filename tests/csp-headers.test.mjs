import { test } from "node:test";
import assert from "node:assert/strict";
import { CSP, CSP_REPORTS, REPORTING_ENDPOINTS } from "../src/serve.mjs";
import { toolCsp, toolPageCsp, paperCsp, FILE_CSP } from "../src/tools.mjs";

test("the CSPs of the BFF report without altering their other directives", () => {
  const origin = "https://oiksys.example", name = "ejemplo";
  const shell = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  const tool = `default-src 'none'; script-src ${origin}/herramientas/guarda.js ${origin}/herramientas/inside.js ${origin}/m/${name}/ ${origin}/_shell/v1/; style-src ${origin}/m/${name}/ ${origin}/_shell/v1/ ${origin}/styles.css ${origin}/nexo-ui.css; img-src ${origin}/m/${name}/ data:; font-src ${origin}/m/${name}/ ${origin}/brand/ ${origin}/_frame/v1/fonts/ data:; media-src ${origin}/m/${name}/; connect-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${origin}; sandbox allow-scripts allow-forms`;
  assert.equal(CSP_REPORTS, "; report-uri /api/bff/v1/csp-informes; report-to csp");
  assert.equal(REPORTING_ENDPOINTS, 'csp="/api/bff/v1/csp-informes"');
  assert.equal(CSP, shell + CSP_REPORTS);
  assert.equal(toolPageCsp(CSP, origin, name), shell.replace("frame-src 'none'", `frame-src ${origin}/m/${name}/`) + CSP_REPORTS);
  assert.equal(toolCsp(origin, name), tool + "; report-uri /api/bff/v1/csp-informes?m");
  // The sheet that prints: it may open dialogs, so of the tool it takes no script.
  const paper = tool.replace(/script-src [^;]+/, `script-src ${origin}/herramientas/guarda.js ${origin}/herramientas/paper.js`).replace(`${origin}/nexo-ui.css`, "$& 'unsafe-inline'").replace("allow-forms", "allow-modals");
  assert.equal(paperCsp(origin, name), paper + "; report-uri /api/bff/v1/csp-informes?m");
  assert.equal(FILE_CSP, "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes?m");
});
