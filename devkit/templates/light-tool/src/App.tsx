// Template: a table with the clients seen by whoever opens the tool. Change it for your screen.
import { useCapability, type ReadState, type CapabilityAnswers } from "@oiksys/client";
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { clientRows } from "./data";
import es from "./es";

export function App() {
  const clients = useCapability("bff.my-clients", {});
  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <p className="text-caps text-fg-3">{es.label}</p>
        <h1 className="text-display">{es.title}</h1>
        <p className="text-body text-fg-2">{es.lede}</p>
      </header>
      <View state={clients} />
    </div>
  );
}

/** The screen for each state of the read. Apart from App, to test it without a browser. */
export function View({ state }: { state: ReadState<CapabilityAnswers["bff.my-clients"]> }) {
  if (state.status === "idle" || state.status === "loading") return <Skeleton className="h-40" />;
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
  const rows = clientRows(state.data);
  if (rows.length === 0) return <EmptyState title={es.none.title} description={es.none.description} />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{es.client}</TableHead>
          <TableHead>{es.line}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>{row.name}</TableCell>
            <TableCell className="text-fg-2">{row.line ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
