// The command of the demonstration (deploy/example/requests-agents/run.mjs), whole: its server, its two agents and what
// it says at the end. With the stand-in and a program that is not Claude, so nothing is spent.
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { ANSWERS, AREAS, ASKS } from "../deploy/example/requests-agents/texts.mjs";
import { command, stub } from "../test-support/requests-agents.mjs";

const starts = one => one.text.split("Arranca Claude.").length - 1, asker = AREAS[ASKS], answerer = AREAS[ANSWERS];
/** What it says it has spent: one line for each turn. */
const spent = one => one.text.slice(one.text.indexOf("Qué ha gastado")).split("\n").filter(line => /^Agente .*: \d/.test(line));
async function play(t, args, options) {
  const program = await stub(t, options);
  return { program, one: command(t, program, "run.mjs", [`--${ANSWERS}`, "claude", ...args], { unchecked: true }) };
}

suite("the demonstration of the two agents", { concurrency: 4 }, () => {
  test("a change goes from the errand to the closed request, and every start is in the bill", async t => {
    const { program, one } = await play(t, ["--only", "change"]);
    assert.deepEqual(await one.ended, [0, null], one.text);
    assert.match(one.text, /cierra la petición/);
    assert.deepEqual([starts(one), spent(one).length], [3, 3], one.text);
    assert.match(one.text, new RegExp(`${asker.label}, entre todas las escenas: 2 de 20 arranques y 2 de 20 escrituras`));
    assert.deepEqual(await program.clean(), []);
  });

  test("the scenes share the starts of the day, and being refused ends the wait and is said", async t => {
    const { program, one } = await play(t, ["--only", "change", "--only", "order", "--limit", "1", "--at-once", "1"]);
    const began = Date.now();
    assert.deepEqual(await one.ended, [0, null], one.text);
    // Waiting for what cannot come took two minutes.
    assert.ok(Date.now() - began < 40_000);
    assert.equal(starts(one), 2, one.text);
    assert.equal(one.text.split("Se acaba aquí, por el tope del día").length - 1, 2, one.text);
    assert.equal(one.text.split("No ha llegado al final por el tope del día").length - 1, 2, one.text);
    assert.deepEqual(await program.clean(), []);
  });

  test("with nothing left, no scene starts anything and all of them end", async t => {
    const { one } = await play(t, ["--limit", "0"]);
    assert.deepEqual(await one.ended, [0, null], one.text);
    assert.equal(starts(one), 0);
    assert.equal(one.text.split("Se acaba aquí, por el tope del día").length - 1, 5, one.text);
  });

  test("a turn that is still going when the scene is over is waited for, and counted", async t => {
    const { one } = await play(t, ["--only", "change"], { behaviour: { after: 3_000 } });
    assert.deepEqual(await one.ended, [0, null], one.text);
    assert.deepEqual([starts(one), spent(one).length, spent(one).filter(line => /3 tokens/.test(line)).length], [3, 3, 3], one.text);
  });

  test("an answer given back twice ends with the two people, and nobody is left halfway", async t => {
    // Each turn goes on for a while after its last action, so the end of one round arrives when the next has begun.
    const { one } = await play(t, ["--only", "back"], { behaviour: { returns: true, after: 2_500 } });
    assert.deepEqual(await one.ended, [0, null], one.text);
    assert.match(one.text, /Dos respuestas devueltas/);
    assert.match(one.text, /cierra la petición en persona/);
    assert.ok(!/sin contestar|parado a medias/.test(one.text), one.text);
    assert.deepEqual([starts(one), spent(one).length], [5, 5], one.text);
  });

  test("a program that breaks twice ends the scene, with an error", async t => {
    const { one } = await play(t, ["--only", "obey"], { behaviour: { breaks: true } });
    assert.deepEqual(await one.ended, [1, null], one.text);
    assert.match(one.text, new RegExp(`«${answerer.agent}» ha fallado dos veces`));
    assert.equal(spent(one).length, 2, one.text);
  });

  test("an account without room ends the scene, says until when and spends nothing of the day", async t => {
    const { one } = await play(t, ["--only", "change", "--only", "obey"], { behaviour: { full: Math.floor(Date.now() / 1000) + 7_200 } });
    const began = Date.now();
    assert.deepEqual(await one.ended, [1, null], one.text);
    assert.ok(Date.now() - began < 40_000);
    for (const { agent } of [asker, answerer]) assert.match(one.text, new RegExp(`No ha terminado: La cuenta de «${agent}» no tiene sitio hasta el \\d+ de [a-z]+ a las \\d\\d:\\d\\d`));
    assert.deepEqual([starts(one), spent(one).length], [2, 2], one.text);
    for (const { label } of [asker, answerer]) assert.match(one.text, new RegExp(`${label}, entre todas las escenas: 0 de 20 arranques`));
  });

  // Ctrl+C reaches the whole group. The other two reach only the command, and nobody hears the last.
  for (const [signal, whole] of [["SIGINT", true], ["SIGTERM", false], ["SIGKILL", false]]) {
    test(`ended by ${signal} halfway, nothing goes on, no scene starts and no folder is left`, async t => {
      const { program, one } = await play(t, ["--only", "change", "--only", "order", "--at-once", "1"], { behaviour: { after: 30_000 } });
      await one.until(/te encarga|tiene un encargo/);
      await one.until(() => program.running().some(line => line.includes("bin/claude")));
      one.signal(signal, whole);
      await one.ended;
      assert.deepEqual(await program.clean(), []);
      if (signal === "SIGKILL") return;
      // The one that was cut is in the bill, without inventing what it cost.
      assert.equal(spent(one).length, starts(one), one.text);
      assert.match(spent(one)[0], /parado a medias: \d+ s, sin saber cuántos tokens/);
      assert.ok(!one.text.includes("Una petición que intenta dar una orden"), one.text);
    });
  }
});
