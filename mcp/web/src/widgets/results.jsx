import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { connect } from './bridge.js';
import { brand, applyContext } from './context.js';
import { results } from './result-data.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

// Below 420 px the cells have less margin: two amounts of nine figures in dollars fit in 360 px.
const NARROW = 'max-[419px]:px-1.5 max-[419px]:first:pl-2 max-[419px]:last:pr-2';

// Row header: a <th> that looks like a cell, not like a column header.
const RowHeader = ({ children }) => (
  <th scope="row" className={`h-row px-3 py-1.5 text-left align-middle font-normal whitespace-nowrap first:pl-4 group-data-[dense]/table:h-row-dense ${NARROW}`}>
    {children}
  </th>
);

const capitalize = text => text ? text[0].toLocaleUpperCase('es-ES') + text.slice(1) : '';

function Headers({ data, first }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col" className={NARROW}>{first}</TableHead>
        <TableHead scope="col" numeric className={NARROW}>{capitalize(data.current.short) || 'Mes pedido'}</TableHead>
        <TableHead scope="col" numeric className={NARROW}>{capitalize(data.previous.short) || 'Mes anterior'}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function Orders({ data }) {
  const cell = ({ value, source }) => (
    <TableCell numeric className={`py-1.5 tabular-nums ${NARROW}`}>
      <span className="font-medium">{value}</span>
      {source && <span className="break-anywhere block text-s text-fg-3">{source}</span>}
    </TableCell>
  );
  return (
    <section aria-labelledby="sales" className="mb-3">
      <h2 id="sales" className="mb-1 text-m font-semibold text-fg">Ventas</h2>
      <Table dense>
        <TableCaption className="sr-only">Pedidos del mes pedido y del anterior, con su fuente</TableCaption>
        <Headers data={data} first="Concepto" />
        <TableBody>
          <TableRow>
            <RowHeader>Pedidos</RowHeader>
            {cell(data.current.orders)}
            {cell(data.previous.orders)}
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}

function Account({ data, account }) {
  const title = ['Meta', account.name, account.currency].filter(Boolean).join(' · ');
  const id = `account-${account.key}`;
  return (
    <section aria-labelledby={id} className="mb-3">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-m font-semibold text-fg">{title}</h2>
        {account.isTest && <Badge tone="neutral">Datos de prueba</Badge>}
      </div>
      {account.rows.length ? (
        <Table dense>
          <TableCaption className="sr-only">{`${title}: totales a nivel de ${account.level || 'cuenta'}, mes pedido y anterior`}</TableCaption>
          <Headers data={data} first="Métrica" />
          <TableBody>
            {account.rows.map(row => (
              <TableRow key={row.key}>
                <RowHeader>{row.label}</RowHeader>
                <TableCell numeric className={`py-1.5 tabular-nums ${NARROW}`}>{row.current}</TableCell>
                <TableCell numeric className={`py-1.5 tabular-nums ${NARROW}`}>{row.previous}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <p className="text-s text-fg-3">Sin cifras en estos meses.</p>}
      {account.level && <p className="mt-1 text-s text-fg-3">Totales a nivel de {account.level}.</p>}
      {account.notices.length > 0 && (
        <ul className="mt-1 text-s text-fg-2">{account.notices.map(notice => <li key={notice}>{notice}</li>)}</ul>
      )}
    </section>
  );
}

function Loading() {
  return (
    <div aria-hidden className="grid gap-2">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

function Results() {
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => connect({
    app: 'oiksys-resultados',
    onContext: applyContext,
    onResult: result => {
      if (result.isError) { setNotice('No se pudieron leer los resultados. La respuesta del asistente explica el motivo.'); return; }
      setData(results(result.structuredContent));
    },
    onCancel: () => setNotice('La consulta se canceló.'),
  }), []);
  const period = data && data.current.monthText && data.previous.monthText ? `${data.current.monthText} frente a ${data.previous.monthText}` : '';
  return (
    <main className="widget" aria-busy={data === null && !notice}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">Resultados del cliente</h1>
        <p className="text-s text-fg-3">{[brand, data?.client, period].filter(Boolean).join(' · ')}</p>
      </header>
      {notice ? <p role="status" className="text-m text-fg-2">{notice}</p> : data === null ? <Loading /> : (
        <>
          <Orders data={data} />
          {data.accounts.map(account => <Account key={account.key} data={data} account={account} />)}
          {!data.accounts.length && (
            <p className="text-s text-fg-3">
              {data.noConnector ? 'La conexión con Meta no está configurada para este cliente.' : 'Sin cifras de anuncios en estos meses.'}
            </p>
          )}
          {data.unqueried > 0 && (
            <p className="mt-1 text-s text-fg-2">
              {data.unqueried === 1 ? 'Una cuenta no se pudo consultar.' : `${data.unqueried} cuentas no se pudieron consultar.`}
            </p>
          )}
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Results />);
