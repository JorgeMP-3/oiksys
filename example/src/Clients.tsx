import { EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@oiksys/ui";
import { useCapability, type ReadState, type CapabilityAnswers } from "@oiksys/client";
import es from "./es";

export type VisibleClient = { id: string; name: string };

/** The two figures of a client. An unknown one is «—», never zero. */
export function Figures({ ads, crm }: { ads: ReadState<CapabilityAnswers["anuncios.totales"]>; crm: ReadState<CapabilityAnswers["crm.resultados"]> }) {
  const waiting = (state: string) => state === "error" ? es.unavailable : es.loading;
  return <>
    <TableCell>{ads.status !== "ready" ? waiting(ads.status) : !ads.data.groups.length ? es.noData : ads.data.groups.map((group, i) => <div key={i}>{group.definition_id}: {group.current?.leads ?? "—"} {es.results}</div>)}</TableCell>
    <TableCell>{crm.status !== "ready" ? waiting(crm.status) : !crm.data.sources.length ? es.noData : crm.data.sources.map((source) => <div key={source.source_id}>{source.provider}: {source.counts.leads_total ?? "—"} {es.contacts}</div>)}</TableCell>
  </>;
}

function ClientRow({ client }: { client: VisibleClient }) {
  const ads = useCapability("anuncios.totales", { client_id: client.id, period: "last_30_days" });
  const crm = useCapability("crm.resultados", { client_id: client.id, period: "last_30_days" });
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
