// One request per list through the same port as useCapability. Only the portal
// knows which person is looking or which data this version is allowed to see.
import { useEffect, useState } from "react";
import { askBox } from "../oiksys/client/box";
import { countItems } from "./count";
import words from "./read-words";

type Entry = {
  "appointments.next@1": { date: string; time: string };
  "get_client_context": { name: string; phone: string | null };
  "plane-tasks.mine@1": { title: string; state: string; due: string | null };
};
type Data = {
  [K in keyof Entry]: { items: ({ client_id: string } & Entry[K])[]; unavailable: string[] };
} & {
  my_home: {
    today: string;
    items: { title: string; from: string; client: string; says: string; withdrawn: boolean; for_day: string | null }[];
    day: { time: string; title: string; client: string; past: boolean }[];
  };
};
type Read<K extends keyof Data> = Data[K] & { status: "loading" | "ready" | "error"; message: string };

export function usePageRead<K extends keyof Data>(id: K) {
  const loading = { status: "loading" as const, items: [], unavailable: [], message: "", today: "", day: [] };
  const [last, set] = useState<{ id: K; value: Read<K> }>();
  useEffect(() => {
    const cut = new AbortController();
    const failed = (message: string) => {
      if (!cut.signal.aborted) set({ id, value: { ...loading, status: "error", message } });
    };
    askBox(id, {}, cut.signal).then(result => {
      if (cut.signal.aborted) return;
      if (!result.ok) return failed(result.status === 429 ? words.later : words.failed);
      const data = result.datos as Data[K] & { message: string };
      // An incomplete list with no visible rows must not reach an empty-state branch.
      const empty = !data.items.length && !("day" in data && data.day.length);
      set({ id, value: { ...data, status: data.message && empty ? "error" : "ready" } });
    }).catch(() => failed(words.failed));
    return () => cut.abort();
  }, [id]);
  const value: Read<K> = last?.id === id ? last.value : loading;
  function count(where?: (item: Data[K]["items"][number]) => boolean) {
    return countItems<Data[K]["items"][number]>(value, where);
  }
  return { ...value, count };
}
