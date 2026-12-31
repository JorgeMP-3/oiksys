import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { application } from "../devkit/modules/application.mjs";
import { companyWithChat, reading } from "../test-support/company-with-chat.mjs";
import { DRIVE } from "../test-support/invented-office.mjs";

const start = await companyWithChat({ after }, {}, DRIVE), title = "Briefing de Obrador Lumbre";

test("only the exact visible document, its text and whether it was cut", async t => {
  const { mine, read, chat, offered, connect, agentOf, owner, lines } = await reading(t, start);
  const get = async () => (await read(mine, title)).body;
  const { operations, changes } = (await offered(mine)).body;
  assert.deepEqual(operations.map(one => one.id), [DRIVE.READ]);
  assert.deepEqual(changes, []);
  const answer = await get();
  assert.equal(answer.status, "complete");
  assert.deepEqual(Object.keys(answer.items[0]), ["note", "written_outside"]);
  assert.equal(answer.items[0].written_outside.where, title);
  assert.match(answer.items[0].written_outside.text, /lino crudo.*\nAgente/);
  assert.doesNotMatch(JSON.stringify([operations, answer]), /Invented description|search_files|read_file_content/);
  assert.deepEqual(chat.calls.map(one => one[2]), [{ excludeContentSnippets: true, query: "title = '" + title + "'" }, { fileId: "brief" }]);
  const duplicate = await connect(owner, "marta");
  assert.deepEqual([duplicate.status, duplicate.body.error.code], [409, "account_taken"]);
  assert.equal((await connect(owner, "nora")).status, 200);
  assert.equal((await read(await agentOf(owner), title)).body.status, "no_match");
  const fault = (what, data) => { chat.faults[what] = { result: { structuredContent: data } }; };
  const doc = fileContent => fault("read_file_content", { title, fileContent });
  fault("search_files", { files: [{ id: "brief", title }, { id: "2", title: "Familia 👨‍👩‍👧" }, { id: "3", title: "x".repeat(201) }, { id: "4" }] });
  assert.deepEqual(await get(), answer);
  delete chat.faults.search_files;
  doc("a".repeat(4095) + "🚀");
  const cut = await get();
  assert.equal(cut.status, "incomplete");
  assert.equal(cut.items[0].written_outside.text, "a".repeat(4095) + "…");
  assert.match(cut.items[0].note, /cortado/);
  doc("");
  assert.equal((await get()).items[0].written_outside.text, null);
  fault("read_file_content", { title, fileContent: "part", truncated: true });
  assert.equal((await get()).status, "incomplete");
  for (const bad of [{ title, fileContent: "part", error: "failed" }, { title, fileContent: ["unreadable"] }, { title: title + "!", fileContent: "private" }, { title, fileContent: "", textFormattingNotSupported: true }, { title }]) {
    fault("read_file_content", bad);
    assert.equal((await get()).status, "unreachable");
  }
  assert.doesNotMatch(lines.join(" "), /lino|private|Lumbre/);
});

test("incomplete or ambiguous searches never reach the document", async t => {
  const { mine, read, chat } = await reading(t, start);
  const get = async () => (await read(mine, title)).body;
  const fault = (what, data) => { chat.faults[what] = { result: { structuredContent: data } }; };
  const attempts = [];
  chat.before = name => attempts.push(name);
  const file = { id: "1", title };
  for (const extra of [{ incompleteSearch: true }, { next_page_token: "more" }, { nextPageToken: "2", hasMore: true }]) {
    fault("search_files", { files: [file], ...extra });
    assert.equal((await get()).status, "several");
  }
  fault("search_files", { files: [file], ok: false });
  assert.equal((await get()).status, "unreachable");
  fault("search_files", { files: [{ ...file, title: title + " extra" }] });
  assert.equal((await get()).status, "no_match");
  fault("search_files", { files: [file, { ...file, id: "2" }] });
  assert.equal((await get()).status, "several");
  fault("search_files", { files: [file], nextPageToken: "again" });
  assert.equal((await get()).status, "several");
  let pages = 0;
  chat.before = name => {
    attempts.push(name);
    if (name === "search_files") fault(name, ++pages === 1 ? { files: [file], nextPageToken: "second" }
      : { files: [{ id: "2", title: title.toUpperCase() }] });
  };
  assert.equal((await get()).status, "several");
  assert.equal(pages, 2);
  chat.before = name => attempts.push(name);
  fault("search_files", { files: [{ ...file, title: title + "\u200b" }] });
  assert.equal((await get()).status, "unreachable");
  assert.equal(attempts.includes("read_file_content"), false);
  delete chat.faults.search_files;
  await read(mine, "L'été");
  assert.equal(chat.calls.at(-1)[2].query, "title = 'L\\'été'");
  chat.tools[1].description += " changed";
  assert.equal((await get()).status, "action_closed");
});

