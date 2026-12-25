import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableEmpty } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { connect } from './bridge.js';
import { ads } from './ad-data.js';
import { brand, applyContext } from './context.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

const COLUMNS = 5;
// Figures never wrap. Below 420 px five columns do not fit: the verdict moves into the ad's cell, with its word, and
// its column is hidden (from screen readers too, which hear it with the name). There the cells also have less margin and
// smaller text, because the chat chooses the font and it may be a wide one, and CPL, now the last column shown, closes
// the row.
const CELL = 'px-1 py-1.5 max-[419px]:text-s first:pl-2 last:pr-2 min-[420px]:px-2 min-[420px]:first:pl-3 min-[420px]:last:pr-3';
const LAST_NARROW = 'max-[419px]:pr-2';
const WIDE = 'hidden min-[420px]:table-cell';

function Figure({ groups, metric }) {
  if (!groups.length) return <span className="text-fg-3">—</span>;
  // Several groups (another currency, definition or source) go one below the other: they are never added.
  return groups.map((group, n) => (
    <span key={n} className="block">{group[metric] ?? <span className="text-fg-3">—</span>}</span>
  ));
}

// Under the name, without the dot: the word and the colour are enough, and the ad's column stays narrower.
function Verdict({ verdict, dot = true }) {
  if (!verdict) return <span className="text-fg-3">—</span>;
  return <Badge tone={verdict.tone} dot={dot}>{verdict.name}</Badge>;
}

function Rows({ data }) {
  if (data === null) {
    return [0, 1, 2].map(n => (
      <TableRow key={n} aria-hidden>
        <TableCell className={CELL}><Skeleton className="h-4 w-32" /></TableCell>
        {[0, 1, 2].map(m => <TableCell key={m} className={`${CELL} ${m === 2 ? LAST_NARROW : ''}`}><Skeleton className="ml-auto h-4 w-10" /></TableCell>)}
        <TableCell className={`${CELL} ${WIDE}`}><Skeleton className="h-4 w-14" /></TableCell>
      </TableRow>
    ));
  }
  if (!data.rows.length) {
    // It only talks about what is shown: the call may have come with a cursor or filters.
    return data.hasMore
      ? <TableEmpty colSpan={COLUMNS} title="En esta página no hay anuncios" description="Hay más resultados: pide a tu asistente la página siguiente." />
      : <TableEmpty colSpan={COLUMNS} title="No hay anuncios en estos resultados" />;
  }
  return data.rows.map(row => (
    <TableRow key={row.key}>
      <TableCell className={`break-anywhere ${CELL}`}>
        <span className="font-medium">{row.name}</span>
        {row.verdict && <span className="mt-1 block min-[420px]:hidden"><Verdict verdict={row.verdict} dot={false} /></span>}
      </TableCell>
      <TableCell numeric className={`${CELL} tabular-nums`}><Figure groups={row.groups} metric="spend" /></TableCell>
      <TableCell numeric className={`${CELL} tabular-nums`}><Figure groups={row.groups} metric="leads" /></TableCell>
      <TableCell numeric className={`${CELL} ${LAST_NARROW} tabular-nums`}><Figure groups={row.groups} metric="cpl" /></TableCell>
      <TableCell className={`${CELL} ${WIDE}`}><Verdict verdict={row.verdict} /></TableCell>
    </TableRow>
  ));
}

function Ads() {
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState('');
  const empty = { rows: [], client: '', dateRange: '', hasMore: false };
  useEffect(() => connect({
    app: 'oiksys-anuncios',
    onContext: applyContext,
    onResult: result => {
      if (result.isError) { setNotice('No se pudieron leer los anuncios. La respuesta del asistente explica el motivo.'); setData(empty); return; }
      setData(ads(result.structuredContent));
    },
    onCancel: () => { setNotice('La consulta se canceló.'); setData(empty); },
  }), []);
  const total = data?.rows.length;
  const count = total === undefined ? null : `${total} ${total === 1 ? 'anuncio' : 'anuncios'}${data.hasMore ? ' en esta página' : ''}`;
  return (
    <main className="widget" aria-busy={data === null}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">{data?.client ? `Anuncios · ${data.client}` : 'Anuncios'}</h1>
        <p className="text-s text-fg-3">{[brand, data?.dateRange, count].filter(Boolean).join(' · ')}</p>
      </header>
      {notice ? <p role="status" className="text-m text-fg-2">{notice}</p> : (
        <Table dense>
          <TableCaption className="sr-only">Anuncios con su gasto, leads, coste por lead y veredicto</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className={CELL}>Anuncio</TableHead>
              <TableHead scope="col" numeric className={CELL}>Gasto</TableHead>
              <TableHead scope="col" numeric className={CELL}>Leads</TableHead>
              <TableHead scope="col" numeric className={`${CELL} ${LAST_NARROW}`}><abbr title="Coste por lead" className="no-underline">CPL</abbr></TableHead>
              <TableHead scope="col" className={`${CELL} ${WIDE}`}>Veredicto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody><Rows data={data} /></TableBody>
        </Table>
      )}
      {data?.hasMore && total > 0 && <p className="mt-2 text-s text-fg-3">Hay más resultados: pide a tu asistente la página siguiente.</p>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Ads />);
