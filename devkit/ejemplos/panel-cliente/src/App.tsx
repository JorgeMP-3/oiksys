import { useState } from "react";
import { useCapacidad, type Estado, type Respuestas } from "@oiksys/cliente";
import { Button, ChartTooltipContent, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, EmptyState, FilterBar, FilterSelect, Segmented, Skeleton, Stat, StatGroup, Tabs, TabsContent, TabsList, TabsTrigger, chartTheme, seriesColor } from "@oiksys/ui";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Period = "last_7_days" | "last_30_days" | "month";
const periods = [{ value: "last_7_days", label: "7 días" }, { value: "last_30_days", label: "30 días" }, { value: "month", label: "Este mes" }];
const display = (value: string | number | null | undefined) => value == null ? "—" : String(value);

export function App() {
  const clients = useCapacidad("bff.clientes", {});
  const [client, setClient] = useState("");
  const [period, setPeriod] = useState<Period>(() => {
    try { const saved = localStorage.getItem("panel-cliente-period"); return periods.some(p => p.value === saved) ? saved as Period : "month"; } catch { return "month"; }
  });
  function choosePeriod(value: string) {
    setPeriod(value as Period);
    try { localStorage.setItem("panel-cliente-period", value); } catch { /* Preferences are optional. */ }
  }
  return <main className="grid gap-section px-page py-8">
    <header><p className="text-caps text-fg-3">Herramienta del equipo</p><h1 className="text-display">Panel de cliente</h1><p className="text-body text-fg-2">Campañas, resultados y piezas del cliente.</p></header>
    <ClientView state={clients}>{list => {
      const selected = list.some(c => c.id === client) ? client : list[0].id;
      return <><FilterBar sticky={false}><FilterSelect label="Cliente" value={selected} onValueChange={setClient} options={list.map(c => ({ value: c.id, label: c.name }))} /><Segmented label="Periodo" value={period} onValueChange={choosePeriod} options={periods} /></FilterBar>
        <ClientTabs key={`${selected}:${period}`} client={selected} period={period} /></>;
    }}</ClientView>
  </main>;
}

export function ClientView({ state, children }: { state: Estado<Respuestas["bff.clientes"]>; children: (clients: Respuestas["bff.clientes"]["clients"]) => React.ReactNode }) {
  if (state.estado !== "listo") return <StateMessage state={state} />;
  if (!state.datos.clients.length) return <EmptyState title="No ves ningún cliente" description="Cuando te den acceso a alguno, aparecerá aquí." />;
  return children(state.datos.clients);
}

function StateMessage<T>({ state, plane = false }: { state: Estado<T>; plane?: boolean }) {
  if (state.estado === "inactivo" || state.estado === "cargando") return <Skeleton className="h-40" />;
  if (state.estado !== "error") return null;
  return <EmptyState tone="error" title={state.error.sinAcceso ? (plane ? "No tienes acceso a Plane" : "No tienes acceso a estos datos") : "OikSys no responde ahora"} description={state.error.sinAcceso ? "Pide el permiso en Administración si lo necesitas." : "Vuelve a intentarlo en un rato."} />;
}

function ClientTabs({ client, period }: { client: string; period: Period }) {
  const ads = useCapacidad("anuncios.totales", { client_id: client, period });
  const crm = useCapacidad("crm.resultados", { client_id: client, period });
  const work = useCapacidad("plane.encargos", { client_id: client });
  return <Tabs defaultValue="ads"><TabsList variant="line"><TabsTrigger value="ads">Anuncios</TabsTrigger><TabsTrigger value="crm">Resultados del CRM</TabsTrigger><TabsTrigger value="plane">Piezas en Plane</TabsTrigger></TabsList>
    <TabsContent value="ads"><AdsView state={ads} /></TabsContent><TabsContent value="crm"><CrmView state={crm} /></TabsContent><TabsContent value="plane"><WorkView state={work} client={client} /></TabsContent>
  </Tabs>;
}

