// Template: a list that the page keeps in its own database (records.ts and server/). Change it for your screen: with other
// fields in Item, the rest is the same.
import { useState } from "react";
import { Button, Checkbox, EmptyState, Input, Label, Skeleton } from "@oiksys/ui";
import manifest from "../oiksys-modulo.json";
import es from "./es";
import { useRecords } from "./records";

type Item = { text: string; done: boolean };

export function App() {
  const perClient = manifest.datos_propios.alcance === "cliente";
  const [client, setClient] = useState("");
  const { records, error, retry, add, change, remove } = useRecords<Item>(perClient ? (client ? { cliente: client } : null) : {});
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);

  async function keep(work: Promise<void>) {
    setFailed(false);
    try { await work; return true; } catch { setFailed(true); return false; }
  }
  // Not a <form>: the frame of OikSys does not let a page send one, and its button would do nothing there.
  async function save() {
    if (text.trim() && await keep(add({ text: text.trim(), done: false }))) setText("");
  }

  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <h1 className="text-display">{es.title}</h1>
        <p className="text-body text-fg-2">{es.lede}</p>
      </header>
      {perClient && <Label>{es.clientId}<Input value={client} onChange={(e) => setClient(e.target.value)} /></Label>}
      {!records && error ? <EmptyState tone="error" {...(error.noAccess ? es.noAccess : es.down)} action={<Button onClick={retry}>{es.retry}</Button>} />
        : !records ? <Skeleton className="h-40" />
        : <div className="grid max-w-2xl gap-6">
            <div className="flex items-end gap-2">
              <Label className="flex-1">{es.newNote}<Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} /></Label>
              <Button variant="primary" disabled={!text.trim()} onClick={save}>{es.save}</Button>
            </div>
            {failed && <p role="alert" className="text-body text-bad">{es.failed}</p>}
            {records.length === 0 ? <EmptyState {...es.none} /> : (
              <ul className="grid gap-3">
                {records.map((record) => (
                  <li key={record.id} className="flex items-center gap-3">
                    <Checkbox aria-label={`${es.done}: ${record.text}`} checked={record.done} onCheckedChange={(on) => keep(change(record.id, { done: on === true }))} />
                    <span className={record.done ? "flex-1 text-fg-3 line-through" : "flex-1"}>{record.text}</span>
                    <Button variant="ghost" size="sm" aria-label={`${es.remove}: ${record.text}`} onClick={() => keep(remove(record.id))}>{es.remove}</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>}
    </div>
  );
}
