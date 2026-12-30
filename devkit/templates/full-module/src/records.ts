// What the page keeps in its own database: read, add, change and take away. Each record is an object of yours, stored as
// JSON in the `text` of a note (server/index.ts). A new field needs neither the server nor a migration.
//
//     const { records, error, retry, add, change, remove } = useRecords<{ what: string; back: string | null }>();
//     await add({ what: "Cámara", back: null });
//     await change(record.id, { back: "2026-12-30" });
//
// If the rows belong to a client (scope «cliente»), the ones of all the clients that the person sees, together:
//
//     const clients = useCapability("bff.clientes", {});
//     const { records, missing, retry, add, change, remove } = useClientRecords<Hours>(clients.status === "ready" ? clients.data.clients : null);
//     records[0].client.name;                         // each one says whose it is
//     await add(client, { minutes: 90 });             // change(id, …) and remove(id) find the client by themselves
//     missing.map((client) => client.name);           // the clients that could not be read now: the others are there
//
// `records` is null until they arrive. They are read again every few seconds, so that what one person writes appears to
// the others.
// add, change and remove throw an OikSysError if it was not stored: say so, and keep what the person wrote.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OikSysError, callOwnApi } from "@oiksys/client";

export type Stored<T> = T & { id: string };
type Note = { id: string; text: string };
type Query = { [name: string]: string };
/** The records of one place: of the page, or of one client. */
type Book<T> = { records: Stored<T>[] | null; error: OikSysError | null };
const EVERY = 3000; // milliseconds between two reads
const AT_ONCE = 6; // clients

/** The records of some notes. A text that is not an object of the page is left out: an unknown record is not an empty one. */
export function recordsOf<T extends object>(notes: Note[]): Stored<T>[] {
  return notes.flatMap(({ id, text }) => {
    try {
      const value: unknown = JSON.parse(text);
      return value && typeof value === "object" && !Array.isArray(value) ? [{ ...(value as T), id }] : [];
    } catch {
      return [];
    }
  });
}

/** Reads every place. One that fails keeps what was known of it, unless the person no longer sees it. */
export async function readBooks<T extends object>(queries: Query[], known: Book<T>[] = []): Promise<Book<T>[]> {
  const books: Book<T>[] = [], left = [...queries.keys()];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let i = left.shift(); i !== undefined; i = left.shift()) {
      try {
        books[i] = { records: recordsOf<T>((await callOwnApi<{ notes: Note[] }>("/notes", { query: queries[i] })).notes), error: null };
      } catch (e) {
        const error = e instanceof OikSysError ? e : new OikSysError(0, "network", "/notes");
        books[i] = { records: error.noAccess ? null : (known[i]?.records ?? null), error };
      }
    }
  }));
  return books;
}

function useBooks<T extends object>(queries: Query[] | null) {
  const key = JSON.stringify(queries);
  const [seen, setSeen] = useState<{ key: string; books: Book<T>[] } | null>(null);
  const asked = useRef(key); // what the page asks for now: an answer for what it asked before is not shown
  const turn = useRef(0); // an answer that was asked for before a change does not undo it on the screen
  const known = useRef<Book<T>[]>([]);

  const read = useCallback(async () => {
    const chosen = JSON.parse(key) as Query[] | null;
    if (!chosen || asked.current !== key) return;
    const mine = ++turn.current;
    const books = await readBooks<T>(chosen, known.current);
    if (mine !== turn.current || asked.current !== key) return;
    known.current = books;
    setSeen({ key, books });
  }, [key]);

  useEffect(() => {
    asked.current = key;
    known.current = [];
    let over = false, timer: ReturnType<typeof setTimeout>;
    // The next one is counted from the end of this one: a slow server is not asked again before it answers.
    const again = () => { if (!over) timer = setTimeout(() => void (document.hidden ? Promise.resolve() : read()).then(again), EVERY); };
    void read().then(again);
    return () => { over = true; clearTimeout(timer); turn.current++; };
  }, [key, read]);

  const write = useCallback(async (query: Query, path: string, method: "POST" | "PUT" | "DELETE", value?: object) => {
    turn.current++;
    try {
      await callOwnApi(path, { method, query, ...(value ? { body: { text: JSON.stringify(value) } } : {}) });
    } finally {
      await read();
    }
  }, [read]);

  /** The record and its place. One that somebody else took away is not written again with half of its fields. */
  const find = useCallback((id: string) => {
    for (const [place, book] of known.current.entries()) {
      const record = book.records?.find((one) => one.id === id);
      if (record) return { place, record };
    }
    throw new OikSysError(404, "not_found", "/notes");
  }, []);
  const change = useCallback(async (id: string, values: Partial<T>) => {
    const { place, record: { id: _, ...before } } = find(id);
    await write((JSON.parse(key) as Query[])[place], `/notes/${id}`, "PUT", { ...before, ...values });
  }, [find, key, write]);
  const remove = useCallback(async (id: string) => write((JSON.parse(key) as Query[])[find(id).place], `/notes/${id}`, "DELETE"), [find, key, write]);

  return { books: seen?.key === key ? seen.books : null, read, write, change, remove };
}

/** The records of the page. With the scope «cliente», those of one client: `query` is { cliente: id }. With null it waits. */
export function useRecords<T extends object>(query: Query | null = {}) {
  const { books, read, write, change, remove } = useBooks<T>(query && [query]);
  return {
    records: books?.[0].records ?? null,
    /** With records in sight, they stay: it could not read them again. Without them, there is nothing to show. */
    error: books?.[0].error ?? null,
    retry: read,
    add: (value: T) => write(query ?? {}, "/notes", "POST", value),
    change,
    remove,
  };
}

/** The records of several clients together, with the scope «cliente». With null it waits, until the clients are known. */
export function useClientRecords<T extends object, C extends { id: string } = { id: string; name: string }>(clients: C[] | null) {
  const { books, read, write, change, remove } = useBooks<T>(clients && clients.map(({ id }) => ({ cliente: id })));
  const list = JSON.stringify(clients); // a list that says the same is the same, although it is made again in each render
  const joined = useMemo(() => {
    const all = JSON.parse(list) as C[] | null;
    if (!books || !all) return { records: null, missing: [], error: null };
    return {
      records: all.flatMap((client, i) => (books[i].records ?? []).map((record) => ({ ...record, client }))),
      /** The clients that could not be read now. Say which: without them, a total is not a total. */
      missing: all.filter((_, i) => books[i].error),
      /** Only when none could be read: then there is nothing to show. */
      error: all.length > 0 && books.every((book) => !book.records) ? books[0].error : null,
    };
  }, [books, list]);
  return { ...joined, retry: read, add: (client: { id: string }, value: T) => write({ cliente: client.id }, "/notes", "POST", value), change, remove };
}
