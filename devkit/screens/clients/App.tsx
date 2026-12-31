// Template: a list with the rows of all the clients that the person sees, each with its client (records.ts and server/).
// Change it for your screen: with other fields in Item, the rest is the same.
import { useState, type FormEvent } from "react";
import { OikSysError, readCapability } from "@oiksys/client";
import { Button, Checkbox, EmptyState, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from "@oiksys/ui";
import es from "./es";
import { useClientRecords } from "./records";

type Item = { text: string; done: boolean };

export function App() {
  const { clients, records, missing, error, retry, add, change, remove } = useClientRecords<Item>(() => readCapability("bff.my-clients", {}));
  const [client, setClient] = useState("");
  const [text, setText] = useState("");
  const [failed, setFailed] = useState<string | null>(null);

  async function keep(work: Promise<void>) {
    setFailed(null);
    try { await work; return true; } catch (e) { setFailed(e instanceof OikSysError && e.status === 409 ? es.changed : es.failed); return false; }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (client && text.trim() && await keep(add({ id: client }, { text: text.trim(), done: false }))) setText("");
  }

  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <h1 className="text-display">{es.title}</h1>
        <p className="text-body text-fg-2">{es.lede}</p>
      </header>
      {!records && error ? <EmptyState tone="error" {...(error.noAccess ? es.noAccess : es.down)} action={<Button onClick={retry}>{es.retry}</Button>} />
        : !records ? <Skeleton className="h-40" />
        : clients.length === 0 ? <EmptyState {...es.noClients} />
        : <div className="grid max-w-3xl gap-6">
            <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
              <Label>{es.client}
                <Select value={client} onValueChange={setClient}>
                  <SelectTrigger className="w-56"><SelectValue placeholder={es.choose} /></SelectTrigger>
                  <SelectContent>{clients.filter((one) => !missing.includes(one)).map((one) => <SelectItem key={one.id} value={one.id}>{one.name}</SelectItem>)}</SelectContent>
                </Select>
              </Label>
              <Label className="min-w-56 flex-1">{es.newNote}<Input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} /></Label>
              <Button type="submit" variant="primary" disabled={!client || !text.trim()}>{es.save}</Button>
            </form>
            {failed && <p role="alert" className="text-body text-bad">{failed}</p>}
            {error && <p role="status" className="text-body text-fg-2">{es.old}</p>}
            {missing.length > 0 && <p className="text-body text-fg-2">{es.missing(missing.map((one) => one.name))}</p>}
            {records.length === 0 ? <EmptyState {...es.none} /> : (
              <ul className="grid gap-3">
                {records.map((record) => (
                  <li key={record.id} className="flex items-center gap-3">
                    <Checkbox aria-label={`${es.done}: ${record.text}`} checked={record.done} onCheckedChange={(on) => keep(change(record, { done: on === true }))} />
                    <span className="grid flex-1">
                      <span className={record.done ? "text-fg-3 line-through" : undefined}>{record.text}</span>
                      <span className="text-s text-fg-2">{record.client.name}</span>
                    </span>
                    <Button variant="ghost" size="sm" aria-label={`${es.remove}: ${record.text}`} onClick={() => keep(remove(record))}>{es.remove}</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>}
    </div>
  );
}
