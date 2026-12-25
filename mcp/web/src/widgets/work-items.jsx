import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableEmpty } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { connect } from './bridge.js';
import { workItems } from './work-item-data.js';
import { brand, applyContext } from './context.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

// The badge breaks at spaces, and inside a word only if it is long. If it always broke, the table would shrink the
// state's column to one letter and «En diseño» would come out in syllables.
const LONG_WORD = /\S{12,}/;

function Status({ state }) {
  if (!state) return <span className="text-fg-3">—</span>;
  return (
    <Badge tone={state.color ? 'neutral' : state.tone} dot={!state.color}
      className={`h-auto min-h-5 py-0.5 leading-tight whitespace-normal ${LONG_WORD.test(state.name) ? 'break-anywhere' : ''}`}>
      {state.color && <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: state.color }} />}
      {state.name}
    </Badge>
  );
}

function Rows({ data }) {
  if (data === null) {
    return [0, 1, 2].map(n => (
      <TableRow key={n} aria-hidden>
        <TableCell><Skeleton className="h-4 w-48" /></TableCell>
        <TableCell><Skeleton className="h-4 w-20" /></TableCell>
        <TableCell><Skeleton className="h-4 w-24" /></TableCell>
      </TableRow>
    ));
  }
  if (!data.rows.length) {
    // It only talks about what is shown: the call may have come with a cursor, so an empty page, even the last one,
    // says nothing about the rest of the project.
    return data.hasMore
      ? <TableEmpty colSpan={3} title="En esta página no hay piezas en curso" description="Hay más resultados: pide a tu asistente la página siguiente." />
      : <TableEmpty colSpan={3} title="No hay piezas en curso en estos resultados" />;
  }
  return data.rows.map(row => (
    <TableRow key={row.key}>
      <TableCell className="break-anywhere py-1.5">
        {row.reference && <span className="mr-2 inline-block font-mono text-s whitespace-nowrap text-fg-3">{row.reference}</span>}
        <span className="font-medium">{row.name}</span>
      </TableCell>
      <TableCell className="py-1.5"><Status state={row.state} /></TableCell>
      <TableCell className="break-anywhere py-1.5">
        {row.assignees.length ? row.assignees.join(', ') : <span className="text-fg-3">Sin asignar</span>}
      </TableCell>
    </TableRow>
  ));
}

function WorkItems() {
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => connect({
    app: 'oiksys-piezas',
    onContext: applyContext,
    onResult: result => {
      if (result.isError) { setNotice('No se pudieron leer las piezas. La respuesta del asistente explica el motivo.'); setData({ rows: [], hasMore: false }); return; }
      setData(workItems(result.structuredContent));
    },
    onCancel: () => { setNotice('La consulta se canceló.'); setData({ rows: [], hasMore: false }); },
  }), []);
  const total = data?.rows.length;
  const count = total === undefined ? null : `${total} ${total === 1 ? 'pieza' : 'piezas'}${data.hasMore ? ' en esta página' : ''}`;
  return (
    <main className="widget" aria-busy={data === null}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">Piezas en curso</h1>
        <p className="text-s text-fg-3">{[brand, 'Plane', count].filter(Boolean).join(' · ')}</p>
      </header>
      {notice ? <p role="status" className="text-m text-fg-2">{notice}</p> : (
        <Table dense>
          <TableCaption className="sr-only">Piezas en curso con su estado y responsables</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Pieza</TableHead>
              <TableHead scope="col">Estado</TableHead>
              <TableHead scope="col">Responsable</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody><Rows data={data} /></TableBody>
        </Table>
      )}
      {data?.hasMore && total > 0 && <p className="mt-2 text-s text-fg-3">Hay más resultados: pide a tu asistente la página siguiente.</p>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<WorkItems />);
