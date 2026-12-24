import { useEffect, useState } from "react";
import { ErrorOikSys, llamar } from "@oiksys/cliente";
import { Button, EmptyState, Skeleton } from "@oiksys/ui";
import manifest from "../oiksys-modulo.json";

type Note = { id: string; text: string };
export function App() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<ErrorOikSys | null>(null);
  const [text, setText] = useState("");
  const [client, setClient] = useState("");
  const [revision, setRevision] = useState(0);
  const query: Record<string, string> = manifest.datos_propios.alcance === "cliente" ? { cliente: client } : {};
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (manifest.datos_propios.alcance === "cliente" && !client) { setNotes([]); return; }
    const controller = new AbortController();
    setNotes(null); setError(null);
    llamar<{ notas: Note[] }>("/notas", { consulta: manifest.datos_propios.alcance === "cliente" ? { cliente: client } : {}, signal: controller.signal })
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
    <header><p className="text-caps text-fg-3">Herramienta del equipo</p><h1 className="text-display">Mi herramienta</h1><p>Guarda y consulta notas.</p></header>
    {manifest.datos_propios.alcance === "cliente" && <label>Identificador del cliente <input className="border" value={client} onChange={(e) => setClient(e.target.value)} /></label>}
    {error ? <EmptyState tone="error" title={error.sinAcceso ? "No tienes acceso" : "No disponible"} description="Vuelve a intentarlo." /> : notes === null ? <Skeleton className="h-40" /> : <>
      {notes.length === 0 ? <EmptyState title="Todavía no hay notas" description="Añade la primera." /> : <ul>{notes.map((note) => <li key={note.id}>{note.text} <Button onClick={() => remove(note.id)}>Eliminar</Button></li>)}</ul>}
      <label>Nueva nota <input className="border" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <Button disabled={!text.trim() || (manifest.datos_propios.alcance === "cliente" && !client)} onClick={save}>Guardar</Button>
    </>}
  </div>;
}
