// What a page keeps (templates/full-module/src/records.ts) when the clients of the person change and when two people write at
// once. React and the portal are stand-ins: one hook at a time, and notes in memory that answer as server/index.ts does.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

const REACT = `let now = null; const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
export function run(hook) { const c = { cells: [], value: null, render() { const before = now; now = c; c.i = 0; c.after = []; try { c.value = hook(); } finally { now = before; } for (const f of c.after) f(); }, stop() { for (const one of c.cells) one?.clean?.(); } }; c.render(); return c; }
export function useState(first) { const c = now, i = c.i++; c.cells[i] ??= { v: first }; return [c.cells[i].v, (v) => { c.cells[i].v = v; c.render(); }]; }
export function useRef(first) { const c = now; return (c.cells[c.i++] ??= { current: first }); }
export function useMemo(f, on) { const c = now, i = c.i++; if (!same(c.cells[i]?.on, on)) c.cells[i] = { v: f(), on }; return c.cells[i].v; }
export const useCallback = (f, on) => useMemo(() => f, on);
export function useEffect(f, on) { const c = now, i = c.i++, was = c.cells[i]; if (same(was?.on, on)) return; c.cells[i] = { on }; c.after.push(() => { was?.clean?.(); c.cells[i].clean = f(); }); }`;
const CLIENT = `export class OikSysError extends Error { constructor(status, code, id) { super(id + ": " + status + " " + code); Object.assign(this, { status, code }); } get noAccess() { return [401, 403, 404].includes(this.status); } }
export const callOwnApi = (path, options = {}) => globalThis.ownApi(path, options);`;
const stands = { react: REACT, "@oiksys/client": CLIENT };
registerHooks({ resolve: (name, context, next) => (stands[name] ? { url: `data:text/javascript,${encodeURIComponent(stands[name])}`, shortCircuit: true } : next(name, context)) });
const { run } = await import("react"), { OikSysError } = await import("@oiksys/client"), { useClientRecords, useRecords } = await import("../templates/full-module/src/records.ts");

let notes = [], sees = [];
globalThis.ownApi = async (path, { method = "GET", query = {}, body } = {}) => {
  if (path === "/notes/all") return { clients: sees.map(({ id }) => id), notes: notes.filter(({ client }) => sees.some(({ id }) => id === client)).map((note) => ({ ...note })), next: null };
  const owner = query.cliente, at = notes.findIndex((note) => note.id === path.split("/")[2] && note.client === owner);
  if (method === "GET") return { notes: notes.filter((note) => note.client === owner).map(({ id, text }) => ({ id, text })) };
  if (method === "POST") return notes.push({ id: randomUUID(), client: owner, text: body.text });
  if (at < 0) throw new OikSysError(404, "not_found", path);
  if (body.before !== notes[at].text) throw new OikSysError(409, "changed_meanwhile", path);
  if (method === "PUT") notes[at].text = body.text; else notes.splice(at, 1);
};
const soon = () => new Promise((ok) => setTimeout(ok, 20)), kept = () => notes.map(({ text }) => JSON.parse(text)), changed = { status: 409, code: "changed_meanwhile" };
const open = async (t, hook) => { const page = run(hook); t.after(page.stop); await soon(); return page; };

test("a client given to the person while the page is open comes in with its rows, and one taken away goes out", async (t) => {
  const bakery = { id: "cl_1", name: "Panaderia" }, hotel = { id: "cl_2", name: "Hotel" }; let asked = 0;
  notes = [{ id: "1", client: "cl_1", text: '{"hours":1}' }, { id: "2", client: "cl_2", text: '{"hours":5}' }]; sees = [bakery];
  const page = await open(t, () => useClientRecords(async () => { asked++; return { clients: sees }; })), there = () => [page.value.clients.map(({ name }) => name), page.value.records.map(({ client, hours }) => `${client.name} ${hours}`), page.value.missing];
  assert.deepEqual(there(), [["Panaderia"], ["Panaderia 1"], []]);
  await page.value.retry(); assert.equal(asked, 1, "the names are not read again without a reason");
  sees = [bakery, hotel]; await page.value.retry();
  assert.deepEqual(there(), [["Panaderia", "Hotel"], ["Panaderia 1", "Hotel 5"], []]);
  sees = []; await page.value.retry(); assert.deepEqual([...there(), asked], [[], [], [], 3]);
});

for (const [name, client, hook] of [["of the page", undefined, () => useRecords()], ["of all the clients", "cl_1", () => useClientRecords(async () => ({ clients: sees }))]])
  test(`two people with the same record, ${name}: what one has just written is not lost`, async (t) => {
    // «client» can also be a field that the page writes.
    notes = [{ id: "1", client, text: ' {"what":"Camera","back":null,"client":"Hotel"}\n' }]; sees = [{ id: "cl_1", name: "Panaderia" }];
    const first = await open(t, hook), second = await open(t, hook), old = second.value.records[0], now = () => second.value.records[0];
    await first.value.change(first.value.records[0], { back: "2027-01-10" });
    await assert.rejects(second.value.change(old, { back: "2027-02-20" }), changed);
    assert.deepEqual([now().back, kept()[0].back], ["2027-01-10", "2027-01-10"], "the second one sees what there is now");
    await assert.rejects(second.value.change(old, { back: "2027-02-20" }), changed, "and a form opened before does not write on top either");
    await assert.rejects(second.value.remove(old), changed);
    // Another field, or the same thing written by both, is no conflict.
    await first.value.change(first.value.records[0], { what: "Camera, broken" }); await second.value.change(old, { back: "2027-01-10", lent: true });
    assert.deepEqual(kept(), [{ what: "Camera, broken", back: "2027-01-10", client: "Hotel", lent: true }]);
    await second.value.change(now(), { back: null }); assert.equal(kept()[0].back, null);
    // Taken away with what was read, also if the correction arrives between that read and the press.
    await first.value.retry(); await second.value.change(now(), { what: "Tripod" });
    await assert.rejects(first.value.remove(first.value.records[0]), changed); assert.equal(kept()[0].what, "Tripod");
    await first.value.remove(first.value.records[0]); assert.deepEqual(kept(), []);
    await assert.rejects(second.value.change(now(), { what: "x" }), { status: 404 });
  });
