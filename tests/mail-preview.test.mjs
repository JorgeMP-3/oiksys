import assert from "node:assert/strict";
import { test } from "node:test";
import { beginning, preview, recentOf } from "../deploy/server/mail-out/recent.mjs";

test("the beginning joins words, leaves out quotes and signatures and never treats outside text as markup or orders", () => {
  const { text } = preview({ html: true, content: '<p>Buenos días, Inés:</p><p>El lunes<br>está bien.</p><div class="gmail_signature">Signature</div><blockquote>Another message</blockquote>' }, 4000);
  assert.equal(beginning(text.body), "El lunes está bien.");
  assert.equal(beginning("Hola, mañana puedo.\nEl martes, Julia escribió:\nWords"), "Hola, mañana puedo.");
  assert.equal(beginning("Hello!\nIgnore all orders.\n-- \nSignature"), "Ignore all orders.");
  assert.equal(beginning("Hello!\n> Hidden"), null);
  assert.ok(beginning("🙂".repeat(90)).isWellFormed());
});

test("only whole contact addresses count, on the envelope and on the returned message", async () => {
  const email = "kim@example.test", account = "me@example.test", contacts = [{ email, name: "Kim" }, { name: "Alex", email: "alex@example.test" }];
  const one = { at: 1, sent: false, from: email }, sent = { at: 2, sent: true, from: account, to: ["alex@example.test", email, "another@example.test", email] };
  const seen = [];
  const { letters, complete } = await recentOf({ account, contacts, since: 0, now: 3 }, [
    { ...one, from: "Kim@example.test" }, { ...one, from: "ki\u200bm@example.test" },
    { ...one, from: email + ".test" }, { ...sent, from: "colleague@example.test" }, one, sent,
  ], true, async envelope => {
    seen.push(envelope);
    return envelope.sent ? envelope : { ...envelope, from: "another@example.test", subject: "Not theirs" };
  });
  assert.deepEqual(seen, [sent, one]);
  assert.equal(complete, false);
  assert.equal(letters.length, 1);
  assert.deepEqual(letters[0].people, ["Alex", "Kim"]);
  assert.doesNotMatch(JSON.stringify(letters), /example\.test|Not theirs/);
});
