// What a person gets in the place of a module (oiksys-frame.v1, «The stand-in pages»): «no disponible», when it does not
// answer, and «sin acceso», when they may not enter. Pages of the frame for the team; a guest gets one of their own.
import assert from "node:assert/strict";
import test from "node:test";
import { bff, ANA, GUEST } from "../test-support/tools.mjs";
import { forbiddenPage, guestForbiddenPage, unavailablePage } from "../src/render-stand-in.mjs";
import T from "../public/_frame/v1/es.js";

const FRAME = ["/_frame/v1/pre.js", "/_frame/v1/page.js"];
const scripts = (html) => [...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]);
const main = (html) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const links = (html) => [...main(html).matchAll(/<a class="([^"]*)" href="([^"]*)">([^<]*)<\/a>/g)].map((m) => m.slice(1));
const crm = { id: "crm", label: "CRM", href: "/crm/" }, ads = { id: "ads", label: "Anuncios", href: "/anuncios/" }, site = { title: "x" };

test("«no disponible»: the frame with the module's entry, what happens and the two ways out", async (t) => {
  const f = await bff(t, { buildPages: true }), answer = await f.request("/_shell/no-disponible/ads/", await f.signIn(ANA)), html = await answer.text();
  assert.equal(answer.status, 200, "the proxy puts the code; the BFF serves the page");
  assert.match(html, /<body class="ok ok-work" data-ok-issues="1" data-ok-current="ads"[^>]*>/);
  assert.deepEqual(scripts(html), FRAME);
  assert.match(html, /<title>Anuncios no disponible · OikSys<\/title>/);
  assert.match(main(html), /<h1 class="ok-outside-title">Anuncios no está disponible ahora<\/h1>/);
  assert.deepEqual(links(html), [["ok-link", "/next/incidencias/", "avísalo en Incidencias"], ["ok-btn is-primary", "/anuncios/", "Reintentar"], ["ok-btn", "/next/", "Volver a Inicio"]]);
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=|\{marca\}|\{name\}/i);
  // Without Incidencias in the installation, the problem is told in Ayuda, as in every company.
  const alone = unavailablePage({ section: ads, site, lockup: "" });
  assert.deepEqual(links(alone)[0], ["ok-link", "/next/guias/?ver=problemas#crear", "cuenta el problema"]);
  assert.doesNotMatch(main(alone), /incidencias/i);
  // A name is text, never markup.
  assert.doesNotMatch(unavailablePage({ section: { ...ads, label: "<b>x</b>" }, site, lockup: "" }), /<b>x/);
});

test("«sin acceso»: a person of the team reads whom to ask, and a guest gets a page with no menu and no way into the team's pages", async (t) => {
  const f = await bff(t, { buildPages: true });
  const team = await (await f.request("/_shell/sin-acceso/crm/", await f.signIn(ANA))).text();
  assert.match(team, /<title>Sin acceso a CRM · OikSys<\/title>/);
  assert.deepEqual(scripts(team), FRAME);
  assert.match(main(team), /<h1 class="ok-outside-title">No tienes permiso para entrar en CRM<\/h1>/);
  // The sentence with the names, for page.js to put once it knows who administers (tests/frame-admins.test.mjs).
  assert.match(main(team), /<p data-ok-admins-named="Pídeselo a \{who\} y vuelve a entrar desde el menú\." data-ok-admins-there="[^"]+">Los permisos los da quien administra OikSys\. /);
  // What is only for an owner arrives hidden, and page.js shows it.
  assert.deepEqual(links(team), [["ok-btn is-primary", "/next/", "Volver a Inicio"]]);
  assert.match(main(team), /<p data-ok-own hidden>Dátelo en Administración[^<]+<\/p>.*<a class="ok-btn is-primary" href="\/equipo\/" data-ok-own hidden>Abrir Administración<\/a>/s);

  const answer = await f.request("/_shell/sin-acceso/crm/", await f.signIn(GUEST)), guest = await answer.text();
  assert.equal(answer.status, 200);
  assert.match(main(guest), /<h1 class="ok-outside-title">CRM es solo para el equipo<\/h1>/);
  assert.deepEqual(scripts(guest), ["/_frame/v1/pre.js"], "it only applies light or dark");
  assert.doesNotMatch(guest, /data-ok-menu|\/next\/|data-ok-admins-named/);
  assert.deepEqual(links(guest), [["ok-btn is-primary", "/", T.standIn.guest.home]]);
  for (const page of [forbiddenPage, guestForbiddenPage]) assert.doesNotMatch(page({ section: { ...crm, label: "<b>x</b>" }, site, lockup: "" }), /<b>x/);
});
