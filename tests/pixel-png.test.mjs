// What the portal does with a picture that somebody sends (src/pixel-png.mjs): what it takes, what it keeps, and who waits.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { LIMITS } from "../public/_frame/v1/problems-model.js";
import { pixelPng, pixelPngApart } from "../src/pixel-png.mjs";
import { png } from "../test-support/problems-cases.mjs";

const { dots, bytes, width: most } = LIMITS.picture, side = Math.sqrt(dots), base64 = (o) => png(o).toString("base64");

test("a wide picture fits by its dots, and not by its longest side", () => {
  const wide = pixelPng(base64({ width: most, height: 600 }), LIMITS.picture);
  assert.deepEqual([wide.width, wide.height], [most, 600], "two screens, one beside the other");
  assert.ok(most * 700 > dots);
  assert.equal(pixelPng(base64({ width: most, height: 700 }), LIMITS.picture), null, "each side fits, and the whole does not");
  assert.equal(pixelPng(base64({ width: most + 1, height: 1 }), LIMITS.picture), null);
});

test("one that is sent small and would be kept large is refused", () => {
  // Two rows of noise, one after the other: they are sent once, and a new file would have them written again each time.
  const rows = [0, 1].map(() => Buffer.concat([Buffer.from([0]), randomBytes(side * 4)])), sent = base64({ width: side, height: side, pixels: Buffer.concat(Array.from({ length: side }, (_, i) => rows[i % 2])) });
  assert.ok(sent.length * 0.75 < bytes / 5, "it is let in by what it weighs");
  assert.equal(pixelPng(sent, LIMITS.picture), null);
  assert.ok(pixelPng(base64({ width: side, height: side }), LIMITS.picture).bytes.length < bytes, "one of that size with nothing strange is kept");
});

test("while one is drawn, everybody else is attended, and two at once come out well", async () => {
  const large = base64({ width: side, height: side, pixels: Buffer.concat(Array.from({ length: side }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(side * 4, randomBytes(4))]))) });
  let attended = 0, going = true;
  const next = () => { attended++; if (going) setImmediate(next); };
  setImmediate(next);
  const [first, bad, last] = await Promise.all([pixelPngApart(large, LIMITS.picture), pixelPngApart("AAAA", LIMITS.picture), pixelPngApart(base64({ width: 3, height: 2 }), LIMITS.picture)]);
  going = false;
  assert.ok(attended > 100, `${attended} times`);
  assert.deepEqual(first.bytes, pixelPng(large, LIMITS.picture).bytes, "the same that is drawn here");
  assert.deepEqual([bad, last.width, last.height, Buffer.isBuffer(last.bytes)], [null, 3, 2, true], "one that is not a picture does not stop the next one");
});
