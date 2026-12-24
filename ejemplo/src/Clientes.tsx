import { EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { useCapacidad, type Estado, type Respuestas } from "@oiksys/cliente";

export type ClienteVisible = { id: string; nombre: string };

export function Figures({ ads, crm }: { ads: Estado<Respuestas["anuncios.totales"]>; crm: Estado<Respuestas["crm.resultados"]> }) {
  const waiting = (state: string) => state === "error" ? "No disponible" : "Cargando…";
  return <>
    <TableCell>{ads.estado !== "listo" ? waiting(ads.estado) : !ads.datos.groups.length ? "Sin datos" : ads.datos.groups.map((group, i) => <div key={i}>{group.definition_id}: {group.current?.leads ?? "—"} resultados</div>)}</TableCell>
    <TableCell>{crm.estado !== "listo" ? waiting(crm.estado) : !crm.datos.sources.length ? "Sin datos" : crm.datos.sources.map((source) => <div key={source.source_id}>{source.provider}: {source.counts.leads_total ?? "—"} contactos</div>)}</TableCell>
  </>;
}

function ClientRow({ cliente }: { cliente: ClienteVisible }) {
  const ads = useCapacidad("anuncios.totales", { client_id: cliente.id, period: "last_30_days" });
  const crm = useCapacidad("crm.resultados", { client_id: cliente.id, period: "last_30_days" });
  return <TableRow><TableCell>{cliente.nombre}</TableCell><Figures ads={ads} crm={crm} /></TableRow>;
}

export function Clientes({ clientes }: { clientes: ClienteVisible[] }) {
  if (!clientes.length) return <EmptyState title="No ves ningún cliente" description="Cuando te den acceso a alguno, aparecerá aquí." />;
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead>Anuncios</TableHead><TableHead>CRM</TableHead></TableRow></TableHeader>
      <TableBody>{clientes.map((cliente) => (
        <ClientRow key={cliente.id} cliente={cliente} />
      ))}</TableBody>
    </Table>
  );
}
