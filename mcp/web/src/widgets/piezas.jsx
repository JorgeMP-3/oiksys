import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableEmpty } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { conectar } from './puente.js';
import { piezas } from './datos.js';
import { marca, aplicarContexto } from './contexto.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

// The badge breaks at spaces, and inside a word only if it is long. If it always broke, the table would shrink the
// state's column to one letter and «En diseño» would come out in syllables.
const PALABRA_LARGA = /\S{12,}/;

function Estado({ estado }) {
  if (!estado) return <span className="text-fg-3">—</span>;
  return (
    <Badge tone={estado.color ? 'neutral' : estado.tono} dot={!estado.color}
      className={`h-auto min-h-5 py-0.5 leading-tight whitespace-normal ${PALABRA_LARGA.test(estado.nombre) ? 'corta' : ''}`}>
      {estado.color && <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: estado.color }} />}
      {estado.nombre}
    </Badge>
  );
}

function Filas({ datos }) {
  if (datos === null) {
    return [0, 1, 2].map(n => (
      <TableRow key={n} aria-hidden>
        <TableCell><Skeleton className="h-4 w-48" /></TableCell>
        <TableCell><Skeleton className="h-4 w-20" /></TableCell>
        <TableCell><Skeleton className="h-4 w-24" /></TableCell>
      </TableRow>
    ));
  }
  if (!datos.filas.length) {
    // It only talks about what is shown: the call may have come with a cursor, so an empty page, even the last one,
    // says nothing about the rest of the project.
    return datos.hayMas
      ? <TableEmpty colSpan={3} title="En esta página no hay piezas en curso" description="Hay más resultados: pide a tu asistente la página siguiente." />
      : <TableEmpty colSpan={3} title="No hay piezas en curso en estos resultados" />;
  }
  return datos.filas.map(fila => (
    <TableRow key={fila.clave}>
      <TableCell className="corta py-1.5">
        {fila.referencia && <span className="mr-2 inline-block font-mono text-s whitespace-nowrap text-fg-3">{fila.referencia}</span>}
        <span className="font-medium">{fila.nombre}</span>
      </TableCell>
      <TableCell className="py-1.5"><Estado estado={fila.estado} /></TableCell>
      <TableCell className="corta py-1.5">
        {fila.responsables.length ? fila.responsables.join(', ') : <span className="text-fg-3">Sin asignar</span>}
      </TableCell>
    </TableRow>
  ));
}

function Piezas() {
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => conectar({
    app: 'oiksys-piezas',
    alContexto: aplicarContexto,
    alResultado: resultado => {
      if (resultado.isError) { setAviso('No se pudieron leer las piezas. La respuesta del asistente explica el motivo.'); setDatos({ filas: [], hayMas: false }); return; }
      setDatos(piezas(resultado.structuredContent));
    },
    alCancelar: () => { setAviso('La consulta se canceló.'); setDatos({ filas: [], hayMas: false }); },
  }), []);
  const total = datos?.filas.length;
  const cuenta = total === undefined ? null : `${total} ${total === 1 ? 'pieza' : 'piezas'}${datos.hayMas ? ' en esta página' : ''}`;
  return (
    <main className="widget" aria-busy={datos === null}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">Piezas en curso</h1>
        <p className="text-s text-fg-3">{[marca, 'Plane', cuenta].filter(Boolean).join(' · ')}</p>
      </header>
      {aviso ? <p role="status" className="text-m text-fg-2">{aviso}</p> : (
        <Table dense>
          <TableCaption className="sr-only">Piezas en curso con su estado y responsables</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Pieza</TableHead>
              <TableHead scope="col">Estado</TableHead>
              <TableHead scope="col">Responsable</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody><Filas datos={datos} /></TableBody>
        </Table>
      )}
      {datos?.hayMas && total > 0 && <p className="mt-2 text-s text-fg-3">Hay más resultados: pide a tu asistente la página siguiente.</p>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Piezas />);
