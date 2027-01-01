// The frame's brand: OikSys first, and under it the company that runs the installation, by its name.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BRAND_FORM, brandLockup, companyLogo, entryPage, frameChrome, frameDocument, frameManifest, installation, logoGround, logoOnDark, notFoundPage } from "../src/render-frame.mjs";

const MARK = '<svg class="ok-brand-mark" aria-hidden="true"></svg>', WORDMARK = '<svg class="ok-brand-name" role="img" aria-label="OikSys"></svg>';
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 5"><path d="M0 0h10v5H0z"/></svg>';
const site = (installation) => ({ installation: { name: "Acme & Co", theme: "oiksys", ...installation } });
const brandOf = (s, form) => brandLockup({ site: s, mark: MARK, wordmark: WORDMARK, ...(form ? { form } : {}) });
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the mark and the name of OikSys go first and the company under them, by its name, with a logo or without one", () => {
  for (const s of [site({}), site({ logo: "/brand/acme/logo.svg" }), site({ theme: "company", logo: "/brand/acme/logo.svg" })])
    assert.equal(brandOf(s), `<span class="ok-brandset is-${BRAND_FORM}">${MARK}${WORDMARK}<span class="ok-brand-company">Acme &amp; Co</span></span>`);
  assert.ok(!brandOf({}).includes("ok-brand-company"), "without a name, no empty line");
});

test("one word changes the form of the brand, and both forms have their styles", async () => {
  const css = await read("../public/_frame/v1/frame.css");
  assert.ok(["beside", "above"].includes(BRAND_FORM));
  for (const form of ["beside", "above"]) {
    assert.ok(brandOf(site({}), form).startsWith(`<span class="ok-brandset is-${form}">`));
    assert.ok(css.includes(`.ok .ok-brandset.is-${form} {`) && css.includes(`.ok .is-${form} > .ok-brand-mark {`), form);
  }
});

test("the brand is in the rail and in the bar of narrow screens, also in the pages of modules, and leads to Inicio", () => {
  const s = site({ logo: "/brand/acme/logo.svg" }), brand = brandOf(s);
  for (const { rail, top } of [frameChrome({ site: s, lockup: brand }), frameManifest({ site: s, lockup: brand })]) {
    assert.ok(rail.includes(`<a class="ok-brand" href="/next/" aria-label="{marca}, Acme &amp; Co, inicio">${brand}</a>`));
    // Right after the menu button: the bar is drawn, and walked with Tab, in the order of the document.
    assert.match(top, /data-ok-rail-open>.*<\/button>\n<a class="ok-brand ok-top-brand" href="\/next\/" aria-label="\{marca\}, Acme &amp; Co, inicio">/);
    assert.ok(top.includes(brand));
    assert.ok(!rail.includes("ok-inst"), "the chip would say the company twice");
  }
});

test("in the bar a long name is cut on its line and never sends the buttons to another row; in the rail it is whole", async () => {
  const css = await read("../public/_frame/v1/frame.css"), [, narrow] = css.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/);
  assert.match(css, /\n\.ok \.ok-top-brand \{ display: none; \}/);
  assert.match(narrow, /\.ok \.ok-top-brand \{ display: flex; flex: 1 1 0; min-width: 0; max-width: max-content; min-height: 2\.75rem;/);
  assert.match(narrow, /\.ok \.ok-top-brand \.ok-brand-company \{[^}]*text-overflow: ellipsis; white-space: nowrap;/);
  assert.doesNotMatch(css.match(/\n\.ok \.ok-brand-company \{[^}]*\}/)[0], /ellipsis|nowrap/);
});

test("the company's logo is only an SVG of the site under /brand/, and only SVG text is inlined", () => {
  assert.match(companyLogo({ site: site({ logo: "/brand/acme/logo.svg" }), logo: LOGO }), /^<svg class="ok-company-logo" role="img" aria-label="Acme &amp; Co" xmlns=/);
  for (const logo of ["https://example.invalid/logo.svg", "/brand/../secret.svg", "/brand/logo.png", "//host/brand/a.svg", "/_frame/v1/brand/a.svg", 7, null]) {
    assert.equal(installation(site({ logo })).logo, "", String(logo));
    assert.equal(companyLogo({ site: site({ logo }), logo: LOGO }), "", String(logo));
  }
  assert.equal(companyLogo({ site: site({}) }), "");
  assert.equal(companyLogo({ site: site({ logo: "/brand/acme/logo.svg" }), logo: "<p>not an svg</p>" }), "");
});

