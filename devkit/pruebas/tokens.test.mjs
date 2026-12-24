import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COPY, inCore, shellTokens } from "../scripts/tokens.mjs";

const values = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();

test("the kit's copy of the shell tokens has the shell's values", { skip: !inCore && "needs the OikSys repository (public/_shell)" }, () => {
  assert.equal(values(readFileSync(COPY, "utf8")), values(shellTokens()));
});
