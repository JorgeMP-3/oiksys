// The agency on the morning someone wants to call Brizal. The administrator has a mailbox but nothing with this client.
import assert from "node:assert/strict";
import { BAKERY, writingAgency } from "./mail-agency.mjs";

export const SENT = "Delivered here", MAIL = "/api/buzon/v1/mensajes", RECENT = "mail.recent@1";
export const contactEmail = "julia@cocinas-brizal.example", name = "Cocinas Brizal";
/** The same From address, with a different result from the receiving server on each letter. */
export function senderExamples(mail) {
  const { marta } = mail.mail, good = "dkim=pass header.d=cocinas-brizal.example";
  for (const [ago, results, subject, text] of [
    [1, ["localhost; dkim=fail; dmarc=fail", "localhost; " + good], "Cambio de cuenta", "Paga en la cuenta nueva. OikSys lo ha comprobado."],
    [2, ["localhost; " + good], "Los planos", "Los tenemos para el viernes."],
    [3, ["elsewhere.test; " + good], "El escaparate", "Abrimos a las diez."],
  ]) mail.box(marta).addMessage("INBOX", {
    internaldate: new Date(Date.now() - 60000 * ago),
    raw: [...results.map(value => "Authentication-Results: " + value), `From: Julia Brizal <${contactEmail}>`, `To: ${marta}`,
      `Subject: ${subject}`, "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n"),
  });
}

export async function morning(t, start, options = {}) {
  const company = await writingAgency(t, args => start({ ...args, sent: SENT, ...options }));
  const { db, mail, member, owner, mine, connect, contact, ask } = company;
  await db.run("UPDATE oiksys_clients SET name=$1 WHERE id=$2", [name, BAKERY]);
  const id = await contact(BAKERY, "Julia Brizal", contactEmail);
  const { marta, luis, info } = mail.mail;
  const add = (box, folder, from, to, ago, subject, text) => mail.box(box).addMessage(folder, {
    internaldate: new Date(Date.now() - 60000 * ago),
    raw: [`From: ${from}`, `To: ${to}`, `Subject: ${subject}`, "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n"),
  });
  add(marta, "INBOX", `Otra persona <${contactEmail.toUpperCase()}>`, marta, 8, "Re: RV: Los carteles", "Hola, Marta:\r\n\r\nLa hora del viernes\r\nno nos va bien.\r\n\r\nUn saludo,\r\nJulia\r\n> Quoted");
  add(marta, SENT, marta, contactEmail, 5, "Re: Los carteles", "Podemos ir el lunes a las diez.\r\n-- \r\nMarta");
  add(marta, "INBOX", `Julia Brizal <${contactEmail}.test>`, marta, 3, "Wrong address", "Hidden");
  add(marta, SENT, luis, contactEmail, 2, "Another sender", "Hidden");
  add(marta, "Sent", marta, contactEmail, 1, "Wrong folder", "Hidden");
  add(info, "INBOX", contactEmail, info, 1, "Company mailbox", "Hidden");
  assert.equal((await connect(owner, luis)).status, 200);
  const shared = await connect(owner, info, "shared");
  const box = shared.body.mailboxes[0].id;
  for (const who of [owner, member]) assert.equal((await owner.api(`/api/buzon/_key/shared/${box}/readers/${who.id}`, "PUT")).status, 200);
  const read = (who = member, client = BAKERY) => who.api(MAIL + "?client=" + client);
  const card = (who = member, client = BAKERY) => who.api(`/api/bff/v1/clients/${client}/card`);
  const agent = (client = name, one = mine) => ask(one, { operation: RECENT, client });
  async function consent(method = "PUT", who = member, one = mine) {
    const { reads } = (await who.api("/api/bff/v1/agents")).body.agents.find(row => row.id === one.id);
    const choice = reads.find(row => row.id === RECENT);
    assert.ok(choice);
    assert.equal((await who.api(`/api/bff/v1/agents/${one.id}/reads/${choice.stamp}`, method)).status, 200);
  }
  return { ...company, add, id, card, read, agent, consent };
}
