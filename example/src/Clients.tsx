import { EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { useCapacidad, type Estado, type Respuestas } from "@oiksys/cliente";
import es from "./es";

export type VisibleClient = { id: string; name: string };

/** The two figures of a client. An unknown one is «—», never zero. */
export function Figures({ ads, crm }: { ads: Estado<Respuestas["anuncios.totales"]>; crm: Estado<Respuestas["crm.resultados"]> }) {
  const waiting = (state: string) => state === "error" ? es.unavailable : es.loading;
  return <>
    <TableCell>{ads.estado !== "listo" ? waiting(ads.estado) : !ads.datos.groups.length ? es.noData : ads.datos.groups.map((group, i) => <div key={i}>{group.definition_id}: {group.current?.leads ?? "—"} {es.results}</div>)}</TableCell>
    <TableCell>{crm.estado !== "listo" ? waiting(crm.estado) : !crm.datos.sources.length ? es.noData : crm.datos.sources.map((source) => <div key={source.source_id}>{source.provider}: {source.counts.leads_total ?? "—"} {es.contacts}</div>)}</TableCell>
  </>;
}

function ClientRow({ client }: { client: VisibleClient }) {
  const ads = useCapacidad("anuncios.totales", { client_id: client.id, period: "last_30_days" });
  const crm = useCapacidad("crm.resultados", { client_id: client.id, period: "last_30_days" });
  return <TableRow><TableCell>{client.name}</TableCell><Figures ads={ads} crm={crm} /></TableRow>;
}

export function Clients({ clients }: { clients: VisibleClient[] }) {
  if (!clients.length) return <EmptyState title={es.none.title} description={es.none.description} />;
  return (
    // On a phone the figures take two lines instead of leaving the last column out of sight.
    <Table className="[&_td]:py-2 [&_td]:whitespace-normal">
      <TableHeader><TableRow><TableHead>{es.client}</TableHead><TableHead>{es.ads}</TableHead><TableHead>{es.crm}</TableHead></TableRow></TableHeader>
      <TableBody>{clients.map((client) => (
        <ClientRow key={client.id} client={client} />
      ))}</TableBody>
    </Table>
  );
}
