// The frame's brand (#1270): the company that runs the installation goes first, OikSys under it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { brandLockup, entryPage, frameChrome, frameDocument, installation, notFoundPage } from "../src/render-frame.mjs";

const LOCKUP = '<svg class="ok-lockup" role="img" aria-label="OikSys"></svg>';
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 5"><path d="M0 0h10v5H0z"/></svg>';
const site = (installation) => ({ installation: { name: "Acme & Co", theme: "oiksys", ...installation } });

test("with a logo of the installation, it is the only logo and the product is named under it as text", () => {
  const brand = brandLockup({ site: site({ logo: "/brand/acme/logo.svg" }), lockup: LOCKUP, logo: LOGO });
  assert.match(brand, /^<span class="ok-brandset"><svg class="ok-company-logo" role="img" aria-label="Acme &amp; Co" xmlns=/);
  // Only the company's logo; the product's name under it as text, with no symbol.
  assert.ok(brand.endsWith('<span class="ok-brand-by">{marca}</span></span>'));
  assert.ok(!brand.includes("ok-lockup") && brand.match(/<svg/g).length === 1, "no logo of the product beside the company's");
  const { rail } = frameChrome({ site: site({ logo: "/brand/acme/logo.svg" }), lockup: brand });
  assert.ok(!rail.includes("ok-inst"), "the chip would say the company twice");
});

test("without a logo the frame stays as it was: OikSys alone and the company in its chip", () => {
  assert.equal(brandLockup({ site: site({}), lockup: LOCKUP, logo: "" }), LOCKUP);
  const { rail } = frameChrome({ site: site({}), lockup: LOCKUP });
  assert.match(rail, /<div class="ok-inst">.*Acme &amp; Co/);
});

test("the logo is only an SVG of the site under /brand/, and only SVG text is inlined", () => {
  for (const logo of ["https://example.invalid/logo.svg", "/brand/../secret.svg", "/brand/logo.png", "//host/brand/a.svg", "/_frame/v1/brand/a.svg", 7, null]) {
    assert.equal(installation(site({ logo })).logo, "", String(logo));
    assert.equal(brandLockup({ site: site({ logo }), lockup: LOCKUP, logo: LOGO }), LOCKUP, String(logo));
  }
  assert.equal(brandLockup({ site: site({ logo: "/brand/acme/logo.svg" }), lockup: LOCKUP, logo: "<p>not an svg</p>" }), LOCKUP);
});

test("this installation's logo exists, follows the theme and carries nothing the CSP refuses", async () => {
  const { installation: own } = JSON.parse(await readFile(new URL("../deploy/example/site.json", import.meta.url), "utf8"));
  const path = installation({ installation: own }).logo;
  assert.equal(path, "/brand/company/logo.svg");
  const svg = await readFile(new URL(`../deploy/example/public${path}`, import.meta.url), "utf8");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. ]+">/);
  assert.ok(svg.includes('fill="currentColor"'), "its dark shapes follow light and dark");
  assert.doesNotMatch(svg, /style=|<style|<script|\son\w+=|href=|url\(/i);
});

test("with a logo, the tab's icon is the company's and the entry page drops the product's disc; without one, the frame's", () => {
  const MARK = '<svg class="ok-entry-disc" aria-hidden="true"></svg>';
  const own = site({ logo: "/brand/acme/logo.svg" }), brand = brandLockup({ site: own, lockup: LOCKUP, logo: LOGO });
  const pages = (s, lockup) => [entryPage({ site: s, lockup, mark: MARK }), notFoundPage({ site: s, lockup }), frameDocument({ site: s, lockup, title: "T", current: "home", main: "", script: "/x.js" })];
  for (const page of pages(own, brand)) {
    assert.match(page, /<link rel="icon" href="\/brand\/favicon\.svg" type="image\/svg\+xml">\n<link rel="icon" href="\/brand\/favicon-32\.png" sizes="32x32" type="image\/png">\n<link rel="apple-touch-icon" href="\/brand\/apple-touch-icon\.png">/);
    assert.ok(!page.includes("/_frame/v1/brand/") && !page.includes("ok-entry-disc") && !page.includes("ok-lockup"));
  }
  const [entry, , inside] = pages(site({}), LOCKUP);
  assert.ok(entry.includes(MARK) && entry.includes('href="/_frame/v1/brand/favicon.svg"') && inside.includes('href="/_frame/v1/brand/favicon.svg"'));
});
