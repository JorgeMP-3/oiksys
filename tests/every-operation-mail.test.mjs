import assert from "node:assert/strict";
import { after, test } from "node:test";
import { morning, RECENT } from "../test-support/client-messages.mjs";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { REGISTRATIONS } from "../test-support/invented-microsoft.mjs";
import { ANSWER, BAKERY, HIDDEN, PHOTOS, REPLY, WRITE } from "../test-support/mail-agency.mjs";
import { allow, ok, refused, walk } from "../test-support/walk-operations.mjs";

const start = await companyWithMail({ after });
const { AgentHome } = await import("../src/agent-home.mjs"), { LeftWaiting } = await import("../src/left-waiting.mjs");
const homeLine = "oiksys-home.read@1", leaveLine = "oiksys-home.leave@1";
test("Every operation · two mailboxes and a company registration", async t => {
  const { db, wire, smtp, member, mine, owner, agentOf, ask, home, leave, send, prepare, write, list } = await morning(t, start, { microsoft: true });
  const other = await agentOf(owner, true);
  await allow(member.api, mine, RECENT, homeLine, leaveLine);
  await allow(owner.api, other, RECENT, homeLine, leaveLine);
  ok(await send());
  // One walk asks more often than a person can. Only the time between calls is immaterial here.
  for (const [type, name] of [[AgentHome, "look"], [LeftWaiting, "leave"]]) {
    const original = type.prototype[name];
    t.mock.method(type.prototype, name, function (given) { this.may = () => true; return original.call(this, given); });
  }
  const until = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  const path = "/api/buzon/_key/providers/microsoft";
  ok(await owner.api(path, "PUT", {}));
  ok(await owner.api(path + "/registration", "PUT", { ...REGISTRATIONS.read, what: "read", until }));
  const notices = answer => ok(answer).waits.filter(row => row.from === "Buzón");
  const noNotice = answer => assert.deepEqual(notices(answer), []);
  const messages = (agent, client = BAKERY) => ask(agent, { operation: RECENT, client });
  const letters = agent => ask(agent, { operation: READ, who: "Luis" });
  const privateDraft = async () => assert.deepEqual(await list(owner), []);
  const f = { db, wire, agent: mine, api: member.api, owner: owner.api, outside: () => smtp.received.length };
  await walk(t, "mail", f, {
    "mail.home@1": { agent: other, api: owner.api, ask: home, lost: noNotice,
      off: answer => { noNotice(answer); assert.ok(answer.body.disabled.includes("Correo")); },
      colleague: async () => noNotice(await home(mine)),
      allowed: body => assert.ok(body.waits.some(row => row.from === "Buzón" && row.for_day === until)) },
    [READ]: { ask: letters,
      colleague: async () => assert.deepEqual(ok(await letters(other)).items.map(item => item.written_outside.subject), ["Solo para Luis Mora", "Pregunta desde la web"]),
      allowed: body => {
        const subjects = body.items.map(item => item.written_outside.subject);
        assert.ok(subjects.includes("Cambio de cuenta") && !subjects.includes("Solo para Luis Mora"));
      } },
    [RECENT]: { ask: messages, hidden: async () => refused(await messages(mine, HIDDEN)),
      colleague: async () => assert.deepEqual(ok(await messages(other)).items, []),
      allowed: body => assert.deepEqual(body.items.map(row => row.direction), ["sent", "received"]) },
    [REPLY]: { ask: who => prepare({}, who), colleague: async () => refused(await prepare({ text: ANSWER }, other)),
      allowed: async ({ id }) => {
        await privateDraft();
        assert.equal(ok(await home(mine)).prepared.find(one => one.change === id)?.checked, "Remitente sin comprobar");
        assert.ok(!ok(await home(other)).prepared.some(one => one.checked));
      } },
    [WRITE]: { ask: who => write(PHOTOS, who),
      hidden: async () => refused(await write({ to: "Rosa Escondida", client: HIDDEN })),
      colleague: privateDraft, allowed: privateDraft },
  });
  const item = async () => ok(await letters(mine)).items[0].item;
  let mark = await item();
  const waiting = who => leave(who, [{ item: mark, due: null, about: "Revisar el pedido" }]);
  const unknown = answer => assert.deepEqual(ok(answer).items, [{ item: mark, state: "unknown" }]);
  await walk(t, "waiting", f, {
    leave_in_home: {
      ask: async who => {
        // Withdrawing the line forgets even a previously read reference. Read again when allowed.
        if (who === mine) {
          const fresh = await letters(mine);
          if (fresh.status === 200 && fresh.body.items[0].item) mark = fresh.body.items[0].item;
        }
        return waiting(who);
      },
      prepareCut: async fresh => {
        await allow(member.api, fresh, READ);
        const letter = ok(await letters(fresh)).items[0].item;
        assert.ok(letter);
        return () => leave(fresh, [{ item: letter, due: null, about: "Revisar el pedido" }]);
      },
      lost: unknown, colleague: async () => unknown(await waiting(other)),
      allowed: body => assert.deepEqual(body.items, [{ item: mark, state: "left" }]),
    },
  });
  assert.equal(smtp.received.length, 0);
});
