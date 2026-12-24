// Template: a table with the clients seen by whoever opens the tool. Change it for your screen.
import { useCapacidad, type Estado, type Respuestas } from "@oiksys/cliente";
import { EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { filasDeClientes } from "./datos";

export function App() {
  const clientes = useCapacidad("bff.clientes", {});
  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <p className="text-caps text-fg-3">Herramienta del equipo</p>
        <h1 className="text-display">Mi herramienta</h1>
        <p className="text-body text-fg-2">Los clientes que ves en OikSys.</p>
      </header>
      <Vista estado={clientes} />
    </div>
  );
}

/** The screen for each state of the read. Apart from App, to test it without a browser. */
export function Vista({ estado }: { estado: Estado<Respuestas["bff.clientes"]> }) {
  if (estado.estado === "inactivo" || estado.estado === "cargando") return <Skeleton className="h-40" />;
  if (estado.estado === "error") {
    const e = estado.error;
    return (
      <EmptyState
        tone="error"
        title={e.sinAcceso ? "No tienes acceso a estos datos" : <span data-oiksys-marca="{marca} no responde ahora">OikSys no responde ahora</span>}
        description={e.sinAcceso ? "Pide el permiso en Administración si lo necesitas." : "No es que no haya datos: vuelve a intentarlo en un rato."}
      />
    );
  }
  const filas = filasDeClientes(estado.datos);
  if (filas.length === 0) return <EmptyState title="No ves ningún cliente" description="Cuando te den acceso a alguno, aparecerá aquí." />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Cliente</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={f.id}>
            <TableCell>{f.nombre}</TableCell>

          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
