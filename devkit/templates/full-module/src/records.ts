// What the page keeps in its own database: read, add, change and take away. Each record is an object of yours, stored as
// JSON in the `text` of a note (server/index.ts), of 4,000 characters at most. A new field needs neither the server nor a
// migration.
//
//     const { records, error, retry, add, change, remove } = useRecords<{ what: string; back: string | null }>();
//     await add({ what: "Cámara", back: null });
//     await change(record, { back: "2026-12-30" });     // `record`, as the person saw it: also in a form opened a while ago
//     await remove(record);
//
// If the rows belong to clients (scope «cliente»), the ones of all the clients that the person sees, in one read:
//
//     const { clients, records, missing, error, retry, add, change, remove } = useClientRecords<Hours>(() => readCapability("bff.my-clients", {}));
//     clients.map((client) => client.name);           // the ones that the person sees now, also one given to them while the page is open
//     records[0].client.name;                         // each one says whose it is
//     await add(client, { minutes: 90 });             // change(record, …) and remove(record) find the client by themselves
//     missing.map((client) => client.name);           // clients whose rows this person may not see here: a total has none of theirs
//
// `records` is null until all of them have arrived: never a part. They are read again every few seconds, so that what one
// person writes appears to the others. If a later read fails, `error` says so and the records stay.
// add, change and remove throw an OikSysError if it was not stored: say so, and keep what the person wrote. Its status is 409 if
// somebody else has changed that same field meanwhile, or anything in a record that is taken away: nothing of theirs is lost.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OikSysError, callOwnApi } from "@oiksys/client";

export type Stored<T> = T & { id: string };
type Note = { id: string; text: string; client?: string };
type Query = { [name: string]: string };
/** What a read brings: the notes and, if it was of all the clients, the ones in which it has looked. */
type Seen = { notes: Note[]; clients: string[] };
/** And the clients that the person sees, with their names. */
type Known<C> = Seen & { list: C[] };
type Clients<C> = () => Promise<{ clients: C[] }>;
const EVERY = 5000; // milliseconds between two reads
const PAGES = 20; // of 1,000 rows. A page with more needs a route of its own that adds them up in the server

/** The object that a note keeps. A text that is not one of the page is null, and is left out. */
function objectOf<T extends object>({ text }: Note): T | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : null;
  } catch {
    return null;
  }
}
const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const recordsOf = <T extends object>(notes: Note[]): Stored<T>[] =>
  notes.flatMap((note) => { const value = objectOf<T>(note); return value ? [{ ...value, id: note.id }] : []; });

/** The notes of every client that the person sees: all of them, or an error. */
export async function readAll(): Promise<Seen> {
  const notes: Note[] = [];
  let clients: string[] | null = null, after: string | null = null;
  for (let n = 0; n < PAGES; n++) {
    const page: { clients: string[]; notes: Note[]; next: string | null } = await callOwnApi("/notes/all", { query: after ? { after } : {} });
    // A client that is not in every page, because the permissions changed in between, waits for the next read.
    clients = clients ? clients.filter((id) => page.clients.includes(id)) : page.clients;
    notes.push(...page.notes);
    after = page.next;
    if (!after) return { notes: notes.filter((note) => clients!.includes(note.client!)), clients };
  }
  throw new OikSysError(413, "too_many_rows", "/notes/all");
}

