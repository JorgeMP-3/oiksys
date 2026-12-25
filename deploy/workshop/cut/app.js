const $ = selector => document.querySelector(selector);
const form = $("form"), rows = $("#rows"), add = $("#add"), total = $("#total"), state = $("#state"), retry = $("#retry");
const metres = new Intl.NumberFormat("es-ES", { style: "unit", unit: "meter", maximumFractionDigits: 3 });
const values = () => [...rows.children].map(row => [...row.querySelectorAll("input")].map(input => input.value));
const blank = ([length, count]) => !length && !count;

// Text fields keep the comma even on an English keyboard. Sum integer millimetres,
// including every cut, before converting to metres.
function calculate() {
  let sum = 0, index = 0;
  for (const row of rows.children) {
    const [length, count] = row.querySelectorAll("input");
    const cm = length.value.trim(), pieces = count.value.trim();
    const mm = /^\d+([.,]\d)?$/.test(cm) ? Math.round(Number(cm.replace(",", ".")) * 10) : 0;
    const validLength = mm >= 1 && mm <= 100000;
    const validCount = /^\d+$/.test(pieces) && Number(pieces) >= 1 && Number(pieces) <= 10000;
    const empty = !cm && !pieces;
    row.setAttribute("aria-label", row.dataset.name + " " + ++index);
    const part = validLength && validCount ? mm * Number(pieces) : NaN;
    sum += part;
    length.setAttribute("aria-invalid", !empty && !validLength);
    count.setAttribute("aria-invalid", !empty && !validCount);
    const error = row.querySelector(".error");
    if (empty) error.textContent = rows.childElementCount > 1 ? row.dataset.empty : "";
    else if (!validLength && cm || !cm && validCount) error.textContent = length.dataset.error;
    else error.textContent = validCount ? "" : count.dataset.error;
    row.querySelector(".subtotal").textContent = Number.isFinite(part) ? metres.format(part / 1000) : "—";
  }
  total.value = Number.isFinite(sum) && sum > 0 ? metres.format(sum / 1000) : "—";
  add.disabled = rows.childElementCount >= 100;
  $("#limit").hidden = !add.disabled;
}

let next = 0;
function insert([cm, count] = ["", ""]) {
  const row = $("template").content.firstElementChild.cloneNode(true);
  const [length, pieces] = row.querySelectorAll("input");
  length.value = cm;
  pieces.value = count;
  const error = row.querySelector(".error");
  error.id = "error-" + ++next;
  for (const input of [length, pieces]) input.setAttribute("aria-describedby", error.id);
  row.querySelector("button").addEventListener("click", () => {
    const near = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    (near?.querySelector("input") ?? insert()).focus();
    changed();
  });
  rows.append(row);
  return length;
}

// Only the port handed over by the box can read or save this person's list. Serialise
// writes and keep the latest edits while one is in flight.
let port, revision, pending = false, inFlight = null, serial = 0;
function notice(key, failed = false) {
  state.textContent = state.dataset[key];
  state.toggleAttribute("data-error", failed);
  retry.hidden = !failed || key === "conflict";
}
function ask() {
  if (inFlight || !port) return;
  const propia = { metodo: revision ? "PUT" : "GET", ruta: "/list" };
  if (revision) {
    const list = values();
    propia.cuerpo = { revision, rows: list.length === 1 && blank(list[0]) ? [] : list };
    notice("saving");
  }
  pending = false;
  inFlight = String(++serial);
  port.postMessage({ v: 1, id: inFlight, propia });
}
function receive({ data }) {
  if (!inFlight || data?.id !== inFlight || data.v !== 1) return;
  inFlight = null;
  if (!data.ok || !data.datos?.revision) {
    notice(data.status === 409 ? "conflict" : revision ? "failed" : "load", true);
    return;
  }
  if (!revision) {
    if (data.datos.rows.length) data.datos.rows.forEach(insert);
    else insert();
    calculate();
    $("fieldset").disabled = false;
  }
  revision = data.datos.revision;
  if (pending) ask();
  else notice(values().some(row => !blank(row)) ? "saved" : "ready");
}
function changed() {
  calculate();
  pending = true;
  ask();
}
window.addEventListener("message", event => {
  if (port || event.source !== parent || event.data?.tipo !== "oiksys-caja.v1/puerto" || event.data.v !== 1 || !event.ports[0]) return;
  port = event.ports[0];
  port.onmessage = receive;
  ask();
});
add.addEventListener("click", () => {
  insert().focus();
  changed();
});
retry.addEventListener("click", ask);
form.addEventListener("input", changed);
form.addEventListener("submit", event => event.preventDefault());
