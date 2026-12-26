// The list of the guide (guide.mjs): one change open at a time, and the marks of the owner. They stay in this browser;
// nothing is sent anywhere.
const KEY = "better:answers", OPEN = "better:open", words = JSON.parse(document.getElementById("gd-words").textContent), ports = JSON.parse(document.documentElement.dataset.ports);
const read = (key, or, store = "localStorage") => { try { return JSON.parse(window[store].getItem(key)) ?? or; } catch { return or; } };
const write = (key, value, store = "localStorage") => { try { window[store].setItem(key, JSON.stringify(value)); } catch { /* private mode: they last as long as the page */ } };
const $ = (selector, from = document) => from.querySelector(selector), all = [...document.querySelectorAll("details[id]")], asked = all.filter(({ dataset }) => dataset.ask), said = read(KEY, {});

for (const link of document.querySelectorAll("a[data-company]")) {
  const to = new URL(link.href);
  if (ports[link.dataset.company]) to.port = ports[link.dataset.company];
  link.href = to.href;
}

const valueOf = ({ id }) => (Object.hasOwn(words.answers, said[id] ?? "") ? said[id] : "");
function draw() {
  for (const one of asked) {
    const value = valueOf(one), mark = $("summary [data-said]", one);
    mark.textContent = words.answers[value] ?? "";
    mark.dataset.said = value;
  }
  $("[data-count]").textContent = words.count.replace("{done}", asked.filter(valueOf).length).replace("{all}", asked.length);
}
for (const one of asked) {
  for (const input of document.getElementsByName(one.id)) {
    input.checked = valueOf(one) === input.value;
    input.addEventListener("change", () => { said[one.id] = input.value; write(KEY, said); draw(); });
  }
}
draw();

// One open at a time, with its name at the top: the page is never longer than the list and one change. The one that was
// open is so again when somebody comes back from touching it. The box of the small ones stays open around each of them.
for (const one of all) {
  one.addEventListener("toggle", () => {
    if (!one.open) { if (read(OPEN, "", "sessionStorage") === one.id) write(OPEN, "", "sessionStorage"); return; }
    // Of two that open at once, the one inside is the one that was asked for.
    if ($("details[id][open]", one)) return;
    write(OPEN, one.id, "sessionStorage");
    for (const other of all) if (other !== one && !other.contains(one)) other.open = false;
    one.scrollIntoView({ block: "start" });
  });
}
for (const button of document.querySelectorAll("[data-next]")) button.addEventListener("click", () => { const next = document.getElementById(button.dataset.next); next.open = true; $("summary", next).focus({ preventScroll: true }); });
const last = document.getElementById(location.hash.slice(1) || read(OPEN, "", "sessionStorage"));
const open = (one) => { for (const around of all) if (around.contains(one)) around.open = true; };
if (all.includes(last)) open(last);

// On a computer, the pictures of the two sizes.
const see = (size) => { document.body.dataset.see = size; for (const button of document.querySelectorAll("button[data-see]")) button.setAttribute("aria-pressed", String(button.dataset.see === size)); };
for (const button of document.querySelectorAll("button[data-see]")) button.addEventListener("click", () => see(button.dataset.see));

const answer = () => Object.entries(words.lines).map(([value, line]) => [line, asked.filter((one) => valueOf(one) === value).map(({ dataset }) => dataset.ask)]).filter(([, list]) => list.length).map(([line, list]) => `${line}\n${list.join("\n")}`).join("\n\n");
const copy = $("[data-copy]"), box = $("[data-answer]");
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(answer()); copy.textContent = words.copied; setTimeout(() => { copy.textContent = words.copy; }, 2500); }
  catch { $("textarea", box).value = answer(); box.showModal(); $("textarea", box).select(); }
});
$("[data-close]").addEventListener("click", () => box.close());
