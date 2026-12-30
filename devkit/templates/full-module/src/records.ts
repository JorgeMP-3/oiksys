// What the page keeps in its own database: read, add, change and take away. Each record is an object of yours, stored as
// JSON in the `text` of a note (server/index.ts). A new field needs neither the server nor a migration.
//
//     const { records, error, add, change, remove } = useRecords<{ what: string; back: string | null }>();
//     await add({ what: "Cámara", back: null });
//     await change(record.id, { back: "2026-12-30" });
//
// `records` is null until they arrive. It reads them again every few seconds, so that what one person writes appears to
// the others.
// add, change and remove throw an OikSysError if it was not stored: say so, and keep what the person wrote.
import { useCallback, useEffect, useRef, useState } from "react";
import { OikSysError, callOwnApi } from "@oiksys/client";

export type Stored<T> = T & { id: string };
type Note = { id: string; text: string };
type Query = { [name: string]: string };
const EVERY = 3000; // milliseconds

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

/** With the scope «cliente», `query` is { cliente: id }. With null it waits, until there is one. */
export function useRecords<T extends object>(query: Query | null = {}) {
  const key = JSON.stringify(query);
  const [records, setRecords] = useState<Stored<T>[] | null>(null);
  const [error, setError] = useState<OikSysError | null>(null);
  const turn = useRef(0); // an answer that was asked for before a change does not undo it on the screen
  const known = useRef<Stored<T>[]>([]);

  const read = useCallback(async () => {
    const mine = ++turn.current;
    const chosen = JSON.parse(key) as Query | null;
    if (!chosen) return;
    try {
      const { notes } = await callOwnApi<{ notes: Note[] }>("/notes", { query: chosen });
      if (mine !== turn.current) return;
      known.current = recordsOf<T>(notes);
      setRecords(known.current);
      setError(null);
    } catch (e) {
      if (mine !== turn.current) return;
      const failed = e instanceof OikSysError ? e : new OikSysError(0, "network", "/notes");
      if (failed.noAccess) { known.current = []; setRecords(null); }
      setError(failed);
    }
  }, [key]);

  useEffect(() => {
    known.current = [];
    setRecords(null);
    setError(null);
    void read();
    const timer = setInterval(() => { if (!document.hidden) void read(); }, EVERY);
    return () => { clearInterval(timer); turn.current++; };
  }, [read]);

  const write = useCallback(async (path: string, method: "POST" | "PUT" | "DELETE", value?: object) => {
    turn.current++;
    try {
      await callOwnApi(path, { method, query: (JSON.parse(key) as Query | null) ?? {}, ...(value ? { body: { text: JSON.stringify(value) } } : {}) });
    } finally {
      await read();
    }
  }, [key, read]);

  return {
    records,
    /** With records in sight, they stay: it could not read them again. Without them, there is nothing to show. */
    error,
    retry: read,
    add: (value: T) => write("/notes", "POST", value),
    change: (id: string, values: Partial<T>) => {
      const { id: _, ...before } = known.current.find((record) => record.id === id) ?? ({ id } as Stored<T>);
      return write(`/notes/${id}`, "PUT", { ...before, ...values });
    },
    remove: (id: string) => write(`/notes/${id}`, "DELETE"),
  };
}
