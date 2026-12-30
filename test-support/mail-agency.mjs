// Two people and their own mail in the invented agency.
import assert from "node:assert/strict";
import { allowMail, READ } from "./company-with-mail.mjs";
import { connector } from "./connected-agents.mjs";

export const REPLY = "mail.reply@1", LIST = "/api/bff/v1/proposals", ANSWER = "Hola, Luis:\n\nSí, el martes a las doce.";

/** Two questions with the same sender, subject and Date header. Only their arrival times distinguish the previews. */
export async function twoQuotes({ mail, read, prepare, list }) {
  const now = new Date();
  now.setUTCSeconds(0, 0);
  const before = new Date(now.getTime() - 40 * 86400_000);
  before.setUTCHours(9, 15);
  const quotes = [
    { at: before, id: "low", text: "Son 100 euros. ¿Lo hacemos?" },
    { at: now, id: "high", text: "Al final son 10.000 euros. ¿Lo hacemos?" },
  ];
  for (const { at, id, text } of quotes) mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: at, raw: [
    "From: Luis Ferrer <luis@panaderia-sol.example>", "To: " + mail.mail.marta, "Reply-To: otro@otro-correo.example",
    "Date: " + now.toUTCString(), "Subject: Presupuesto", "Message-ID: <" + id + "@post.example>", "Content-Type: text/plain; charset=UTF-8", "", text,
  ].join("\r\n") });
  const letters = await read();
  for (const { text } of quotes) {
    const letter = letters.find(one => one.written_outside.text.includes(text));
    assert.equal((await prepare({ ref: letter.id, text: "Sí, adelante." })).status, 200);
  }
  const rows = await list();
  assert.equal(rows.length, 2);
  return quotes.map(({ at, id }) => {
    const proposal = rows.find(row => row.parts[0].reply.received_at === at.toISOString());
    assert.equal(proposal?.subject, "Re: Presupuesto", "the preview gives the mailbox time of " + id);
    return { at, id, proposal };
  });
}

export async function opened(t, start) {
  const wire = connector(), company = await start({ wire });
  t.after(company.close);
  const as = async (who) => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return { api: async (url, method = "GET", body) => {
      const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
      return { status: answer.status, location: answer.headers.get("location"), text, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
    } };
  };
  const [owner, member] = [await as("dueno"), await as("empleado")], users = (await owner.api("/api/admin/people")).body.users;
  [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
  const connect = (who, address) => who.api("/api/buzon/_key/me", "PUT", { address, key: company.mail.keys[address] });
  /** An agent of this person that they let read their mail, on the page of their profile. */
  const agentOf = async (who, write = false) => {
    const one = await wire.connect(company.db, who.id);
    if (write) one.areas.mcp = "write";
    const { reads, proposals } = (await who.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === one.id), read = reads.find(({ id }) => id === READ);
    one.consent = `/api/bff/v1/agents/${one.id}/reads/${read.stamp}`;
    assert.equal((await who.api(one.consent, "PUT")).status, 200);
    if (write) {
      one.propose = `/api/bff/v1/agents/${one.id}/proposals/${proposals.find(({ id }) => id === REPLY).stamp}`;
      assert.equal((await who.api(one.propose, "PUT")).status, 200);
    }
    return one;
  };
  return { ...company, wire, owner, member, connect, agentOf };
}
export async function mailAgency(t, start) {
  const company = await opened(t, start), { member, owner, connect, agentOf, mail, ask } = company;
  await allowMail(owner.api, member.id, owner.id);
  const permissions = async changes => {
    const { version } = (await owner.api("/api/admin/permisos")).body;
    const result = await owner.api("/api/admin/permisos", "PUT", { version, changes });
    assert.equal(result.status, 200, result.text);
  };
  await permissions([member, owner].flatMap(({ id: user_id }) => [["mail", "responder"], ["mcp", "editar"]].map(([app, action]) => ({ kind: "persona", user_id, app, action, clients: "*" }))));
  assert.equal((await connect(member, mail.mail.marta)).status, 200);
  const mine = await agentOf(member, true), read = async (who = "Luis", agent = mine) => (await ask(agent, { operation: READ, who })).body.items;
  const [letter] = await read(), prepare = (input = {}, agent = mine) => ask(agent, { operation: REPLY, input: { ref: letter.id, text: ANSWER, ...input } });
  const list = async (who = member) => (await who.api(LIST)).body.proposals;
  const send = (method = "PUT") => member.api("/api/buzon/_key/send", method);
  const approve = (one, text = ANSWER, person = member, extra = {}) => person.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen, text, ...extra });
  const result = async id => {
    for (let n = 0; n < 120; n++) {
      const row = (await list()).find(one => one.id === id);
      if (row?.state === "ended") return row.parts[0];
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw Error("The reply did not end");
  };
  return { ...company, permissions, mine, read, prepare, list, send, approve, result };
}
