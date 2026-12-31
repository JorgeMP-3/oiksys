// What the page keeps in its own database: read, add, change and take away. Each record is an object of yours, stored as
// JSON in the `text` of a note (server/index.ts), of 4,000 characters at most. A new field needs neither the server nor a
// migration.
//
//     const { records, error, retry, add, change, remove } = useRecords<{ what: string; back: string | null }>();
//     await add({ what: "Cámara", back: null });
//     await change(record.id, { back: "2026-12-30" });
//
// If the rows belong to clients (scope «cliente»), the ones of all the clients that the person sees, in one read:
//
//     const clients = useCapability("bff.my-clients", {});
//     const { records, missing, error, retry, add, change, remove } = useClientRecords<Hours>(clients.status === "ready" ? clients.data.clients : null);
//     records[0].client.name;                         // each one says whose it is
//     await add(client, { minutes: 90 });             // change(id, …) and remove(id) find the client by themselves
//     missing.map((client) => client.name);           // clients whose rows this person may not see here: a total has none of theirs
//
// `records` is null until all of them have arrived: never a part. They are read again every few seconds, so that what one
// person writes appears to the others. If a later read fails, `error` says so and the records stay.
// add, change and remove throw an OikSysError if it was not stored: say so, and keep what the person wrote.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OikSysError, callOwnApi } from "@oiksys/client";

export type Stored<T> = T & { id: string };
type Note = { id: string; text: string; client?: string };
type Query = { [name: string]: string };
/** What a read brings: the notes and, if it was of all the clients, the ones in which it has looked. */
type Seen = { notes: Note[]; clients: string[] };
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
function useNotes<T extends object>(place: Query | "all" | null) {
  const key = JSON.stringify(place);
  const [state, setState] = useState<{ key: string; seen: Seen | null; error: OikSysError | null } | null>(null);
  const turn = useRef(0); // an answer that was asked for before a change does not undo it on the screen
  const known = useRef<Seen | null>(null);

  const read = useCallback(async () => {
    const asked = JSON.parse(key) as Query | "all" | null;
    if (!asked) return;
    const mine = ++turn.current;
    let error: OikSysError | null = null, seen: Seen | null = null;
    try {
      seen = asked === "all" ? await readAll() : { notes: (await callOwnApi<{ notes: Note[] }>("/notes", { query: asked })).notes, clients: [] };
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
    const note = known.current?.notes.find((one) => one.id === id);
    if (!note) throw new OikSysError(404, "not_found", "/notes");
    return { note, query: note.client ? { cliente: note.client } : (JSON.parse(key) as Query) };
  }, [key]);
  /** Only the fields in `values`. If somebody has just changed the record, theirs stay and it is written on top. */
  const change = useCallback(async (id: string, values: Partial<T>) => {
    for (let left = 3; ; left--) {
      const { note, query } = find(id);
      try {
        return await write(query, `/notes/${id}`, "PUT", { text: JSON.stringify({ ...objectOf<T>(note), ...values }), before: note.text });
      } catch (e) {
        if (!left || !(e instanceof OikSysError) || e.status !== 409) throw e;
      }
    }
  }, [find, write]);
  const remove = useCallback(async (id: string) => write(find(id).query, `/notes/${id}`, "DELETE"), [find, write]);

  const now = state?.key === key ? state : null; // what was read for another place is not shown
  return { seen: now?.seen ?? null, error: now?.error ?? null, read, write, change, remove };
}

/** The records of the page. With the scope «cliente», those of one client: `query` is { cliente: id }. With null it waits. */
export function useRecords<T extends object>(query: Query | null = {}) {
  const { seen, error, read, write, change, remove } = useNotes<T>(query);
  const records = useMemo(() => seen && recordsOf<T>(seen.notes), [seen]);
  return { records, error, retry: read, add: (value: T) => write(query ?? {}, "/notes", "POST", { text: JSON.stringify(value) }), change, remove };
}

/** The records of all those clients together, with the scope «cliente», in the order in which they were written. With null it waits. */
export function useClientRecords<T extends object, C extends { id: string } = { id: string; name: string }>(clients: C[] | null) {
  const { seen, error, read, write, change, remove } = useNotes<T>(clients && "all");
  const list = JSON.stringify(clients); // a list that says the same is the same, although it is made again in each render
  const joined = useMemo(() => {
    const all = JSON.parse(list) as C[] | null;
    if (!seen || !all) return { records: null, missing: [] as C[] };
    const byId = new Map(all.map((client) => [client.id, client]));
    return {
      records: seen.notes.flatMap((note) => {
        const value = objectOf<T>(note), client = byId.get(note.client!);
        return value && client ? [{ ...value, id: note.id, client }] : [];
      }),
      missing: all.filter(({ id }) => !seen.clients.includes(id)),
    };
  }, [seen, list]);
  return { ...joined, error, retry: read, add: (client: { id: string }, value: T) => write({ cliente: client.id }, "/notes", "POST", { text: JSON.stringify(value) }), change, remove };
}
