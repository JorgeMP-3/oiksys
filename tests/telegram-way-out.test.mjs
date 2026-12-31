// What the way out of the bot does with a notice (docs/contracts/oiksys-telegram-v1.md, section 4): only the portal can ask for one, once, and its words are its own.
import assert from "node:assert/strict";
import test from "node:test";
import { companyWithTelegram, linked, ME } from "../test-support/company-with-telegram.mjs";

const start = await companyWithTelegram(test);

test("A notice says that somebody waits and where, and nothing else", { timeout: 90_000 }, async (t) => {
  const company = await linked(t, start, { times: { work: 400 } }), { own, signer, member, owner, phone, permit, register } = company;
  const { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  const ask = async (pass, method = "POST") => { const answer = await fetch(own + "/internal/notice", { method, headers: pass ? { "x-oiksys-identity": pass } : {} }); return [answer.status, await answer.json()]; };
  const notice = (who = member) => ask(signer.notice("telegram", who.id)), count = () => phone.to(2).length, before = count();
  assert.deepEqual(await notice(), [200, { sent: true }]);
  const last = phone.sent.at(-1);
  assert.deepEqual(last, { chat_id: 2, text: `Alguien espera tu respuesta en OikSys\n${PUBLIC_ORIGIN}/pendiente/`, link_preview_options: { is_disabled: true } });
  assert.equal(count(), before + 1);
  // One pass is good for one, and no other pass is good for any.
  const pass = signer.notice("telegram", member.id);
  assert.equal((await ask(pass))[0], 200);
  assert.equal((await ask(pass))[0], 403);
  assert.equal((await ask(null))[0], 401);
  assert.equal((await ask(signer.notice("telegram", member.id, Date.now() - 20_000)))[0], 401);
  assert.equal((await ask(signer.notice("telegram", member.id), "GET"))[0], 405);
  for (const more of [{}, { canal: "agent", connection_id: member.id, operation: "telegram.say@1" }]) {
    const { token } = signer.issue({ user: { id: member.id, member_type: "team", email: null, email_verified: false, language: "es" }, authorization_version: "a".repeat(64), audience: "telegram", startedAt: Date.now(), ...more });
    assert.equal((await ask(token))[0], 401);
  }
  // What Telegram surely did not take, and what nobody knows.
  const total = count();
  phone.faults.sendMessage = 500;
  assert.equal((await notice())[0], 503);
  phone.faults.sendMessage = (given, key) => [404, { ok: true, result: key }];
  assert.equal((await notice())[0], 503);
  phone.faults.sendMessage = 400;
  assert.deepEqual(await notice(), [200, { mail: true }]);
  assert.equal(count(), total);
  phone.faults.sendMessage = "cut";
  assert.equal((await notice())[0], 503);
  phone.faults.sendMessage = "echo";
  assert.equal((await notice())[0], 503);
  assert.equal(count(), total + 2, "it left, and nobody knows");
  phone.faults = {};
  // They blocked the bot: their notices go by mail until they link it again.
  phone.blocked.add(2);
  assert.deepEqual(await notice(), [200, { mail: true }]);
  assert.equal((await member.api(ME)).body.state, "blocked");
  phone.blocked.clear();
  assert.deepEqual(await notice(), [200, { mail: true }]);
  await company.link(member, 2, "Mateo");
  assert.deepEqual(await notice(), [200, { sent: true }]);
  // Without a link, without the permission, or for somebody that is not there.
  await member.api(ME, "DELETE");
  assert.deepEqual(await notice(), [200, { mail: true }]);
  assert.deepEqual(await notice({ id: "00000000-0000-4000-8000-000000000001" }), [200, { mail: true }]);
  await permit([owner.id, "telegram", "leer", []]);
  assert.deepEqual(await notice(owner), [200, { mail: true }]);
  await permit([owner.id, "telegram", "leer"]);
  await company.link(owner, 1);
  // Too many: nothing is asked for until the moment that Telegram says.
  phone.faults.sendMessage = { status: 429, after: 1 };
  assert.deepEqual(await notice(owner), [200, { retry: true }]);
  phone.faults = {};
  const asked = phone.asked.filter((one) => one === "sendMessage").length;
  assert.deepEqual(await notice(owner), [200, { retry: true }]);
  assert.equal(phone.asked.filter((one) => one === "sendMessage").length, asked);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(await notice(owner), [200, { sent: true }]);
  // The key was taken away: no bot, and by mail.
  phone.revoke();
  assert.deepEqual(await notice(owner), [200, { mail: true }]);
  await register();
  assert.deepEqual(await notice(owner), [200, { sent: true }]);
});
