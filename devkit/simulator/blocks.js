import { createBlockRelay } from "/_sim/block-relay.mjs";
import { createNotices } from "/herramientas/notices.js";
import { createPrinter } from "/herramientas/print.js";
import es from "/_sim/es.mjs";
import "/_sim/page.js";
// The simulator is synthetic; each block still gets the box of a tool, with an opaque origin, and a capability relay.
const configUrl = new URL(location.href); configUrl.searchParams.set("config", "1");
const config = await (await fetch(configUrl)).json();
const root = document.querySelector("#block");
const rail = document.createElement("nav");
rail.textContent = `${config.tool.area?.titulo ?? es.tools} · ${config.tool.titulo}`;
root.append(rail);
const title = document.createElement("h2"); title.textContent = config.block.titulo; root.append(title);
let client = config.client, size = config.block.alto;
if (config.block.lugar === "cliente") {
  const select = document.createElement("select"); select.setAttribute("aria-label", es.chooseClient);
  for (const c of config.clients) { const option = document.createElement("option"); option.value = c.id; option.textContent = c.name; select.append(option); }
  select.value = client; select.onchange = () => { client = select.value; sendContext(); }; root.append(select);
}
const selectSize = document.createElement("select"); selectSize.setAttribute("aria-label", es.size);
for (const s of ["s", "m", "l"]) { const option = document.createElement("option"); option.value = option.textContent = s; selectSize.append(option); }
selectSize.value = size; selectSize.onchange = () => { size = selectSize.value; frame.height = { s: 160, m: 320, l: 480 }[size]; sendContext(); }; root.append(selectSize);
const frame = document.createElement("iframe"); frame.title = config.block.titulo; frame.setAttribute("sandbox", config.sandbox); frame.dataset.caja = "";
frame.width = "100%"; frame.height = { s: 160, m: 320, l: 480 }[size]; root.append(frame);
const notices = createNotices(document, frame), print = createPrinter(document, frame, notices);
addEventListener("message", ({ source, data }) => {
  if (source === null || source !== frame.contentWindow || data?.v !== 1) return;
  if (data.tipo === "oiksys-caja.v1/notice") notices.say(data.what, data.detail, data.pressed);
  if (data.tipo === "oiksys-caja.v1/print") print(data);
});
let port;
function sendContext() { port?.postMessage({ tipo: "contexto", bloque: { id: config.block.id, lugar: config.block.lugar, alto: size }, cliente: client }); }
frame.addEventListener("load", () => {
  if (port) { port.close(); frame.remove(); return; }
  const channel = new MessageChannel(); port = channel.port1;
  const relay = createBlockRelay(config, () => client, location.origin);
  port.onmessage = async ({ data }) => { const response = await relay(data); if (response) port.postMessage(response); };
  frame.contentWindow.postMessage({ v: 1, tipo: "oiksys-caja.v1/puerto" }, "*", [channel.port2]); sendContext();
});
frame.src = frame.dataset.src = `${config.tool.ruta}${config.block.documento}`;
