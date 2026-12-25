// The focus every component of @oiksys/ui draws. `outline-none` alone leaves later outlines without a style in
// Tailwind 4: they compute to a width that nobody sees.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the focus ring draws its outline, not only its halo", () => {
  const ring = /export const focusRing =\s*"([^"]+)"/.exec(readFileSync(new URL("../ui/src/cn.ts", import.meta.url), "utf8"))[1].split(" ");
  for (const c of ["focus-visible:outline-2", "focus-visible:outline-solid", "focus-visible:outline-focus"]) assert.ok(ring.includes(c), c);
});
