// The guide is all that an agent reads before it writes a page. What it offers has to be there, and the parts may carry
// nothing that the supervisor of the compiler refuses: every page that uses them would fail.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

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
});

test("the parts load nothing and stay out of the kit of the tools", () => {
  const free = (text, found) => assert.deepEqual(text.match(found) ?? [], []);
  free(looks, /url\(|image-set\(|data:|@import|@plugin|@config/g);
  free(parts, /\bfetch\b|XMLHttpRequest|WebSocket|localStorage|innerHTML/g);
  free(read("devkit/ui/src/index.ts") + read("devkit/ui/src/tokens.css"), /pg-|\/page"/g);
});

test("the full name and phone number wrap on the sheet and on paper despite clipping classes", {
  skip: !process.env.PROFILE_BROWSER_MODULE && "PROFILE_BROWSER_MODULE is missing",
}, async t => {
  const { chromium } = await import(process.env.PROFILE_BROWSER_MODULE);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 3440, height: 1409 } });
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
