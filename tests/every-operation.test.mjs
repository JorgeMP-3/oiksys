import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cards, contract, end, rows, start, table } from "../test-support/operation-rows.mjs";

test("Every operation on a release card has a row, including search and home sources", () => {
  const found = [...rows.keys()].filter(id => id.includes("@"));
  assert.deepEqual(found.sort(), [...cards.keys()].sort());
  for (const [id, op] of cards) {
    const row = rows.get(id);
    assert.equal(row.program, op.dueno);
    assert.equal(row.permission, op.permisos[0]);
    if (op.por_cliente) assert.equal(row.client, "Yes", id);
  }
});

test("Every operation · the contract is exactly the table the cases use", async () => {
  const doc = readFileSync(contract, "utf8");
  assert.equal(doc.slice(doc.indexOf(start), doc.indexOf(end) + end.length), await table(),
    "Run node test-support/operation-rows.mjs and check the changed rows");
});
