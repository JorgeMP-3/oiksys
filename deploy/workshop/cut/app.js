const $ = selector => document.querySelector(selector);
const form = $("form"), rows = $("#rows"), add = $("#add"), total = $("#total"), state = $("#state"), retry = $("#retry");
const metres = new Intl.NumberFormat("es-ES", { style: "unit", unit: "meter", maximumFractionDigits: 3 });
const values = () => [...rows.children].map(row => [...row.querySelectorAll("input")].map(input => input.value));
const blank = ([length, count]) => !length && !count;

// Text fields keep the comma even on an English keyboard. Sum integer millimetres,
// including every cut, before converting to metres.
function measure([length, count]) {
  const cm = length.trim(), pieces = count.trim(), empty = !cm && !pieces;
  const mm = /^\d+([.,]\d)?$/.test(cm) ? Math.round(Number(cm.replace(",", ".")) * 10) : 0;
  const validLength = mm >= 1 && mm <= 100000;
  const validCount = /^\d+$/.test(pieces) && Number(pieces) >= 1 && Number(pieces) <= 10000;
  return { cm, pieces, empty, validLength, validCount, part: validLength && validCount ? mm * Number(pieces) : NaN };
}
const long = sum => Number.isFinite(sum) && sum > 0 ? metres.format(sum / 1000) : "—";

function calculate(focus = document.activeElement) {
  let sum = 0, index = 0;
  for (const row of rows.children) {
    const [length, count] = row.querySelectorAll("input");
    const { cm, pieces, empty, validLength, validCount, part } = measure([length.value, count.value]);
    row.setAttribute("aria-label", row.dataset.name + " " + ++index);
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
    const subtotal = row.querySelector(".subtotal");
    subtotal.textContent = long(part);
    subtotal.toggleAttribute("data-empty", subtotal.textContent === "—");
  }
  total.value = long(sum);
  total.toggleAttribute("data-empty", total.value === "—");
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
let stored, localId, localCopy = false;
// What was sent last, and every list whose answer never came: any of those may be the saved one.
let sent = null, unanswered = [];
// Another screen saved first. Nothing else is sent until the person chooses a list, and `revision` stays the one
// this screen started from: if the draft is opened again, it meets the same question. `looking`: they asked to see both.
let conflict = false, looking = false;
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
function fill(list) {
  rows.replaceChildren();
  if (list.length) list.forEach(row => insert(row));
  else insert();
}
function openList(saved, text) {
  let draft;
  try { draft = JSON.parse(text); } catch { /* No usable local copy. */ }
  if (typeof draft?.revision !== "string" || !Array.isArray(draft.rows) || draft.rows.length > 100 || !draft.rows.every(row => Array.isArray(row) && row.length === 2 && row.every(v => typeof v === "string"))) draft = null;
  const list = draft?.rows ?? saved.rows;
  fill(list);
  calculate();
  $("fieldset").disabled = false;
  revision = saved.revision;
  if (draft && JSON.stringify(draft.rows) !== JSON.stringify(saved.rows)) {
    // An interrupted save might already have reached the server. Never overwrite
    // somebody's newer edit just because this tab has come back online.
    if (draft.revision !== revision) {
      conflict = looking = true;
      revision = draft.revision;
      return settle(saved);
    }
    return changed();
  }
  if (draft) remember("");
  notice(list.length ? "saved" : "ready");
}

// ── Two lists: the saved one and the one on this screen ──
const written = list => list.filter(row => !blank(row));
// What a list has and the other one does not, whatever their order.
function only(list, other) {
  const key = row => row.map(value => value.trim().replace(".", ",")).join("|"), left = other.map(key);
  return list.filter(row => {
    const at = left.indexOf(key(row));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}
const same = (a, b) => !only(a, b).length && !only(b, a).length;
/** What the workshop has now, after a conflict. Only the person decides between two lists that are different. */
function settle(saved) {
  const mine = written(values()), theirs = written(saved.rows);
  if (same(mine, theirs)) return keep(saved);
  // A save reached the workshop and its answer did not reach this screen: nobody else has changed anything.
  if (unanswered.some(list => same(list, theirs))) return keep(saved, false);
  if (!looking) return notice("conflict", true);
  for (const [id, list, other, use] of [["#theirs", theirs, mine, () => { fill(saved.rows); keep(saved); }], ["#mine", mine, theirs, () => keep(saved, false)]]) {
    const own = only(list, other), equal = list.length - own.length, note = $(id + " .same");
    $(id + " ul").replaceChildren(...own.map(row => {
      const { cm, pieces } = measure(row);
      return Object.assign(document.createElement("li"), { textContent: `${cm || "—"} cm × ${pieces || "—"}` });
    }));
    note.textContent = !list.length ? choice.dataset.none : equal === 1 ? choice.dataset.one : equal ? choice.dataset.many.replace("{n}", equal) : "";
    $(id + " b").textContent = long(list.reduce((sum, row) => sum + measure(row).part, 0));
    $(id + " button").onclick = () => {
      show(false);
      use();
      state.focus();
    };
  }
  notice("both");
  show(true);
  $("#choice h2").focus();
}
const choice = $("#choice");
function show(both) {
  choice.hidden = !both;
  $("#list").hidden = both;
}
/** From here on, this screen follows the saved list. `done`: it already has these measures. */
function keep(saved, done = true) {
  ({ revision } = saved);
  unanswered = [];
  conflict = looking = false;
  if (!done) return changed();
  calculate();
  remember("");
  notice(written(values()).length ? "saved" : "ready");
}

function notice(key, failed = false) {
  state.textContent = state.dataset[key];
  state.toggleAttribute("data-error", failed);
  retry.hidden = !failed;
  retry.textContent = key === "conflict" ? retry.dataset.both : retry.dataset.again;
}
function ask() {
  if (inFlight || !port) return;
  const reading = !revision || conflict, own = { metodo: reading ? "GET" : "PUT", ruta: "/list" };
  if (!reading) {
    own.cuerpo = snapshot();
    sent = written(own.cuerpo.rows);
    notice("saving");
  }
  pending = false;
  inFlight = String(++serial);
  port.postMessage({ v: 1, id: inFlight, propia: own });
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
    if (conflict) notice(looking ? "unread" : "conflict", true);
    else if (data.status === 409) {
      conflict = true;
      ask();
    } else if (!revision) notice("load", true);
    else {
      unanswered.push(sent);
      notice(localCopy ? "failed" : "unsaved", true);
    }
    return;
  }
  if (conflict) return settle(data.datos);
  if (!revision) {
    stored = data.datos;
    port.postMessage({ v: 1, id: "restore", borrador: null });
    return;
  }
  revision = data.datos.revision;
  unanswered = [];
  if (pending) return changed();
  remember("");
  notice(written(values()).length ? "saved" : "ready");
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
retry.addEventListener("click", () => {
  looking = conflict;
  ask();
});
// Coming back online never opens the question by itself: somebody may be writing.
window.addEventListener("online", () => { if (!retry.hidden && !conflict) ask(); });
form.addEventListener("input", changed);
form.addEventListener("focusout", event => calculate(event.relatedTarget));
form.addEventListener("submit", event => event.preventDefault());
