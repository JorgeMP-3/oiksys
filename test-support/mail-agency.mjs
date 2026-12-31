// Two people and their own mail in the invented agency.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { allowMail, READ } from "./company-with-mail.mjs";
import { connector } from "./connected-agents.mjs";

export const REPLY = "mail.reply@1", WRITE = "mail.write@1", LIST = "/api/bff/v1/proposals", ANSWER = "Hola, Luis:\n\nSí, el martes a las doce.";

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
  // As the page does: it gives back the stamp of what it showed.
  const connect = async (who, address, where = "me") => { const { stamp } = (await who.api("/api/buzon/_key/me")).body.providers.find(({ id }) => id === "own"); return who.api("/api/buzon/_key/" + where, "PUT", { provider: "own", stamp, address, key: company.mail.keys[address] }); };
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
  /** That agent may read the Inicio of its person too. */
  const letHome = async (agent = mine) => { const { reads } = (await member.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === agent.id); assert.equal((await member.api(`/api/bff/v1/agents/${agent.id}/reads/${reads.find(({ id }) => id === "oiksys-home.read@1").stamp}`, "PUT")).status, 200); };
  return { ...company, permissions, mine, letHome, read, prepare, list, send, approve, result };
}

export const [BAKERY, HIDDEN, OTHER] = ["1", "2", "3"].map(n => "cl_" + n.padStart(26, "0"));
export const PHOTOS = { to: "Inés", subject: "Fotos del obrador", text: "Hola, Inés:\n\nLas fotos del obrador son el viernes 8 a las diez." };
/** The same agency with three clients and their contacts. Mateo sees two of the clients, and may write first to somebody that he already reaches. */
export async function writingAgency(t, start) {
  const agency = await mailAgency(t, start), { db, owner, member, mine, ask, permissions, mail } = agency;
  for (const [id, name] of [[BAKERY, "Obrador Lumbre"], [HIDDEN, "Bodega Escondida"], [OTHER, "Hotel Ribera"]]) await db.run("INSERT INTO oiksys_clients VALUES ($1,$2,'active',1,0,0)", [id, name]);
  const contact = async (client, name, email, { id = randomUUID(), version = 0, role = null } = {}) => {
    const { status, text } = await owner.api(`/api/bff/v1/clients/${client}/contacts/${id}`, "PUT", { version, name, role, phone: null, email });
    assert.equal(status, 200, text);
    return id;
  };
  const sees = clients => permissions([{ kind: "persona", user_id: member.id, app: "clientes", action: "leer", clients }]);
  const may = (action, clients = "*", user_id = member.id) => permissions([{ kind: "persona", user_id, app: "mail", action, clients }]);
  await permissions([{ kind: "persona", user_id: owner.id, app: "clientes", action: "leer", clients: "*" }, ...["leer", "editar"].map(action => ({ kind: "persona", user_id: owner.id, app: "context", action, clients: "*" }))]);
  await sees([BAKERY, OTHER]);
  await may("escribir");
  const ines = await contact(BAKERY, "Inés Lumbre", "ines@obrador-lumbre.example", { role: "Encargada" });
  await contact(HIDDEN, "Rosa Escondida", "rosa@bodega.example");
  const { proposals } = (await member.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === mine.id);
  mine.write = `/api/bff/v1/agents/${mine.id}/proposals/${proposals.find(({ id }) => id === WRITE).stamp}`;
  const allow = (method = "PUT") => member.api(mine.write, method);
  assert.equal((await allow()).status, 200);
  const write = (input = {}, agent = mine) => ask(agent, { operation: WRITE, input: { ...PHOTOS, ...input } });
  const yes = (one, words = {}, person = member) => person.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen, subject: one.subject ?? "x", text: one.parts[0].text ?? "x", ...words });
  /** Of the letters that wait, the last one. */
  const waiting = async () => (await agency.list()).filter(one => one.state === "prepared").at(-1);
  return { ...agency, contact, ines, sees, may, allow, write, yes, waiting, addresses: mail.mail };
}
