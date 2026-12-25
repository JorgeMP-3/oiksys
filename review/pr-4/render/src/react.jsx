import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { myClientsOf, matching, load } from "./data.js";
function Clients({ clients }) {
  const [text, setText] = useState(""), [chosen, setChosen] = useState(null), dialog = useRef(null);
  const shown = matching(clients, text);
  return <>
    <label htmlFor="f">Buscar</label><input className="ok-input" id="f" type="search" value={text} onChange={(e) => setText(e.target.value)} />
    <p role="status">{shown.length ? `${shown.length} clientes` : "Ningún cliente"}</p>
    <ul className="ok-list">{shown.map((client) => <li key={client.id}><button className="ok-btn is-primary" type="button" onClick={() => { setChosen(client); dialog.current.showModal(); }}>{client.name}</button></li>)}</ul>
    <dialog className="ok-dialog" aria-labelledby="d-t" ref={dialog}><h2 id="d-t">{chosen?.name}</h2><button className="ok-btn" type="button" onClick={() => dialog.current.close()}>Cerrar</button></dialog>
  </>;
}
const host = document.querySelector("[data-ok-clients-body]");
load().then((answer) => createRoot(host).render(<Clients clients={myClientsOf(answer)} />));