test("shared documents carry a note, discarded ones stay out and identifiers must agree", async t => {
  const { mine, read, chat, actions, owner } = await reading(t, start);
  const get = async () => (await read(mine, title)).body;
  const file = { id: "brief", title }, shared = { ...file, ownedByMe: false }, discarded = { ...file, trashed: true };
  const files = (...files) => { chat.faults.search_files = { result: { structuredContent: { files } } }; };
  const attempts = [];
  chat.before = name => attempts.push(name);
  files(discarded, file);
  assert.equal((await get()).status, "no_match");
  assert.deepEqual(attempts, ["search_files"]);
  files(shared, file);
  assert.match((await get()).items[0].note, /otra persona/);
  files({ ...file, trashed: "false" });
  assert.equal((await get()).status, "unreachable");
  files(file);
  const content = { title, id: "another", fileContent: "wrong" };
  chat.faults.read_file_content = { result: { structuredContent: content } };
  assert.equal((await get()).status, "unreachable");
  content.id = file.id;
  assert.equal((await get()).status, "complete");
  const action = (await actions()).find(one => one.name === "read_file_content");
  chat.before = async name => {
    if (name === action.name) await owner.api("/api/filing/_key/actions/" + name, "PUT", { on: false, print: action.print });
  };
  const closed = await get();
  assert.deepEqual([closed.status, closed.items], ["action_closed", []]);
});

test("an unidentified account is flagged until renewal and cannot take over another connection", async t => {
  const { chat, owner, connect, agentOf, read } = await reading(t, start);
  const me = async () => (await owner.api("/api/filing/_key/me")).body;
  const renew = async () => {
    const one = [...chat.grants.values()].findLast(one => one.person === "nora");
    chat.grants.delete(one.access);
    chat.grants.set("old", { ...one, access: "old" });
    return (await read(await agentOf(owner), title)).body.status;
  };
  chat.signed = given => { given.user_id = "marta\u200b"; };
  assert.equal((await connect(owner, "nora")).status, 422);
  chat.signed = given => { delete given.user_id; };
  const signed = await connect(owner, "nora");
  assert.deepEqual([signed.status, signed.body.unverified_account], [200, true]);
  assert.equal((await me()).unverified_account, true);
  chat.signed = null;
  assert.equal(await renew(), "no_match");
  assert.equal((await me()).unverified_account, undefined);
  chat.signed = given => { given.user_id = "marta"; };
  assert.equal(await renew(), "reconnect");
  assert.equal((await me()).state, "reconnect");
  // Only the renewal identifies the account, and somebody else already has it.
  chat.signed = given => { delete given.user_id; };
  assert.equal((await connect(owner, "nora")).body.unverified_account, true);
  chat.signed = given => { given.user_id = "marta"; };
  assert.equal(await renew(), "reconnect");
});

test("fixed sign-in words, exact matching and the outside text cannot be redefined", () => {
  for (const change of [
    (_, op) => delete op.mcp.read.title, (_, op) => op.mcp.read.id = "[id]", (_, op) => op.mcp.find.owned = true,
    (sign) => { delete sign.answer.account; delete sign.optional_account; }, (sign) => sign.optional_account = "yes",
    (_, op) => { delete op.mcp.find.more; delete op.mcp.find.next; }, (_, op) => op.mcp.find.incomplete = ["files[0]"],
    (sign) => sign.fixed.state = "override", (sign) => sign.fixed.redirect_uri = "override", (sign) => sign.fixed.access_type = "online",
    (_, op) => op.mcp.find.equals.field = "not a field", (_, op) => op.mcp.find.equals.argument = "pageToken",
    (_, op) => op.mcp.read.document = "file[0]", (_, op) => op.mcp.read.say = {}, (_, op) => delete op.output.fields.text.outside,
    (_, op) => op.output.fields.note.outside = true, (_, op) => op.output.maxItems = 2,
  ]) {
    const card = JSON.parse(readFileSync(DRIVE.PACKAGE + "/oiksys-modulo.json"));
    change(card.servidor.mcp.sign_in, card.agent_operations[0]);
    assert.throws(() => application(card));
  }
});
