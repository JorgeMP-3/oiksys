const $ = selector => document.querySelector(selector);
const form = $("form"), rows = $("#rows"), add = $("#add"), total = $("#total"), state = $("#state"), retry = $("#retry");
const metres = new Intl.NumberFormat("es-ES", { style: "unit", unit: "meter", maximumFractionDigits: 3 });
const values = () => [...rows.children].map(row => [...row.querySelectorAll("input")].map(input => input.value));
const blank = ([length, count]) => !length && !count;

// Text fields keep the comma even on an English keyboard. Sum integer millimetres,
// including every cut, before converting to metres.
function calculate(focus = document.activeElement) {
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
    if (!empty) sum += part;
    // Let the person move from one box to the other before asking for a missing number.
    const editing = focus === length || focus === count;
    const badLength = !empty && !validLength && (cm !== "" || !editing);
    const badCount = !empty && !validCount && (pieces !== "" || !editing);
    length.setAttribute("aria-invalid", badLength);
    count.setAttribute("aria-invalid", badCount);
    const error = row.querySelector(".error");
    if (badLength && cm) error.textContent = length.dataset.error;
    else if (badCount && pieces) error.textContent = count.dataset.error;
    else if (badLength) error.textContent = length.dataset.missing;
    else error.textContent = badCount ? count.dataset.missing : "";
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
let stored, localId, localCopy = false, conflict = false;
function snapshot() {
  const list = values();
  return { revision, rows: list.length === 1 && blank(list[0]) ? [] : list };
}
// Keep the latest keystroke with the host even during an older, slow write. The
// tool has no storage or session of its own inside the box.
function remember(value) {
  localId = "draft-" + ++serial;
  localCopy = false;
  port.postMessage({ v: 1, id: localId, borrador: value });
}
function openList(saved, text) {
  let draft;
  try { draft = JSON.parse(text); } catch { /* No usable local copy. */ }
  if (typeof draft?.revision !== "string" || !Array.isArray(draft.rows) || draft.rows.length > 100 || !draft.rows.every(row => Array.isArray(row) && row.length === 2 && row.every(v => typeof v === "string"))) draft = null;
  const list = draft?.rows ?? saved.rows;
  if (list.length) list.forEach(insert);
  else insert();
  calculate();
  $("fieldset").disabled = false;
  revision = saved.revision;
  if (draft && JSON.stringify(draft.rows) !== JSON.stringify(saved.rows)) {
    // An interrupted save might already have reached the server. Never overwrite
    // somebody's newer edit just because this tab has come back online.
    if (draft.revision !== revision) {
      conflict = true;
      revision = draft.revision;
      return notice("conflict", true);
    }
    return changed();
  }
  if (draft) remember("");
  notice(list.length ? "saved" : "ready");
}
function notice(key, failed = false) {
  state.textContent = state.dataset[key];
  state.toggleAttribute("data-error", failed);
  retry.hidden = !failed || key === "conflict";
}
function ask() {
  if (inFlight || !port) return;
  const propia = { metodo: revision ? "PUT" : "GET", ruta: "/list" };
  if (revision) {
    propia.cuerpo = snapshot();
    notice("saving");
  }
  pending = false;
  inFlight = String(++serial);
  port.postMessage({ v: 1, id: inFlight, propia });
}
function receive({ data }) {
  if (data?.v !== 1) return;
  if (data.id === "restore" && stored) {
    if (!data.ok && data.code === "network") return notice("load", true);
    openList(stored, data.ok ? data.datos : null);
    stored = null;
    return;
  }
  if (data.id === localId) {
    localCopy = data.ok;
    return;
  }
  if (!inFlight || data.id !== inFlight) return;
  inFlight = null;
  if (!data.ok || !data.datos?.revision) {
    conflict = data.status === 409;
    if (conflict) notice("conflict", true);
    else if (!revision) notice("load", true);
    else notice(localCopy ? "failed" : "unsaved", true);
    return;
  }
  if (!revision) {
    stored = data.datos;
    port.postMessage({ v: 1, id: "restore", borrador: null });
    return;
  }
  revision = data.datos.revision;
  if (pending) return changed();
  remember("");
  notice(values().some(row => !blank(row)) ? "saved" : "ready");
}
function changed() {
  calculate();
  remember(JSON.stringify(snapshot()));
  if (conflict) return;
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
window.addEventListener("online", () => { if (!retry.hidden) ask(); });
form.addEventListener("input", changed);
form.addEventListener("focusout", event => calculate(event.relatedTarget));
form.addEventListener("submit", event => event.preventDefault());
