// Template: a list that the page keeps in its own database (records.ts and server/). Change it for your screen: with other
// fields in Item, the rest is the same.
import { useState, type FormEvent } from "react";
import { OikSysError } from "@oiksys/client";
import { Button, Checkbox, EmptyState, Input, Label, Skeleton } from "@oiksys/ui";
import es from "./es";
import { useRecords } from "./records";

type Item = { text: string; done: boolean };

export function App() {
  const { records, error, retry, add, change, remove } = useRecords<Item>();
  const [text, setText] = useState("");
  const [failed, setFailed] = useState<string | null>(null);

  async function keep(work: Promise<void>) {
    setFailed(null);
    try { await work; return true; } catch (e) { setFailed(e instanceof OikSysError && e.status === 409 ? es.changed : es.failed); return false; }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (text.trim() && await keep(add({ text: text.trim(), done: false }))) setText("");
  }

  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <h1 className="text-display">{es.title}</h1>
        <p className="text-body text-fg-2">{es.lede}</p>
      </header>
      {!records && error ? <EmptyState tone="error" {...(error.noAccess ? es.noAccess : es.down)} action={<Button onClick={retry}>{es.retry}</Button>} />
        : !records ? <Skeleton className="h-40" />
        : <div className="grid max-w-2xl gap-6">
            <form className="flex items-end gap-2" onSubmit={save}>
              <Label className="flex-1">{es.newNote}<Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} /></Label>
              <Button type="submit" variant="primary" disabled={!text.trim()}>{es.save}</Button>
            </form>
            {failed && <p role="alert" className="text-body text-bad">{failed}</p>}
            {error && <p role="status" className="text-body text-fg-2">{es.old}</p>}
            {records.length === 0 ? <EmptyState {...es.none} /> : (
              <ul className="grid gap-3">
                {records.map((record) => (
                  <li key={record.id} className="flex items-center gap-3">
                    <Checkbox aria-label={`${es.done}: ${record.text}`} checked={record.done} onCheckedChange={(on) => keep(change(record, { done: on === true }))} />
                    <span className={record.done ? "flex-1 text-fg-3 line-through" : "flex-1"}>{record.text}</span>
                    <Button variant="ghost" size="sm" aria-label={`${es.remove}: ${record.text}`} onClick={() => keep(remove(record))}>{es.remove}</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>}
    </div>
  );
}
