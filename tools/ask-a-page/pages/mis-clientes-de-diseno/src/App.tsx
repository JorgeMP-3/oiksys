// The labels of the folders of the archive: one for each client that whoever opens the page sees. The sheet that is seen is
// the one that is printed: in its real size or, alone on a very wide screen, larger.
import { useState } from "react";
import { Printer } from "lucide-react";
import { useCapability, type CapabilityAnswers, type ReadState } from "@oiksys/client";
import { Button, Checkbox, EmptyState, Input, Label, Segmented, Skeleton, cn } from "@oiksys/ui";
import { clientsOf, sheetsOf, type Client, type Kind } from "./data";
import es from "./es";

export function App() {
  const clients = useCapability("bff.clientes", {});
  return (
    <div className="mx-auto grid max-w-[1240px] min-[1600px]:max-w-[1800px] gap-8 px-page pt-10 pb-16 print:block print:max-w-none print:p-0">
      <h1 className="text-hero leading-tight font-bold tracking-tight [font-stretch:115%] print:hidden">{es.title}</h1>
      <View state={clients} />
    </div>
  );
}

/** The screen for each state of the read. Apart from App, to test it without a browser. */
export function View({ state }: { state: ReadState<CapabilityAnswers["bff.clientes"]> }) {
  if (state.status === "idle" || state.status === "loading") return <Skeleton className="h-[480px]" />;
  if (state.status === "error") {
    const denied = state.error.noAccess;
    return (
      <EmptyState
        tone="error"
        title={denied ? es.noAccess.title : <span data-oiksys-marca={es.down.marca}>{es.down.title}</span>}
        description={denied ? es.noAccess.description : es.down.description}
      />
    );
  }
  const clients = clientsOf(state.data);
  if (clients.length === 0) return <EmptyState title={es.none.title} description={es.none.description} />;
  return <Labels clients={clients} />;
}

function Labels({ clients }: { clients: Client[] }) {
  const [without, setWithout] = useState<string[]>([]);
  const [kind, setKind] = useState<Kind>("cover");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const chosen = clients.filter((c) => !without.includes(c.id));
  const sheets = sheetsOf(chosen, kind);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_300px] print:block">
      <section aria-label={es.sheet} className="overflow-x-auto bg-accent-soft p-6 sm:p-8 min-[1600px]:flex min-[1600px]:flex-wrap min-[1600px]:justify-center min-[1600px]:gap-8 print:block print:overflow-visible print:bg-transparent print:p-0">
        {sheets.length === 0 ? <p className="py-24 text-center text-lead text-fg-2">{es.empty}</p> : sheets.map((sheet, i) => <Sheet key={i} clients={sheet} kind={kind} year={year} large={sheets.length === 1} />)}
      </section>

      <div className="grid gap-10 max-lg:order-first print:hidden">
        <div className="grid gap-4">
          <p className="grid" aria-live="polite">
            <strong className="text-h1 leading-tight font-bold [font-stretch:115%]">{es.labels(chosen.length)}</strong>
            <span className="text-lead text-fg-2">{es.sheets(sheets.length)}</span>
          </p>
          <Button variant="primary" className="h-12 text-base" disabled={chosen.length === 0} onClick={() => window.print()}><Printer aria-hidden />{es.print}</Button>
          <p className="text-b text-fg-2">{es.steps}</p>
        </div>
        <div className="grid gap-6">
          <div className="grid justify-items-start gap-2">
            <span className="text-b font-medium text-fg-2">{es.kind}</span>
            <Segmented label={es.kind} options={[{ value: "cover", label: es.kinds.cover }, { value: "spine", label: es.kinds.spine }]} value={kind} onValueChange={(value) => setKind(value as Kind)} />
          </div>
          <Label className="w-24 text-b">{es.year}<Input inputMode="numeric" maxLength={9} value={year} onChange={(e) => setYear(e.target.value)} /></Label>
        </div>
        <fieldset className="grid gap-1">
          <legend className="mb-2 text-b font-medium text-fg-2">{es.which}</legend>
          {clients.map((client) => (
            <label key={client.id} className="flex min-h-9 cursor-pointer items-center gap-3 text-base">
              <Checkbox checked={!without.includes(client.id)} onCheckedChange={(on) => setWithout((list) => (on === true ? list.filter((id) => id !== client.id) : [...list, client.id]))} />
              {client.name}
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

/** What comes out of the printer: ink on white paper, whatever the colours of the screen are. */
function Sheet({ clients, kind, year, large }: { clients: Client[]; kind: Kind; year: string; large: boolean }) {
  return (
    <ul className={cn("sheet mx-auto mb-8 flex w-[190mm] flex-wrap content-start gap-[4mm] bg-white p-[8mm] text-black last:mb-0 min-[1600px]:mx-0 min-[1600px]:mb-0", large && "min-[1600px]:[zoom:1.6] print:[zoom:1]")}>
      {clients.map((client) => (kind === "cover" ? (
        <li key={client.id} className="flex h-[41mm] w-[85mm] items-stretch gap-[4mm] overflow-hidden border border-dashed border-neutral-400 p-[4mm]">
          <Letter name={client.name} className="w-[19mm] text-[15mm]" />
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <strong className="text-[6mm] leading-[1.12] font-bold text-balance [font-stretch:110%] [overflow-wrap:anywhere]">{client.name}</strong>
            <span className="flex justify-between gap-2 text-[3.2mm] leading-none"><span>{es.company}</span><span className="font-semibold">{year}</span></span>
          </div>
        </li>
      ) : (
        <li key={client.id} className="flex h-[190mm] w-[55mm] flex-col items-center gap-[7mm] overflow-hidden border border-dashed border-neutral-400 p-[5mm]">
          <Letter name={client.name} className="h-[30mm] w-full text-[22mm]" />
          <strong className="flex min-h-0 flex-1 items-center text-[11mm] leading-[1.1] font-bold text-balance [font-stretch:110%] [writing-mode:vertical-rl]">{client.name}</strong>
          <span className="grid justify-items-center gap-[1.5mm] text-[3.6mm] leading-none"><span className="text-[7mm] font-bold">{year}</span>{es.company}</span>
        </li>
      )))}
    </ul>
  );
}

/** The letter by which the folder is found on the shelf. Drawn with a line, because printers leave out the grounds. */
function Letter({ name, className }: { name: string; className: string }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center border-[0.8mm] border-black leading-none font-black [font-stretch:115%] ${className}`}>{[...name][0]?.toLocaleUpperCase("es")}</span>;
}
