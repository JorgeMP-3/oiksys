import { useEffect, useState } from "react";
import { ErrorOikSys, llamar } from "@oiksys/cliente";
import { Button, EmptyState, Skeleton } from "@oiksys/ui";
import manifest from "../oiksys-modulo.json";
import es from "./es";

type Note = { id: string; text: string };

/** Template: notes kept in the module's own database (servidor/). With scope "cliente", the ones of one client. */
export function App() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<ErrorOikSys | null>(null);
  const [text, setText] = useState("");
  const [client, setClient] = useState("");
  const [revision, setRevision] = useState(0);
  const perClient = manifest.datos_propios.alcance === "cliente";
  const query: Record<string, string> = perClient ? { cliente: client } : {};
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (perClient && !client) { setNotes([]); return; }
    const controller = new AbortController();
    setNotes(null); setError(null);
    llamar<{ notas: Note[] }>("/notas", { consulta: perClient ? { cliente: client } : {}, signal: controller.signal })
      .then((value) => setNotes(value.notas)).catch((e: unknown) => { if ((e as Error).name !== "AbortError") setError(e as ErrorOikSys); });
    return () => controller.abort();
  }, [client, revision]);
  async function save() {
    try { await llamar("/notas", { metodo: "POST", consulta: query, cuerpo: { texto: text } }); setText(""); refresh(); }
    catch (e) { setError(e as ErrorOikSys); }
  }
  async function remove(id: string) {
    try { await llamar(`/notas/${id}`, { metodo: "DELETE", consulta: query }); refresh(); }
    catch (e) { setError(e as ErrorOikSys); }
  }
  return <div className="grid gap-section px-page py-8">
    <header><p className="text-caps text-fg-3">{es.label}</p><h1 className="text-display">{es.title}</h1><p>{es.lede}</p></header>
    {perClient && <label>{es.clientId} <input className="border" value={client} onChange={(e) => setClient(e.target.value)} /></label>}
    {error ? <EmptyState tone="error" title={error.sinAcceso ? es.noAccess : es.down} description={es.tryAgain} /> : notes === null ? <Skeleton className="h-40" /> : <>
      {notes.length === 0 ? <EmptyState title={es.none.title} description={es.none.description} /> : <ul>{notes.map((note) => <li key={note.id}>{note.text} <Button onClick={() => remove(note.id)}>{es.remove}</Button></li>)}</ul>}
      <label>{es.newNote} <input className="border" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <Button disabled={!text.trim() || (perClient && !client)} onClick={save}>{es.save}</Button>
    </>}
  </div>;
}
