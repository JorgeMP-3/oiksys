import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@oiksys/ui/components/table';
import { Badge } from '@oiksys/ui/components/badge';
import { Skeleton } from '@oiksys/ui/components/feedback';
import { conectar } from './puente.js';
import { marca, aplicarContexto } from './contexto.js';
import { resultados } from './resultados.js';
import '../../../../public/_shell/v1/shell.css';
import './widget.css';

// Por debajo de 420 px las celdas estrechan su margen: dos importes de nueve cifras en dólares caben a 360 px.
const ESTRECHA = 'max-[419px]:px-1.5 max-[419px]:first:pl-2 max-[419px]:last:pr-2';

// Cabecera de fila: un <th> con el aspecto de una celda, no el de la cabecera de columna.
const Fila = ({ children }) => (
  <th scope="row" className={`h-row px-3 py-1.5 text-left align-middle font-normal whitespace-nowrap first:pl-4 group-data-[dense]/table:h-row-dense ${ESTRECHA}`}>
    {children}
  </th>
);

const mayuscula = texto => texto ? texto[0].toLocaleUpperCase('es-ES') + texto.slice(1) : '';

function Cabeceras({ datos, primera }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col" className={ESTRECHA}>{primera}</TableHead>
        <TableHead scope="col" numeric className={ESTRECHA}>{mayuscula(datos.actual.corto) || 'Mes pedido'}</TableHead>
        <TableHead scope="col" numeric className={ESTRECHA}>{mayuscula(datos.anterior.corto) || 'Mes anterior'}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function Pedidos({ datos }) {
  const celda = ({ valor, fuente }) => (
    <TableCell numeric className={`py-1.5 tabular-nums ${ESTRECHA}`}>
      <span className="font-medium">{valor}</span>
      {fuente && <span className="corta block text-s text-fg-3">{fuente}</span>}
    </TableCell>
  );
  return (
    <section aria-labelledby="ventas" className="mb-3">
      <h2 id="ventas" className="mb-1 text-m font-semibold text-fg">Ventas</h2>
      <Table dense>
        <TableCaption className="sr-only">Pedidos del mes pedido y del anterior, con su fuente</TableCaption>
        <Cabeceras datos={datos} primera="Concepto" />
        <TableBody>
          <TableRow>
            <Fila>Pedidos</Fila>
            {celda(datos.actual.pedidos)}
            {celda(datos.anterior.pedidos)}
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}

function Cuenta({ datos, cuenta }) {
  const titulo = ['Meta', cuenta.nombre, cuenta.moneda].filter(Boolean).join(' · ');
  const id = `cuenta-${cuenta.clave}`;
  return (
    <section aria-labelledby={id} className="mb-3">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-m font-semibold text-fg">{titulo}</h2>
        {cuenta.prueba && <Badge tone="neutral">Datos de prueba</Badge>}
      </div>
      {cuenta.filas.length ? (
        <Table dense>
          <TableCaption className="sr-only">{`${titulo}: totales a nivel de ${cuenta.nivel || 'cuenta'}, mes pedido y anterior`}</TableCaption>
          <Cabeceras datos={datos} primera="Métrica" />
          <TableBody>
            {cuenta.filas.map(fila => (
              <TableRow key={fila.clave}>
                <Fila>{fila.etiqueta}</Fila>
                <TableCell numeric className={`py-1.5 tabular-nums ${ESTRECHA}`}>{fila.actual}</TableCell>
                <TableCell numeric className={`py-1.5 tabular-nums ${ESTRECHA}`}>{fila.anterior}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <p className="text-s text-fg-3">Sin cifras en estos meses.</p>}
      {cuenta.nivel && <p className="mt-1 text-s text-fg-3">Totales a nivel de {cuenta.nivel}.</p>}
      {cuenta.avisos.length > 0 && (
        <ul className="mt-1 text-s text-fg-2">{cuenta.avisos.map(aviso => <li key={aviso}>{aviso}</li>)}</ul>
      )}
    </section>
  );
}

function Cargando() {
  return (
    <div aria-hidden className="grid gap-2">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

function Resultados() {
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => conectar({
    app: 'oiksys-resultados',
    alContexto: aplicarContexto,
    alResultado: resultado => {
      if (resultado.isError) { setAviso('No se pudieron leer los resultados. La respuesta del asistente explica el motivo.'); return; }
      setDatos(resultados(resultado.structuredContent));
    },
    alCancelar: () => setAviso('La consulta se canceló.'),
  }), []);
  const periodo = datos && datos.actual.mes && datos.anterior.mes ? `${datos.actual.mes} frente a ${datos.anterior.mes}` : '';
  return (
    <main className="widget" aria-busy={datos === null && !aviso}>
      <header className="widget-cabecera">
        <h1 className="text-b font-semibold text-fg">Resultados del cliente</h1>
        <p className="text-s text-fg-3">{[marca, datos?.cliente, periodo].filter(Boolean).join(' · ')}</p>
      </header>
      {aviso ? <p role="status" className="text-m text-fg-2">{aviso}</p> : datos === null ? <Cargando /> : (
        <>
          <Pedidos datos={datos} />
          {datos.cuentas.map(cuenta => <Cuenta key={cuenta.clave} datos={datos} cuenta={cuenta} />)}
          {!datos.cuentas.length && (
            <p className="text-s text-fg-3">
              {datos.sinConector ? 'La conexión con Meta no está configurada para este cliente.' : 'Sin cifras de anuncios en estos meses.'}
            </p>
          )}
          {datos.sinConsultar > 0 && (
            <p className="mt-1 text-s text-fg-2">
              {datos.sinConsultar === 1 ? 'Una cuenta no se pudo consultar.' : `${datos.sinConsultar} cuentas no se pudieron consultar.`}
            </p>
          )}
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Resultados />);
