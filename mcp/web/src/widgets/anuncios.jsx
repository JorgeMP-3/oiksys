import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableEmpty } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { conectar } from './puente.js';
import { anuncios } from './datos-anuncios.js';
import { marca, aplicarContexto } from './contexto.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

const COLUMNAS = 5;
// Figures never wrap. Below 420 px five columns do not fit: the verdict moves into the ad's cell, with its word, and
// its column is hidden (from screen readers too, which hear it with the name). There the cells also have less margin and
// smaller text, because the chat chooses the font and it may be a wide one, and CPL, now the last column shown, closes
// the row.
const CELDA = 'px-1 py-1.5 max-[419px]:text-s first:pl-2 last:pr-2 min-[420px]:px-2 min-[420px]:first:pl-3 min-[420px]:last:pr-3';
const ULTIMA_ESTRECHA = 'max-[419px]:pr-2';
const ANCHA = 'hidden min-[420px]:table-cell';

function Cifra({ grupos, clave }) {
  if (!grupos.length) return <span className="text-fg-3">—</span>;
  // Several groups (another currency, definition or source) go one below the other: they are never added.
  return grupos.map((grupo, n) => (
    <span key={n} className="block">{grupo[clave] ?? <span className="text-fg-3">—</span>}</span>
  ));
}

// Under the name, without the dot: the word and the colour are enough, and the ad's column stays narrower.
function Veredicto({ veredicto, punto = true }) {
  if (!veredicto) return <span className="text-fg-3">—</span>;
  return <Badge tone={veredicto.tono} dot={punto}>{veredicto.nombre}</Badge>;
}

function Filas({ datos }) {
  if (datos === null) {
    return [0, 1, 2].map(n => (
      <TableRow key={n} aria-hidden>
        <TableCell className={CELDA}><Skeleton className="h-4 w-32" /></TableCell>
        {[0, 1, 2].map(m => <TableCell key={m} className={`${CELDA} ${m === 2 ? ULTIMA_ESTRECHA : ''}`}><Skeleton className="ml-auto h-4 w-10" /></TableCell>)}
        <TableCell className={`${CELDA} ${ANCHA}`}><Skeleton className="h-4 w-14" /></TableCell>
      </TableRow>
    ));
  }
  if (!datos.filas.length) {
    // It only talks about what is shown: the call may have come with a cursor or filters.
    return datos.hayMas
      ? <TableEmpty colSpan={COLUMNAS} title="En esta página no hay anuncios" description="Hay más resultados: pide a tu asistente la página siguiente." />
      : <TableEmpty colSpan={COLUMNAS} title="No hay anuncios en estos resultados" />;
  }
  return datos.filas.map(fila => (
    <TableRow key={fila.clave}>
      <TableCell className={`corta ${CELDA}`}>
        <span className="font-medium">{fila.nombre}</span>
        {fila.veredicto && <span className="mt-1 block min-[420px]:hidden"><Veredicto veredicto={fila.veredicto} punto={false} /></span>}
      </TableCell>
      <TableCell numeric className={`${CELDA} tabular-nums`}><Cifra grupos={fila.grupos} clave="gasto" /></TableCell>
      <TableCell numeric className={`${CELDA} tabular-nums`}><Cifra grupos={fila.grupos} clave="leads" /></TableCell>
      <TableCell numeric className={`${CELDA} ${ULTIMA_ESTRECHA} tabular-nums`}><Cifra grupos={fila.grupos} clave="cpl" /></TableCell>
      <TableCell className={`${CELDA} ${ANCHA}`}><Veredicto veredicto={fila.veredicto} /></TableCell>
    </TableRow>
  ));
}

function Anuncios() {
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState('');
  const vacio = { filas: [], cliente: '', ventana: '', hayMas: false };
  useEffect(() => conectar({
    app: 'oiksys-anuncios',
    alContexto: aplicarContexto,
    alResultado: resultado => {
      if (resultado.isError) { setAviso('No se pudieron leer los anuncios. La respuesta del asistente explica el motivo.'); setDatos(vacio); return; }
      setDatos(anuncios(resultado.structuredContent));
    },
    alCancelar: () => { setAviso('La consulta se canceló.'); setDatos(vacio); },
  }), []);
  const total = datos?.filas.length;
  const cuenta = total === undefined ? null : `${total} ${total === 1 ? 'anuncio' : 'anuncios'}${datos.hayMas ? ' en esta página' : ''}`;
  return (
    <main className="widget" aria-busy={datos === null}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">{datos?.cliente ? `Anuncios · ${datos.cliente}` : 'Anuncios'}</h1>
        <p className="text-s text-fg-3">{[marca, datos?.ventana, cuenta].filter(Boolean).join(' · ')}</p>
      </header>
      {aviso ? <p role="status" className="text-m text-fg-2">{aviso}</p> : (
        <Table dense>
          <TableCaption className="sr-only">Anuncios con su gasto, leads, coste por lead y veredicto</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className={CELDA}>Anuncio</TableHead>
              <TableHead scope="col" numeric className={CELDA}>Gasto</TableHead>
              <TableHead scope="col" numeric className={CELDA}>Leads</TableHead>
              <TableHead scope="col" numeric className={`${CELDA} ${ULTIMA_ESTRECHA}`}><abbr title="Coste por lead" className="no-underline">CPL</abbr></TableHead>
              <TableHead scope="col" className={`${CELDA} ${ANCHA}`}>Veredicto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody><Filas datos={datos} /></TableBody>
        </Table>
      )}
      {datos?.hayMas && total > 0 && <p className="mt-2 text-s text-fg-3">Hay más resultados: pide a tu asistente la página siguiente.</p>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Anuncios />);