/** `place`: null waits, "all" are those of every client, and a query is one place: of the page, or of one client. */
function useNotes<T extends object, C>(place: Query | "all" | null, readClients?: Clients<C>) {
  const key = JSON.stringify(place);
  const [state, setState] = useState<{ key: string; seen: Known<C> | null; error: OikSysError | null } | null>(null);
  const turn = useRef(0); // an answer that was asked for before a change does not undo it on the screen
  const known = useRef<Known<C> | null>(null);
  const listOf = useRef(readClients);
  listOf.current = readClients; // made again in each render, and it asks the same

  const read = useCallback(async () => {
    const asked = JSON.parse(key) as Query | "all" | null;
    if (!asked) return;
    const mine = ++turn.current;
    let error: OikSysError | null = null, seen: Known<C> | null = null;
    try {
      if (asked === "all") {
        const all = await readAll(), before = known.current;
        // The names are read again when the rows come from other clients than before: one was given to the person, or taken away.
        seen = { ...all, list: before && alike(before.clients, all.clients) ? before.list : (await listOf.current!()).clients };
      } else seen = { notes: (await callOwnApi<{ notes: Note[] }>("/notes", { query: asked })).notes, clients: [], list: [] };
    } catch (e) {
      error = e instanceof OikSysError ? e : new OikSysError(0, "network", "/notes");
    }
    if (mine !== turn.current) return;
    // What was known stays if it could not be read again, unless the person no longer sees it.
    known.current = error ? (error.noAccess ? null : known.current) : seen;
    setState({ key, seen: known.current, error });
  }, [key]);

  useEffect(() => {
    known.current = null;
    let over = false, timer: ReturnType<typeof setTimeout>;
    // The next one is counted from the end of this one: a slow server is not asked again before it answers.
    const again = () => { if (!over) timer = setTimeout(() => void (document.hidden ? Promise.resolve() : read()).then(again), EVERY); };
    void read().then(again);
    return () => { over = true; clearTimeout(timer); turn.current++; };
  }, [read]);

  const write = useCallback(async (query: Query, path: string, method: "POST" | "PUT" | "DELETE", body?: object) => {
    turn.current++;
    try {
      await callOwnApi(path, { method, query, ...(body ? { body } : {}) });
    } finally {
      await read();
    }
  }, [read]);

  /** The note as it was read last, and its place. One that somebody else took away is not written again with half of its fields. */
  const find = useCallback((id: string) => {
    const note = known.current?.notes.find((one) => one.id === id), value = note && objectOf<T>(note);
    if (!note || !value) throw new OikSysError(404, "not_found", "/notes");
    return { note, value, query: note.client ? { cliente: note.client } : (JSON.parse(key) as Query) };
  }, [key]);
  /** Only the fields in `values`. What somebody has just changed in the others stays; in one of these, it is a 409. */
  const change = useCallback(async (record: Stored<T>, values: Partial<T>) => {
    for (let left = 3; ; left--) {
      const { note, value, query } = find(record.id);
      for (const field of Object.keys(values) as (keyof T)[])
        if (!alike(value[field], record[field]) && !alike(value[field], values[field])) throw new OikSysError(409, "changed_meanwhile", "/notes");
      try {
        return await write(query, `/notes/${record.id}`, "PUT", { text: JSON.stringify({ ...value, ...values }), before: note.text });
      } catch (e) {
        if (!left || !(e instanceof OikSysError) || e.status !== 409) throw e;
      }
    }
  }, [find, write]);
  const remove = useCallback(async (record: Stored<T>) => {
    const { note, value, query } = find(record.id);
    // `id` and, among those of all the clients, `client` are not of the note.
    for (const field of Object.keys(value) as (keyof T)[])
      if (field !== "id" && !(note.client && field === "client") && !alike(value[field], record[field])) throw new OikSysError(409, "changed_meanwhile", "/notes");
    return write(query, `/notes/${record.id}`, "DELETE", { before: note.text });
  }, [find, write]);

  const now = state?.key === key ? state : null; // what was read for another place is not shown
  return { seen: now?.seen ?? null, error: now?.error ?? null, read, write, change, remove };
}

/** The records of the page. With the scope «cliente», those of one client: `query` is { cliente: id }. With null it waits. */
export function useRecords<T extends object>(query: Query | null = {}) {
  const { seen, error, read, write, change, remove } = useNotes<T, never>(query);
  const records = useMemo(() => seen && recordsOf<T>(seen.notes), [seen]);
  return { records, error, retry: read, add: (value: T) => write(query ?? {}, "/notes", "POST", { text: JSON.stringify(value) }), change, remove };
}

/** The records of all the clients together, with the scope «cliente», in the order in which they were written. `readClients` gives the clients that the person sees. */
export function useClientRecords<T extends object, C extends { id: string } = { id: string; name: string }>(readClients: Clients<C>) {
  const { seen, error, read, write, change, remove } = useNotes<T, C>("all", readClients);
  const joined = useMemo(() => {
    if (!seen) return { clients: null, records: null, missing: [] as C[] };
    const byId = new Map(seen.list.map((client) => [client.id, client]));
    return {
      clients: seen.list,
      records: seen.notes.flatMap((note) => {
        const value = objectOf<T>(note), client = byId.get(note.client!);
        return value && client ? [{ ...value, id: note.id, client }] : [];
      }),
      missing: seen.list.filter(({ id }) => !seen.clients.includes(id)),
    };
  }, [seen]);
  return { ...joined, error, retry: read, add: (client: { id: string }, value: T) => write({ cliente: client.id }, "/notes", "POST", { text: JSON.stringify(value) }), change, remove };
}
