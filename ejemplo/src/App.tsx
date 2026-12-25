// Example: the clients a person sees, with their ads and CRM figures. Each figure is read apart, so one that fails or
// has no permission does not hide the others.
import { Button, EmptyState, Skeleton } from "@oiksys/ui";
import { useEffect, useState } from "react";
import { ErrorOikSys } from "@oiksys/cliente";
import { Clients, type VisibleClient } from "./Clientes";
import { loadClients } from "./datos";
import es from "./es";

type State = { status: "loading" } | { status: "ready"; clients: VisibleClient[] } | { status: "error"; error: ErrorOikSys };

export function App() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    loadClients(controller.signal)
      .then((clients) => setState({ status: "ready", clients }))
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setState({ status: "error", error: error instanceof ErrorOikSys ? error : new ErrorOikSys(0, "no_disponible", "bff.clientes") });
      });
    return () => controller.abort();
  }, [attempt]);
  return (
    <div className="grid gap-section px-page py-8">
      <header className="grid gap-1">
        <p className="text-caps text-fg-3">{es.label}</p>
        <h1 className="text-display">{es.title}</h1>
        <p className="text-body text-fg-2">{es.lede}</p>
      </header>
      <View state={state} onRetry={() => setAttempt((n) => n + 1)} />
    </div>
  );
}

/** The screen for each state of the read. Apart from App, to test it without a browser. */
export function View({ state, onRetry }: { state: State; onRetry?: () => void }) {
  if (state.status === "loading") return <Skeleton className="h-64" />;
  if (state.status === "error") {
    const denied = [401, 403, 404].includes(state.error.status) && state.error.code !== "caja_fuera_del_manifiesto";
    const text = denied ? es.noAccess : es.down;
    return <EmptyState tone="error" title={text.title} description={text.description}
      action={denied ? undefined : <Button onClick={onRetry}>{es.tryAgain}</Button>} />;
  }
  return <Clients clients={state.clients} />;
}
