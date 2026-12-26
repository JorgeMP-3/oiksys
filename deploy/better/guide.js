// The marks of the owner on each proposal (guide.mjs). They stay in this browser; nothing is sent anywhere.
const KEY = "better:answers", words = JSON.parse(document.getElementById("gd-words").textContent), ports = JSON.parse(document.documentElement.dataset.ports);
const read = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or; } catch { return or; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: they last as long as the page */ } };
const all = [...document.querySelectorAll(".gd-one")], said = read(KEY, {}), $ = (selector) => document.querySelector(selector);

for (const link of document.querySelectorAll("a[data-company]")) {
  const to = new URL(link.href);
  if (ports[link.dataset.company]) to.port = ports[link.dataset.company];
  link.href = to.href;
}

function draw() {
  const n = { in: 0, out: 0 };
  for (const { id } of all) {
    const value = said[id];
    if (value in n) n[value]++;
    const mark = $(`[data-said="${id}"]`);
    mark.textContent = value ? words.answers[value] : "";
    mark.dataset.value = value ?? "";
  }
  $("[data-count]").textContent = words.count.replace("{in}", n.in).replace("{out}", n.out).replace("{rest}", all.length - n.in - n.out);
}
for (const { id } of all) {
  for (const input of document.getElementsByName(id)) {
    input.checked = said[id] === input.value;
    input.addEventListener("change", () => { said[id] = input.value; write(KEY, said); draw(); });
  }
}
draw();

const see = (size) => {
  document.body.dataset.see = size;
  for (const button of document.querySelectorAll("[data-see]")) if (button.localName === "button") button.setAttribute("aria-pressed", String(button.dataset.see === size));
};
for (const button of document.querySelectorAll("button[data-see]")) button.addEventListener("click", () => { see(button.dataset.see); write("better:see", button.dataset.see); });
see(read("better:see", matchMedia("(min-width: 60rem)").matches ? "mac" : "phone"));

const answer = () => Object.entries(words.lines).map(([value, line]) => [line, all.filter(({ id }) => (said[id] ?? "") === value).map(({ dataset }) => `${dataset.n}. ${dataset.name}`)]).filter(([, list]) => list.length).map(([line, list]) => `${line}\n${list.join("\n")}`).join("\n\n");
const copy = $("[data-copy]"), box = $("[data-answer]");
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(answer()); copy.textContent = words.copied; setTimeout(() => { copy.textContent = words.copy; }, 2500); }
  catch { box.querySelector("textarea").value = answer(); box.showModal(); box.querySelector("textarea").select(); }
});
$("[data-close]").addEventListener("click", () => box.close());
