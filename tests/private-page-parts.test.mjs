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
