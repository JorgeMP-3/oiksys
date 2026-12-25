import { el } from "/srv/oiksys/public/_frame/v1/dom.js";
import { myClientsOf, matching, load } from "./data.js";
const host = document.querySelector("[data-ok-clients-body]");
const clients = myClientsOf(await load());
const list = el("ul", { class: "ok-list" }), status = el("p", { role: "status" });
const title = el("h2", { id: "d-t" }), close = el("button", { class: "ok-btn", type: "button", text: "Cerrar" });
const dialog = el("dialog", { class: "ok-dialog", "aria-labelledby": "d-t" }, title, close);
const input = el("input", { class: "ok-input", id: "f", type: "search" });
const open = (client) => { title.textContent = client.name; dialog.showModal(); };
function draw() {
  const shown = matching(clients, input.value);
  status.textContent = shown.length ? `${shown.length} clientes` : "Ningún cliente";
  list.replaceChildren(...shown.map((client) => { const b = el("button", { class: "ok-btn is-primary", type: "button", text: client.name }); b.addEventListener("click", () => open(client)); return el("li", {}, b); }));
}
close.addEventListener("click", () => dialog.close());
input.addEventListener("input", draw);
host.replaceChildren(el("label", { for: "f", text: "Buscar" }), input, status, list, dialog);
draw();
