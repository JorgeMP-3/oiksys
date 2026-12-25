import { html, render } from "lit-html";
import { myClientsOf, matching, load } from "./data.js";
const host = document.querySelector("[data-ok-clients-body]");
const clients = myClientsOf(await load());
let text = "", chosen = null;
const dialog = () => host.querySelector("dialog");
const open = (client) => { chosen = client; draw(); dialog().showModal(); };
function draw() {
  const shown = matching(clients, text);
  render(html`<label for="f">Buscar</label><input class="ok-input" id="f" type="search" @input=${(e) => { text = e.target.value; draw(); }}>
    <p role="status">${shown.length ? `${shown.length} clientes` : "Ningún cliente"}</p>
    <ul class="ok-list">${shown.map((client) => html`<li><button class="ok-btn is-primary" type="button" @click=${() => open(client)}>${client.name}</button></li>`)}</ul>
    <dialog class="ok-dialog" aria-labelledby="d-t"><h2 id="d-t">${chosen?.name}</h2><button class="ok-btn" type="button" @click=${() => dialog().close()}>Cerrar</button></dialog>`, host);
}
host.replaceChildren();
draw();