test("La oficina is the company itself: it has its logo, over the ground where that one is seen, and no other client does", async (t) => {
  // A drawing with the colour of the text, or with none, is black as a picture. One that was sent as a picture says its own ground.
  const drawn = (attributes) => LOGO.replace("<path", "<path " + attributes);
  for (const [logo, on] of [[LOGO, "light"], [drawn('fill="currentColor"'), "light"], [drawn('fill="none"'), "light"], [drawn('fill="#c8341c"'), "any"], [drawn('style="fill:#c8341c"'), "any"], [LOGO.replace("<svg", '<svg data-on="dark"'), "dark"]]) assert.equal(logoGround(logo), on, logo);
  const { logoOf } = await import("../public/_frame/v1/office-logo.js"), { COMPANY } = await import("../public/_frame/v1/es-known-topics.js"), dataset = { companyLogo: "/brand/acme/logo.svg", companyLogoOn: "light" }, own = { src: "/own.png", on: "dark" };
  globalThis.document = { body: { dataset } };
  t.after(() => { delete globalThis.document; });
  assert.deepEqual(logoOf({ name: COMPANY }), { src: "/brand/acme/logo.svg", width: 84, height: 84, on: "light" });
  assert.equal(logoOf({ name: COMPANY, logo: own }), own, "the one of its card goes first");
  assert.equal(logoOf({ name: "Obrador Lumbre" }), null);
  delete dataset.companyLogo;
  assert.equal(logoOf({ name: COMPANY }), null, "a company without a logo has the letter");
});

test("the entry page says whose door it is: the company's logo or, without one, its name in a chip", () => {
  const DISC = '<svg class="ok-entry-disc" aria-hidden="true"></svg>';
  const door = (s, logo) => { const html = entryPage({ site: s, lockup: brandOf(s), mark: DISC, company: companyLogo({ site: s, logo }) }); return [html.slice(0, html.indexOf("ok-entry-door")), html.slice(html.indexOf("ok-entry-door"))]; };
  const [hero, own] = door(site({ logo: "/brand/acme/logo.svg" }), LOGO), [bare, chip] = door(site({}));
  assert.ok(hero.includes(brandOf(site({}))) && !hero.includes("ok-company-logo") && !hero.includes(DISC));
  assert.ok(own.includes("ok-company-logo") && !own.includes("ok-inst"));
  assert.ok(bare.includes(brandOf(site({}))) && bare.includes(DISC));
  assert.match(chip, /<div class="ok-inst">.*Acme &amp; Co/);
});

test("the tab's icon goes with the look: the company's with its theme and a logo, the product's otherwise", () => {
  const OWN = /<link rel="icon" href="\/brand\/favicon\.svg" type="image\/svg\+xml">\n<link rel="icon" href="\/brand\/favicon-32\.png" sizes="32x32" type="image\/png">\n<link rel="apple-touch-icon" href="\/brand\/apple-touch-icon\.png">/;
  const pages = (s) => [entryPage({ site: s, lockup: "", mark: "" }), notFoundPage({ site: s, lockup: "" }), frameDocument({ site: s, lockup: "", title: "T", current: "home", main: "", script: "/x.js" })];
  for (const page of pages(site({ theme: "company", logo: "/brand/acme/logo.svg" }))) { assert.match(page, OWN); assert.ok(!page.includes("/_frame/v1/brand/")); }
  for (const s of [site({ logo: "/brand/acme/logo.svg" }), site({ theme: "company" }), site({})])
    for (const page of pages(s)) assert.ok(page.includes('href="/_frame/v1/brand/favicon.svg"') && !page.includes('href="/brand/'));
});

