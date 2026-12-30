// The rules of the problems people tell that need no screen: what may be sent, and what is said of the browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceOf, LIMITS, oneLine, placeOfProblem, textProblem, titleProblem, written } from "../public/_frame/v1/problems-model.js";
import { placeOfPage } from "../public/_frame/v1/help-model.js";
import { problemRows } from "../public/_frame/v1/home-model.js";
import { perform } from "../public/_frame/v1/work-actions.js";
import T from "../public/_frame/v1/es-help.js";

test("the title is one line, and the text keeps its own", () => {
  assert.equal(oneLine("  No\n veo   nada "), "No veo nada");
  assert.equal(written("\r\nuna\r\ndos\r"), "una\ndos");
  assert.deepEqual(["", "a".repeat(LIMITS.title + 1), "con\u0007pitido", "🙂 bien"].map(titleProblem), ["missing", "invalid", "invalid", null]);
  assert.deepEqual(["", "a\n\tb", "a\u0000", "\ud800", "a".repeat(LIMITS.text + 1)].map(textProblem), [null, null, "invalid", "invalid", "invalid"]);
});

test("the browser is said as a person reads it, and never whole", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", of = (agent, own = {}) => deviceOf({ agent, width: 390, height: 844, ...own }, T.device);
  assert.equal(of(IPHONE), "Safari 26 en iPhone, 390 × 844");
  // The application on the phone does not give the version.
  assert.equal(of(IPHONE.replace(" Version/26.1", "").replace(" Safari/604.1", ""), { installed: true }), "iPhone, 390 × 844, instalado");
  assert.equal(of("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", { touch: 5 }), "Safari 26 en iPad, 390 × 844");
  assert.equal(of("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0"), "Edge 141 en Windows, 390 × 844");
  assert.equal(of("Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36"), "Chrome 141 en Android, 390 × 844");
  assert.equal(of("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"), "Firefox 140 en Linux, 390 × 844");
  assert.equal(of("something/1"), "Otro navegador, 390 × 844");
  assert.ok(of("x".repeat(500)).length <= LIMITS.device);
});

test("the page somebody was in is its name, never what was open in it", () => {
  const items = [["Inicio", "/next/"], ["Clientes", "/next/clientes/"], ["Anuncios", "/anuncios/"], ["Contar un problema", "/next/guias/?ver=problemas"]].map(([label, href]) => ({ label, href }));
  assert.deepEqual(["/next/", "/next/clientes/", "/anuncios/campanas/7", "/next/otra/", null].map((path) => placeOfPage(path, items)), ["Inicio", "Clientes", "Anuncios", null, null]);
});

test("in Inicio, what is told waits for who administers, and an answer is news", () => {
  const item = (what, own = {}) => ({ id: "a", kind: "problem", title: "No guarda", what, from: { id: "1", name: "Mateo" }, text: "Desde ayer", at: "2026-12-24T09:00:00Z", last: "m", ...own });
  const rows = problemRows({ schema_version: "oiksys-problems.v1", items: [item("told"), item("told", { id: "t", kind: "tool" }), item("answered", { id: "b" }), item("solved", { id: "c", from: { name: null } }), item("something-new", { id: "d" }), item("told", { id: "" })], more: 3 }, { page: "/next/guias/" });
  assert.deepEqual(rows.map(({ id, kind, label, context, unread, actions }) => [id, kind, label, context, unread, actions]), [["a", "decision", undefined, "Lo cuenta Mateo", false, ["open"]], ["t", "decision", "Herramienta", "La pide Mateo", false, ["open"]],
    ["b", "notice", undefined, "Mateo te ha contestado", true, ["seen", "open"]], ["c", "notice", undefined, "Alguien lo da por resuelto", true, ["seen", "open"]]]);
  assert.deepEqual([rows[0].href, rows.more], [placeOfProblem("/next/guias/", "a"), [{ id: "problems", href: "/next/guias/?ver=problemas" }]]);
  assert.throws(() => problemRows({ items: [] }, { page: "/" }));
});

test("«Visto» says up to which message they have seen", async () => {
  const sent = [], send = async (...asked) => { sent.push(asked); return { status: 200, body: {} }; };
  assert.equal((await perform(send, "seen", { source: "problems", id: "a", last: "m" })).ok, true);
  await perform(send, "seen", { source: "agents", id: "n" });
  // The method is said, and nothing else: only a yes goes on when the page is left (work-actions.js).
  assert.deepEqual(sent, [["/api/problems/v1/a/seen", { last: "m" }, "POST"], ["/api/agentes/v2/notices/n/read", {}, "POST"]]);
});
