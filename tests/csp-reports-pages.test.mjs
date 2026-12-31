// CSP reports (oiksys.csp-informes.v1): the page a report is counted under. The screens of the frame
// live under /next/: each is counted by its own name, never with an identifier in it.
import assert from "node:assert/strict";
import test from "node:test";
import { reportPage } from "../src/csp-reports.mjs";
import PAGES from "../public/_frame/v1/pages.js";

test("a report of a page of the frame is counted on that page; never with an identifier", () => {
  // Every page of the frame is its own bucket, with or without the final slash or a file name.
  for (const path of Object.values(PAGES)) {
    assert.equal(reportPage(path), path, path);
    if (path !== "/next/") assert.equal(reportPage(path.slice(0, -1)), path, path);
  }
  assert.equal(reportPage("/next/clientes/"), "/next/clientes/");
  assert.equal(reportPage("/next"), "/next/");
  // A page nested under another is not counted under its parent.
  assert.equal(reportPage("/next/conectar/plane/"), "/next/conectar/plane/");
  assert.equal(reportPage("/next/guias/movil/"), "/next/guias/movil/");
  // The page of one client: the list, without the client.
  assert.equal(reportPage("/next/clientes/cl_9f2c1e/"), "/next/clientes/");
  assert.equal(reportPage("/next/clientes/ana.ruiz@example.test"), "/next/clientes/");
  // Something under /next/ that is no page: one bucket, with nothing of the address in it.
  for (const path of ["/next/usuario-privado/", "/next/planificadorx/", "/next/x/planificador/", "/next//"]) assert.equal(reportPage(path), "/next/[otra]/", path);
  // A tool, and a version of it that is being tried: all as one, without its name.
  assert.deepEqual(["/m/resumen/", "/m/resumen/index.html", "/m/~0a1b/index.html", "/m/"].map(reportPage), Array(4).fill("/m/"));
  // The addresses of the previous interface, by their own name too.
  assert.deepEqual(["/", "/aplicaciones/usuario-privado", "/guias/", "/usuario-privado/x", "/nextx/planificador/", "/anuncios/app/clientes/7"].map(reportPage),
    ["/", "/aplicaciones/", "/guias/", "/[otra]/", "/[otra]/", "/anuncios/"]);
});
