// Template: a table with the clients seen by whoever opens the tool. Change it for your screen.
import { useCapacidad, type Estado, type Respuestas } from "@oiksys/cliente";
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { clientRows } from "./data";
import es from "./es";

export function App() {
  const clients = useCapacidad("bff.clientes", {});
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
export function View({ state }: { state: Estado<Respuestas["bff.clientes"]> }) {
  if (state.estado === "inactivo" || state.estado === "cargando") return <Skeleton className="h-40" />;
  if (state.estado === "error") {
    const denied = state.error.sinAcceso;
    return (
      <EmptyState
        tone="error"
        title={denied ? es.noAccess.title : <span data-oiksys-marca={es.down.marca}>{es.down.title}</span>}
        description={denied ? es.noAccess.description : es.down.description}
      />
    );
  }
  const rows = clientRows(state.datos);
  if (rows.length === 0) return <EmptyState title={es.none.title} description={es.none.description} />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{es.client}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>{row.name}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
