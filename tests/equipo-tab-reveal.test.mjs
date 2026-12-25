// The chosen tab of Administración stays in view after the strip changes size: the frame mounts
// after the page's script, so bringing the tab into view only once at load would leave it off screen (#permisos at 390
// px).
// A fake page: a strip with a width and a scroll, tabs at fixed places of its content, and a ResizeObserver whose
// callback the test fires by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FADE, keepRevealed, reveal } from "../modulos/equipo/web/tab-reveal.js";

/** A strip at `x`, `width` wide, whose content is `content` px long; `instant` records how each scroll was asked. */
function strip({ x = 25, width = 340, content = 1100 } = {}) {
  const list = { x, width, scrollLeft: 0, asked: [],
    getBoundingClientRect() { return { left: this.x, right: this.x + this.width }; },
    scrollTo({ left, behavior }) { this.asked.push(behavior); this.scrollLeft = Math.max(0, Math.min(left, content - this.width)); } };
  /** A tab that sits from `from` to `to` px of the strip's content. */
  const tab = (from, to) => ({ getBoundingClientRect: () => ({ left: list.x + from - list.scrollLeft, right: list.x + to - list.scrollLeft }) });
  return { list, tab };
}
const inView = (list, button) => { const box = list.getBoundingClientRect(), r = button.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right; };
class Observer { static made = []; constructor(run) { this.run = run; this.seen = []; Observer.made.push(this); } observe(node) { this.seen.push(node); } }

test("reveal scrolls the strip just enough, with room at the edge, and never animates", () => {
  const { list, tab } = strip(), permissionsTab = tab(734, 822);
  assert.equal(inView(list, permissionsTab), false, "#permisos starts off screen (x759..847 in a strip of x25..365)");
  assert.equal(reveal(list, permissionsTab), true);
  assert.ok(inView(list, permissionsTab));
  assert.equal(permissionsTab.getBoundingClientRect().right, list.x + list.width - FADE, "it rests where the fade ends");
  assert.deepEqual(list.asked, ["instant"]);
  assert.equal(reveal(list, permissionsTab), false, "already in view: nothing moves");
  const first = tab(0, 80); reveal(list, first);
  assert.equal(list.scrollLeft, 0, "the first tab cannot go past the start");
});

test("the strip changes after the load (the frame mounts): the chosen tab is brought back into view", () => {
  Observer.made.length = 0;
  const { list, tab } = strip({ x: 16, width: 358 }), permissionsTab = tab(734, 822), host = {};
  let current = permissionsTab;
  reveal(list, current);                                   // what the page did at load
  assert.ok(inView(list, permissionsTab));
  const observer = keepRevealed(list, () => current, { Observer, also: [host] });
  assert.deepEqual(observer.seen, [list, host], "the strip and the page's host are watched");
  // mount.js wraps the page: the strip is moved (its scroll goes back to the start) and gets another place and width.
  list.scrollLeft = 0; list.x = 25; list.width = 340;
  assert.equal(inView(list, permissionsTab), false, "at first the chosen tab is off screen, with scrollLeft 0");
  observer.run();
  assert.ok(inView(list, permissionsTab), "after the size change the chosen tab is whole in view");
  assert.equal(list.asked.at(-1), "instant", "without animation, whatever the motion preference");
  // Another tab is chosen later, then the window is widened and narrowed: the one of now is followed.
  current = tab(900, 1000); list.width = 600; observer.run(); assert.ok(inView(list, current));
  list.width = 300; observer.run(); assert.ok(inView(list, current));
  current = null; assert.doesNotThrow(() => observer.run(), "no tab chosen yet: nothing to do");
});

test("without ResizeObserver the page keeps what it had", () => {
  const { list, tab } = strip();
  assert.equal(keepRevealed(list, () => tab(0, 10), { Observer: undefined }), null);
});

test("Administración wires it: the tabs watch the strip and the host, besides the load and the fonts", async () => {
  const source = await readFile(new URL("../modulos/equipo/web/admin.js", import.meta.url), "utf8");
  assert.match(source, /import \{ keepRevealed, reveal \} from "\.\/tab-reveal\.js(?:\?v=[\w-]+)?";/);
  assert.match(source, /keepRevealed\(list, \(\) => current, \{ also: \[main\] \}\);/);
  assert.doesNotMatch(source, /list\.scrollLeft\s*[-+]?=/, "one place scrolls the strip");
});
