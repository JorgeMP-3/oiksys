import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@oiksys/ui/components/button";
import { Input } from "@oiksys/ui/components/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@oiksys/ui/components/dropdown-menu";
import { items, send } from "./api.js";
import "./kit.css";

function Tray() {
  const [rows, setRows] = useState(items), [open, setOpen] = useState(null), [text, setText] = useState("");
  const [bar, setBar] = useState(null), [focus, setFocus] = useState(null);
  const titles = useRef(new Map());
  const shown = rows.filter((row) => row.title.toLowerCase().includes(text.toLowerCase()));
  const chosen = rows.find((row) => row.id === open);
  useEffect(() => { if (focus) titles.current.get(focus.id)?.focus(); }, [focus]);
  const put = (row, at) => setRows((now) => (now.some((other) => other.id === row.id) ? now : now.toSpliced(at, 0, row)));
  const close = () => { setFocus({ id: open }); setOpen(null); };
  async function done(row) {
    const at = rows.indexOf(row), i = shown.indexOf(row), mine = { row, at };
    setRows((now) => now.filter((other) => other.id !== row.id));
    if (open === row.id) setOpen(null);
    setFocus({ id: (shown[i + 1] ?? shown[i - 1])?.id });
    setBar(mine);
    try { await send(row.id); } catch {
      put(row, at);
      setBar((now) => (now === mine ? { row, failed: true } : now));
    }
  }
  const later = (row) => { setRows((now) => [...now.filter((other) => other.id !== row.id), row]); setFocus({ id: row.id }); };
  const undo = () => { put(bar.row, bar.at); setFocus({ id: bar.row.id }); setBar(null); };
  const walk = (event, i) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    titles.current.get(shown[i + step]?.id)?.focus();
  };
  return (
    <div onKeyDown={(event) => { if (event.key === "Escape" && open !== null && !event.defaultPrevented) close(); }}>
      <label htmlFor="f">Buscar</label>
      <Input id="f" type="search" value={text} onChange={(event) => setText(event.target.value)} />
      <p role="status">{shown.length ? `${shown.length} pendientes` : "Nada que coincida"}</p>
      {bar && <div className="ok-alert" role="status">{bar.failed ? `No se ha podido guardar «${bar.row.title}».` : <>«{bar.row.title}», hecha. <Button size="sm" onClick={undo}>Deshacer</Button></>}</div>}
      <div className="probe-split">
        <ul className="ok-list" aria-label="Bandeja">
          {shown.map((row, i) => (
            <li className="ok-item" key={row.id}>
              <button className="ok-link" type="button" aria-current={row.id === open || undefined} ref={(node) => { titles.current.set(row.id, node); }} onKeyDown={(event) => walk(event, i)} onClick={() => setOpen(row.id)}>{row.title}</button>
              <Button size="sm" aria-label={`Hecho: ${row.title}`} onClick={() => done(row)}>Hecho</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="sm" aria-label={`Más acciones de ${row.title}`}>⋯</Button></DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={() => later(row)}>Más tarde</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setOpen(row.id)}>Abrir</DropdownMenuItem>
                  <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
        {chosen && <aside className="ok-card" aria-label="Detalle"><h2 className="ok-h2">{chosen.title}</h2><p>{chosen.client} · {chosen.due}</p><Button size="sm" onClick={close}>Cerrar</Button></aside>}
      </div>
    </div>
  );
}
createRoot(document.querySelector("[data-ok-clients-body]")).render(<Tray />);
