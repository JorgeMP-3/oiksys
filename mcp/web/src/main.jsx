import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@oiksys/ui/components/button';
import '../../../public/_shell/v1/shell.css';
import './style.css';
import es from './es.js';

const NAMES = { plane: 'Plane', anuncios: 'Anuncios', crm: 'CRM', tableros: 'Tableros', context: es.known, mcp: 'Agentes' };
// What every company has, also without applications. It is one thing, so there is nothing to choose.
const ALONE = ['context', 'mcp'];
// Programs installed on the person's own computer receive the access there.
const LOOPBACK = ['localhost', '127.0.0.1', '::1'];

// Where the access goes is one thing and who backs the program another: a verified one can also come back to this device.
function Requester({ name, goesTo, backedBy, verified }) {
  const here = LOOPBACK.includes(goesTo), site = <strong>{backedBy}</strong>;
  return <>
    <p className="requester"><strong>{name}</strong> {es.wants} {here ? es.thisDevice : <>{es.goesTo} <strong>{goesTo}</strong>.</>}</p>
    {verified
      ? <p className="requester">{here ? <>{es.saysItIs} {site}. {es.verifiedDevice}</> : <>{es.verified} {site}.</>}</p>
      : <p className="unverified"><strong>{es.unverified}</strong> {here ? es.unverifiedDevice : es.unverifiedSite}</p>}
  </>;
}

// On a shared computer it is whoever left the portal open. Without their name, it still says where the account comes from.
const Account = ({ person }) => <p>{person ? <>{es.account} <strong>{person}</strong>.</> : es.accountHere} {es.notYours}</p>;

// What the person allows. The connector says what this company has: without applications there is nothing to choose.
// What the agent wants to ask leaves in the name of the person, once they send it, and what it proposes is kept with their yes: it is said here, also when it is one more option.
function Allowed({ areas }) {
  if (areas.every(area => ALONE.includes(area))) return <><p>{es.can} {es.asks} {es.sends} {es.proposes}</p><p>{es.cannot}</p>{areas.map(id => <input type="hidden" name={id} value="write" key={id}/>)}</>;
  return <>
    <p>{es.ceiling}</p>
    {areas.map(id => <div className="field" key={id}><label htmlFor={id}>{NAMES[id]}</label><select id={id} name={id} defaultValue="none"><option value="none">{es.level.none}</option><option value="read">{es.level.read}</option><option value="write">{id === 'context' ? es.level.ask : es.level.write}</option></select></div>)}
    {areas.includes('context') && <p>{es.choosing} {es.asks[0].toLowerCase() + es.asks.slice(1)} {es.sends} {es.proposes} {es.neverApproves}</p>}
    <label><input type="checkbox" name="allow_delete" value="yes"/> Permitir borrar, cuando el panel también lo permita</label>
  </>;
}

function App() {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    const value = new URLSearchParams(location.hash.slice(1)).get('assertion');
    history.replaceState(null, '', location.pathname);
    if (!value) { setError('El enlace no es válido. Vuelve a conectar desde tu asistente.'); return; }
    fetch('/oauth/connect/receive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assertion: value }) })
      .then(r => r.ok ? r.json() : Promise.reject(r)).then(setData)
      .catch(r => setError(r?.status === 403 ? es.notAllowed : 'No se pudo comprobar tu sesión. Vuelve a conectar desde tu asistente.'));
  }, []);
  if (error) return <div className="page"><h1>{es.failed}</h1><p role="alert">{error}</p></div>;
  if (!data) return <div className="page"><p>Comprobando tu sesión…</p></div>;
  return <div className="page"><h1>Conectar a {data.marca}</h1><Account person={data.person}/><Requester name={data.client_name} goesTo={data.redirect_host} backedBy={data.client_host} verified={data.verified}/>
    <form method="post" action="/oauth/connect/consent"><input type="hidden" name="csrf" value={data.csrf}/>
      <Allowed areas={data.areas}/>
      <div className="actions"><Button type="submit" name="decision" value="deny">Cancelar</Button><Button type="submit" name="decision" value="allow" variant="primary">Conectar</Button></div>
    </form></div>;
}
createRoot(document.getElementById('root')).render(<App/>);