export function AdsView({ state }: { state: Estado<Respuestas["anuncios.totales"]> }) {
  if (state.estado !== "listo") return <StateMessage state={state} />;
  if (!state.datos.groups.length) return <EmptyState title="No hay datos de anuncios" />;
  return <div className="grid gap-section">{state.datos.groups.map((group, index) => {
    const points = [{ period: "Anterior", leads: group.previous?.leads }, { period: "Actual", leads: group.current?.leads }];
    return <section key={`${group.currency}:${group.definition_id}:${index}`} className="grid gap-4"><h2 className="text-title">{group.currency} · {group.definition_id}</h2>
      <StatGroup columns={3}><Stat label="Gasto" value={display(group.current?.spend)} unit={group.currency} /><Stat label="Leads" value={display(group.current?.leads)} /><Stat label="Coste por lead" value={display(group.current?.cpl)} unit={group.currency} /></StatGroup>
      <div><h3 className="text-body">Leads por periodo</h3>{points.some(p => p.leads != null) ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={points}><CartesianGrid {...chartTheme.grid} /><XAxis dataKey="period" {...chartTheme.xAxis} /><YAxis {...chartTheme.yAxis} /><Tooltip {...chartTheme.tooltip} content={<ChartTooltipContent />} /><Bar dataKey="leads" name="Leads" {...chartTheme.bar(0)} fill={seriesColor(0)} /></BarChart></ResponsiveContainer></div> : <p>No hay cifras para el gráfico.</p>}</div>
    </section>;
  })}</div>;
}

export function CrmView({ state }: { state: Estado<Respuestas["crm.resultados"]> }) {
  if (state.estado !== "listo") return <StateMessage state={state} />;
  if (!state.datos.sources.length) return <EmptyState title="No hay resultados del CRM" />;
  return <div className="grid gap-4"><p className="text-fg-2">Las fuentes pueden repetir leads; se muestran por separado.</p>{state.datos.sources.map(source => <section key={source.source_id} className="grid gap-2"><h2 className="text-title">{source.provider} · {source.source_id}</h2><StatGroup columns={3}><Stat label="Leads" value={display(source.counts.leads_total)} /><Stat label="Citas" value={display(source.counts.appointments_total)} /><Stat label="Ventas" value={display(source.counts.sales_total)} /></StatGroup></section>)}</div>;
}

export function WorkView({ state, client }: { state: Estado<Respuestas["plane.encargos"]>; client: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (state.estado !== "listo") return <StateMessage state={state} plane />;
  if (!state.datos.results.length) return <EmptyState title="No hay piezas en Plane" />;
  return <><ul className="grid gap-2">{state.datos.results.map(item => <li key={item.id}><Button variant="secondary" onClick={() => setSelected(item.id)}>#{item.sequence_id} · {item.name}</Button></li>)}</ul><Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent><DialogHeader><DialogTitle>Detalle de la pieza</DialogTitle><DialogDescription>Información de Plane para esta pieza.</DialogDescription></DialogHeader>{selected && <WorkDetail client={client} item={selected} />}</DialogContent></Dialog></>;
}

function WorkDetail({ client, item }: { client: string; item: string }) {
  const detail = useCapacidad("plane.encargo", { client_id: client, work_item_id: item });
  return <WorkDetailView state={detail} />;
}

export function WorkDetailView({ state }: { state: Estado<Respuestas["plane.encargo"]> }) {
  if (state.estado !== "listo") return <StateMessage state={state} plane />;
  const work = state.datos.work_item;
  if (!work || typeof work !== "object") return <EmptyState title="No hay detalle de esta pieza" />;
  const item = work as Record<string, unknown>;
  const status = item.state && typeof item.state === "object" ? item.state as Record<string, unknown> : null;
  return <div><p>{display(typeof item.name === "string" ? item.name : null)}</p><p>Estado: {display(typeof status?.name === "string" ? status.name : null)}</p></div>;
}
