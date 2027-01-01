// The guide is all that an agent reads before it writes a page. What it offers has to be there, and the parts may carry
// nothing that the supervisor of the compiler refuses: every page that uses them would fail.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countItems } from "../deploy/rebuild/draft/count.ts";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const [, guide] = /^GUIDE = """([\s\S]*?)"""/m.exec(read("mcp/plane_mcp/tools/pages.py"));
const parts = read("deploy/rebuild/draft/page.tsx"), looks = read("deploy/rebuild/draft/page.css");
const exported = [...parts.matchAll(/^export function (\w+)/gm)].map(([, name]) => name);

test("the guide and the parts of a private page say the same", () => {
  assert.ok(exported.length > 5);
  for (const name of exported) assert.match(guide, new RegExp("^(?:\\w+ > )?" + name + " \\{|> " + name + " \\{|^" + name + " > ", "m"), name + " is not in the guide");
  const used = [...guide.matchAll(/import \{([^}]+)\} from "\.\/page"/g)].flatMap(([, names]) => names.split(",").map(name => name.trim()));
  assert.ok(used.length);
  assert.deepEqual(used.filter(name => !exported.includes(name)), []);
  assert.match(read("deploy/rebuild/draft.mjs"), /const imports = \[[^\]]*"\.\/page"/);
  assert.match(read("deploy/server/Dockerfile"), /^COPY deploy\/rebuild\/draft draft\/src$/m);
  assert.ok(guide.includes("home.count(item => !item.withdrawn && item.for_day === home.today)"));
});

test("only complete reads have a count, even when a filter leaves no rows", () => {
  const ready = { status: "ready", message: "", items: [{ for_day: "2027-01-01" }, { for_day: null }] };
  const today = item => item.for_day === "2027-01-01";
  assert.equal(countItems(ready), 2);
  assert.equal(countItems(ready, today), 1);
  assert.equal(countItems(ready, () => false), 0);
  assert.equal(countItems({ ...ready, items: [] }), 0);
  for (const missing of [{ status: "loading" }, { status: "error" }, { message: "Faltan tareas" }, { unavailable: ["one"] }]) {
    const read = { ...ready, ...missing };
    assert.equal(countItems(read), null);
    assert.equal(countItems(read, today), null);
    assert.equal(countItems({ ...read, items: [] }), null);
  }
});

test("the parts load nothing and stay out of the kit of the tools", () => {
  const free = (text, found) => assert.deepEqual(text.match(found) ?? [], []);
  free(looks, /url\(|image-set\(|data:|@import|@plugin|@config/g);
  free(parts, /\bfetch\b|XMLHttpRequest|WebSocket|localStorage|innerHTML/g);
  free(read("devkit/ui/src/index.ts") + read("devkit/ui/src/tokens.css"), /pg-|\/page"/g);
});

const withBrowser = { skip: !process.env.PROFILE_BROWSER_MODULE && "PROFILE_BROWSER_MODULE is missing" };
async function preview(t) {
  const { chromium } = await import(process.env.PROFILE_BROWSER_MODULE);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  return browser.newPage({ viewport: { width: 3440, height: 1409 } });
}

test("three sheets fit three A4 pages even when the printer gives fewer pixels per millimetre", withBrowser, async t => {
  const page = await preview(t);
  const sheet = '<section class="pg-sheet"><div><div class="pg-place"><div>Una etiqueta</div></div></div></section>';
  await page.setContent(`<!doctype html><style>${looks}</style><div class="pg-sheets">${sheet.repeat(3)}</div>`);
  await page.emulateMedia({ media: "print" });
  for (const width of [673, 718]) {
    const sizes = await page.locator(".pg-sheets").evaluate((desk, width) => {
      desk.style.width = width + "px";
      return [...desk.children].map(node => [node.offsetWidth, node.offsetHeight, getComputedStyle(node).breakAfter,
        Math.round(Number(getComputedStyle(node.firstElementChild).zoom) * 100)]);
    }, width);
    assert.deepEqual(sizes, [1, 2, 3].map(i => [width, Math.round(width * 276 / 190), i === 3 ? "auto" : "page", width === 673 ? 94 : 100]));
  }
});

test("the full name and phone number wrap on the sheet and on paper despite clipping classes", withBrowser, async t => {
  const page = await preview(t);
  // As in the sheet from a real agent, clipping in a child hid the overflow from Place.
  // Use a narrow column even when print metrics would let the complete number fit on screen.
  const text = "Sergio Calvo · 600 000 003";
  await page.setContent(`<!doctype html><style>${looks}
    .truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .line-clamp-1 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; }
    .clip { overflow: clip !important; white-space: nowrap !important; }
    .column { width: 37mm; font-size: 11pt; }
  </style><section class="pg-sheet"><header class="column truncate">${text}</header>
    <div><div class="pg-place"><div><div class="column clip">
      ${["truncate", "line-clamp-1", "clip"].map(name => `<div class="${name}">${text}</div>`).join("")}
    </div></div></div></div>
  </section>`);
  for (const media of ["screen", "print"]) {
    await page.emulateMedia({ media });
    const full = await page.locator("header, .column > div").evaluateAll(nodes => nodes.map(node => {
      const area = node.getBoundingClientRect(), text = document.createRange();
      text.selectNodeContents(node);
      const lines = [...text.getClientRects()];
      return lines.length > 1 && lines.every(line => line.right <= area.right + 1 && line.bottom <= area.bottom + 1);
    }));
    assert.deepEqual(full, [true, true, true, true], media);
  }
});

test("fitted names start beside the phone in a row and stay centred on stickers", withBrowser, async t => {
  assert.match(parts, /data-cols=\{cols\}/);
  const page = await preview(t);
  await page.setContent(`<!doctype html><style>${looks}</style>
    <div class="pg-sheets"><section class="pg-sheet"><div><div class="pg-place">
      <div style="display:grid;grid-template-columns:1fr 1fr;height:120px">
        <span class="pg-fit"><span class="pg-fit-box"><span class="pg-fit-text">Autoescuela Timón</span></span></span>
        <span class="phone">600 000 003</span>
      </div>
    </div></div></section></div>`);
  for (const media of ["screen", "print"]) {
    await page.emulateMedia({ media });
    for (const cols of [1, 2]) {
      const offset = await page.locator(".pg-sheets").evaluate((sheet, cols) => {
        sheet.dataset.cols = cols;
        const name = sheet.querySelector(".pg-fit-text").getBoundingClientRect();
        const cell = sheet.querySelector(".phone").getBoundingClientRect();
        return name.top - cell.top - (cols === 1 ? 0 : (cell.height - name.height) / 2);
      }, cols);
      assert.ok(Math.abs(offset) < 1, `${media}, ${cols} columns, off by ${offset}px`);
    }
  }
});
