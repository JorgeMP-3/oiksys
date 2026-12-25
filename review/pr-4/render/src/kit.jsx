import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@oiksys/ui/components/button";
import { Input } from "@oiksys/ui/components/input";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@oiksys/ui/components/dialog";
import { myClientsOf, matching, load } from "./data.js";
import "./kit.css";
function Clients({ clients }) {
  const [text, setText] = useState("");
  const shown = matching(clients, text);
  return <>
    <label htmlFor="f">Buscar</label><Input id="f" type="search" value={text} onChange={(e) => setText(e.target.value)} />
    <p role="status">{shown.length ? `${shown.length} clientes` : "Ningún cliente"}</p>
    <ul className="ok-list">{shown.map((client) => <li key={client.id}><Dialog><DialogTrigger asChild><Button variant="primary">{client.name}</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined}><DialogTitle>{client.name}</DialogTitle></DialogContent></Dialog></li>)}</ul>
  </>;
}
const host = document.querySelector("[data-ok-clients-body]");
load().then((answer) => createRoot(host).render(<Clients clients={myClientsOf(answer)} />));
