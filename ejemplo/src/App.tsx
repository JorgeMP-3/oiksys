import { Button, EmptyState, Skeleton } from "@oiksys/ui";
import { useEffect, useState } from "react";
import { Clientes, type ClienteVisible } from "./Clientes";
import { ErrorOikSys } from "@oiksys/cliente";
import { cargarClientes } from "./datos";

type Estado = { estado: "cargando" } | { estado: "listo"; clientes: ClienteVisible[] } | { estado: "error"; error: ErrorOikSys };

export function App() {
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState<Estado>({ estado: "cargando" });
  useEffect(() => {
    const corte = new AbortController();
    setEstado({ estado: "cargando" });
    cargarClientes(corte.signal)
      .then((clientes) => setEstado({ estado: "listo", clientes }))
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setEstado({ estado: "error", error: error instanceof ErrorOikSys ? error : new ErrorOikSys(0, "no_disponible", "bff.clientes") });
      });
    return () => corte.abort();
  }, [intento]);
  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <p className="text-caps text-fg-3">Herramienta del equipo · ejemplo</p>
        <h1 className="text-display">Resumen de clientes</h1>
        <p className="text-body text-fg-2">Los clientes que puedes ver y el estado de sus datos.</p>
      </header>
      <Vista estado={estado} onReintentar={() => setIntento((n) => n + 1)} />
    </div>
  );
}

export function Vista({ estado, onReintentar }: { estado: Estado; onReintentar?: () => void }) {
  if (estado.estado === "cargando") return <Skeleton className="h-64" />;
  if (estado.estado === "error") {
    const sinAcceso = [401, 403, 404].includes(estado.error.status) && estado.error.code !== "caja_fuera_del_manifiesto";
    return <EmptyState tone="error" title={sinAcceso ? "No tienes acceso a estos datos" : "Datos no disponibles"}
      description={sinAcceso ? "Pide el permiso en Administración si lo necesitas." : "No se pueden leer los clientes ahora. Vuelve a intentarlo en un rato."}
      action={sinAcceso ? undefined : <Button onClick={onReintentar}>Reintentar</Button>} />;
  }
  return <Clientes clientes={estado.clientes} />;
}
