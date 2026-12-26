import { useState } from "react";
import { useCapability, type ReadState, type CapabilityAnswers } from "@oiksys/client";
import { Button, ChartTooltipContent, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, EmptyState, FilterBar, FilterSelect, Segmented, Skeleton, Stat, StatGroup, Tabs, TabsContent, TabsList, TabsTrigger, chartTheme, seriesColor } from "@oiksys/ui";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import es from "./es";

type Period = keyof typeof es.periods;
const periods = Object.entries(es.periods).map(([value, label]) => ({ value, label }));
const display = (value: string | number | null | undefined) => value == null ? "—" : String(value);

export function App() {
  const clients = useCapability("bff.clientes", {});
  const [client, setClient] = useState("");
  const [period, setPeriod] = useState<Period>(() => {
    try { const saved = localStorage.getItem("panel-cliente-period"); return periods.some(p => p.value === saved) ? saved as Period : "month"; } catch { return "month"; }
  });
  function choosePeriod(value: string) {
    setPeriod(value as Period);
    try { localStorage.setItem("panel-cliente-period", value); } catch { /* Preferences are optional. */ }
  }
  return <main className="grid gap-section px-page py-8">
    <header><p className="text-caps text-fg-3">{es.label}</p><h1 className="text-display">{es.title}</h1><p className="text-body text-fg-2">{es.lede}</p></header>
    <ClientView state={clients}>{list => {
      const selected = list.some(c => c.id === client) ? client : list[0].id;
      return <><FilterBar sticky={false}><FilterSelect label={es.client} value={selected} onValueChange={setClient} options={list.map(c => ({ value: c.id, label: c.name }))} /><Segmented label={es.period} value={period} onValueChange={choosePeriod} options={periods} /></FilterBar>
        <ClientTabs key={`${selected}:${period}`} client={selected} period={period} /></>;
    }}</ClientView>
  </main>;
}

export function ClientView({ state, children }: { state: ReadState<CapabilityAnswers["bff.clientes"]>; children: (clients: CapabilityAnswers["bff.clientes"]["clients"]) => React.ReactNode }) {
  if (state.status !== "ready") return <StateMessage state={state} />;
  if (!state.data.clients.length) return <EmptyState title={es.noClients.title} description={es.noClients.description} />;
  return children(state.data.clients);
}

function StateMessage<T>({ state, plane = false }: { state: ReadState<T>; plane?: boolean }) {
  if (state.status === "idle" || state.status === "loading") return <Skeleton className="h-40" />;
  if (state.status !== "error") return null;
  return <EmptyState tone="error" title={state.error.noAccess ? (plane ? es.noAccess.plane : es.noAccess.title) : es.down.title} description={state.error.noAccess ? es.noAccess.description : es.down.description} />;
}

function ClientTabs({ client, period }: { client: string; period: Period }) {
  const ads = useCapability("anuncios.totales", { client_id: client, period });
  const crm = useCapability("crm.resultados", { client_id: client, period });
  const work = useCapability("plane.encargos", { client_id: client });
  return <Tabs defaultValue="ads"><TabsList variant="line"><TabsTrigger value="ads">{es.tabs.ads}</TabsTrigger><TabsTrigger value="crm">{es.tabs.crm}</TabsTrigger><TabsTrigger value="plane">{es.tabs.plane}</TabsTrigger></TabsList>
    <TabsContent value="ads"><AdsView state={ads} /></TabsContent><TabsContent value="crm"><CrmView state={crm} /></TabsContent><TabsContent value="plane"><WorkView state={work} client={client} /></TabsContent>
  </Tabs>;
}

export function AdsView({ state }: { state: ReadState<CapabilityAnswers["anuncios.totales"]> }) {
  if (state.status !== "ready") return <StateMessage state={state} />;
  if (!state.data.groups.length) return <EmptyState title={es.ads.none} />;
  return <div className="grid gap-section">{state.data.groups.map((group, index) => {
    const points = [{ period: es.ads.previous, leads: group.previous?.leads }, { period: es.ads.current, leads: group.current?.leads }];
    return <section key={`${group.currency}:${group.definition_id}:${index}`} className="grid gap-4"><h2 className="text-title">{group.currency} · {group.definition_id}</h2>
      <StatGroup columns={3}><Stat label={es.ads.spend} value={display(group.current?.spend)} unit={group.currency} /><Stat label={es.ads.leads} value={display(group.current?.leads)} /><Stat label={es.ads.costPerLead} value={display(group.current?.cpl)} unit={group.currency} /></StatGroup>
      <div><h3 className="text-body">{es.ads.leadsByPeriod}</h3>{points.some(p => p.leads != null) ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={points}><CartesianGrid {...chartTheme.grid} /><XAxis dataKey="period" {...chartTheme.xAxis} /><YAxis {...chartTheme.yAxis} /><Tooltip {...chartTheme.tooltip} content={<ChartTooltipContent />} /><Bar dataKey="leads" name={es.ads.leads} {...chartTheme.bar(0)} fill={seriesColor(0)} /></BarChart></ResponsiveContainer></div> : <p>{es.ads.noFigures}</p>}</div>
    </section>;
  })}</div>;
}

export function CrmView({ state }: { state: ReadState<CapabilityAnswers["crm.resultados"]> }) {
  if (state.status !== "ready") return <StateMessage state={state} />;
  if (!state.data.sources.length) return <EmptyState title={es.crm.none} />;
  return <div className="grid gap-4"><p className="text-fg-2">{es.crm.separateSources}</p>{state.data.sources.map(source => <section key={source.source_id} className="grid gap-2"><h2 className="text-title">{source.provider} · {source.source_id}</h2><StatGroup columns={3}><Stat label={es.crm.leads} value={display(source.counts.leads_total)} /><Stat label={es.crm.appointments} value={display(source.counts.appointments_total)} /><Stat label={es.crm.sales} value={display(source.counts.sales_total)} /></StatGroup></section>)}</div>;
}

export function WorkView({ state, client }: { state: ReadState<CapabilityAnswers["plane.encargos"]>; client: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (state.status !== "ready") return <StateMessage state={state} plane />;
  if (!state.data.results.length) return <EmptyState title={es.work.none} />;
  return <><ul className="grid gap-2">{state.data.results.map(item => <li key={item.id}><Button variant="secondary" onClick={() => setSelected(item.id)}>#{item.sequence_id} · {item.name}</Button></li>)}</ul><Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent><DialogHeader><DialogTitle>{es.work.detail}</DialogTitle><DialogDescription>{es.work.detailDescription}</DialogDescription></DialogHeader>{selected && <WorkDetail client={client} item={selected} />}</DialogContent></Dialog></>;
}

function WorkDetail({ client, item }: { client: string; item: string }) {
  const detail = useCapability("plane.encargo", { client_id: client, work_item_id: item });
  return <WorkDetailView state={detail} />;
}

export function WorkDetailView({ state }: { state: ReadState<CapabilityAnswers["plane.encargo"]> }) {
  if (state.status !== "ready") return <StateMessage state={state} plane />;
  const work = state.data.work_item;
  if (!work || typeof work !== "object") return <EmptyState title={es.work.noDetail} />;
  const item = work as Record<string, unknown>;
  const status = item.state && typeof item.state === "object" ? item.state as Record<string, unknown> : null;
  return <div><p>{display(typeof item.name === "string" ? item.name : null)}</p><p>{es.work.state}: {display(typeof status?.name === "string" ? status.name : null)}</p></div>;
}