test("the inlined mark follows light and dark, and is the one for small sizes: that of the tab's icon", async () => {
  const [mark, wordmark, favicon] = await Promise.all(["oiksys-mark-small", "oiksys-wordmark", "favicon"].map((name) => read(`../public/_frame/v1/brand/${name}.svg`)));
  const paths = (svg) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(paths(mark), paths(favicon));
  for (const piece of ["ok-piece-people", "ok-piece-agents", "ok-piece-apps"]) assert.ok(mark.includes(`class="${piece}"`), piece);
  assert.ok(wordmark.includes('class="ok-wordmark"') && wordmark.includes('aria-label="OikSys"'));
  for (const svg of [mark, wordmark]) assert.doesNotMatch(svg, /style=|<style|<script|\son\w+=|href=|url\(|\sid=/i);
});

test("the example opens with the look of OikSys, and its logo exists, follows the theme and carries nothing the CSP refuses", async () => {
  const { installation: own } = JSON.parse(await read("../deploy/example/site.json")), { theme, logo: path } = installation({ installation: own });
  assert.equal(theme, "oiksys");
  assert.equal(path, "/brand/company/logo.svg");
  const svg = await read(`../deploy/example/public${path}`);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. ]+">/);
  assert.ok(svg.includes('fill="currentColor"'), "its dark shapes follow light and dark");
  assert.doesNotMatch(svg, /style=|<style|<script|\son\w+=|href=|url\(/i);
});

test("on a dark page that only asks for a picture, the logo is alone or over white up to just after it", async () => {
  const square = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#b4412a"/></svg>', wide = await readFile(new URL("../deploy/server/test/workshop.svg", import.meta.url), "utf8");
  assert.equal(logoOnDark(square), square, "its colours are seen on dark");
  assert.equal(logoGround(wide), "light");
  assert.match(logoOnDark(wide), /^<svg xmlns="[^"]+" viewBox="-4 -4 210 48"><rect x="-4" y="-4" width="210" height="48" style="fill:#fff;stroke:none"\/>\s*<path fill="#0047ff"/);
  // One that was sent as a picture says it of itself, and a pale one already brings its dark ground.
  const sent = (on) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" data-on="${on}"><image width="20" height="10" href="data:,"/></svg>`;
  assert.deepEqual(["light", "dark", "any"].map((on) => logoOnDark(sent(on)) === sent(on)), [false, true, true]);
  // The size that a drawing says of itself no longer holds, and one without a box is filled whole.
  assert.match(logoOnDark('<svg width="40" height="20" viewBox="0 0 40 20"><path d="M0 0h9"/></svg>'), /^<svg viewBox="-2 -2 44 24"><rect x="-2"/);
  assert.match(logoOnDark('<svg width="40" height="20"><path d="M0 0h9"/></svg>'), /^<svg width="40" height="20"><rect width="100%" height="100%"/);
});

test("the gateway of the accounts serves each logo that its stylesheet asks for, and the build writes them", async () => {
  const [css, gateway] = await Promise.all(["iam/theme.css", "Caddyfile"].map((file) => readFile(new URL("../deploy/server/" + file, import.meta.url), "utf8")));
  const asked = [...new Set(css.match(/\/static\/brand\/[\w-]+\.svg/g))].sort();
  assert.deepEqual(asked, ["/static/brand/logo-on-dark.svg", "/static/brand/logo.svg"]);
  assert.deepEqual(/@logo path (.+)/.exec(gateway)[1].split(" ").sort(), asked);
});

test("a name of the accounts' stylesheet means the same in every page", async () => {
  // What a page sets goes into every box of it. A colour for the grounds of the whole page was also the width of a column
  // in one page of an invitation, and its text went to the edge.
  const css = await readFile(new URL("../deploy/server/iam/theme.css", import.meta.url), "utf8");
  const kind = (value) => /^(#|white$|currentcolor$|(light-dark|rgb|oklab)\()/i.test(value) ? "colour" : /^((clamp|min|max|calc)\(|-?[\d.]+(px|%|r?em|v[wh])$)/.test(value) ? "length" : null;
  const kinds = {};
  for (const [, name, set, otherwise] of css.matchAll(/(--ok-[\w-]+)(?::\s*([^;{}]+)|,\s*([^();]+(?:\([^()]*\))?)\))/g)) {
    const one = kind((set ?? otherwise).trim());
    if (one) (kinds[name] ??= new Set()).add(one);
  }
  assert.deepEqual([...kinds["--ok-left"]], ["length"]);
  assert.deepEqual(Object.entries(kinds).filter(([, all]) => all.size > 1).map(([name]) => name), []);
});
