// The list of the guide (guide.mjs): one change open at a time, and the marks of the owner. They stay in this browser;
// nothing is sent anywhere.
const KEY = "better:answers", LEFT = "better:left", OPEN = "better:open", AT = "better:at", DRAFT = "ok:draft:", words = JSON.parse(document.getElementById("gd-words").textContent), ports = JSON.parse(document.documentElement.dataset.ports);
const read = (key, or, store = "localStorage") => { try { return JSON.parse(window[store].getItem(key)) ?? or; } catch { return or; } };
const write = (key, value, store = "localStorage") => { try { window[store].setItem(key, JSON.stringify(value)); } catch { /* private mode: they last as long as the page */ } };
const $ = (selector, from = document) => from.querySelector(selector), $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
const all = $$("details[id]"), asked = all.filter(({ dataset }) => dataset.ask), said = read(KEY, {});

for (const link of $$("a[data-company]")) {
  const to = new URL(link.href);
  if (ports[link.dataset.company]) to.port = ports[link.dataset.company];
  link.href = to.href;
  link.addEventListener("click", () => {
    // Whoever comes back finds the question where they left it.
    write(AT, scrollY, "sessionStorage");
    // The data start again behind that door, and so does what was half written in the last example; what has been opened stays.
    if (to.origin !== location.origin) return;
    try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFT) && !key.endsWith(":recent")) sessionStorage.removeItem(key); } catch { return; }
    const [key, text] = JSON.parse(link.dataset.draft ?? "[]");
    if (key) sessionStorage.setItem(DRAFT + key, text);
  });
}

// The marks. Of the small ones, which are answered with one, the ones that somebody has left out go apart.
const small = $$("[data-with]"), out = new Set(read(LEFT, [])), nameOf = (id) => $("summary .gd-name", document.getElementById(id)).textContent;
const kept = () => small.filter((box) => !out.has(box.dataset.with)).length;
/** With none of the small ones marked there is nothing left to ask: none of them goes in, whatever was answered before. */
const none = ({ id }) => id === "fixes" && !kept();
const valueOf = (one) => (none(one) ? "out" : Object.hasOwn(words.answers, said[one.id] ?? "") ? said[one.id] : ""), missing = () => asked.filter((one) => !valueOf(one)).length;
/** What the title of a box says, which is what the copied answer will say of it: when the small ones do not go all the same way, how many go each one. */
function titleOf(one) {
  const value = valueOf(one), left = one.id === "fixes" ? small.length - kept() : 0;
  return left && value !== "out" ? [[value, `${words.lines[value]} ${kept()}`], ["out", `${words.lines.out} ${left}`]] : [[value, words.answers[value] ?? ""]];
}
/** What is said of a box, and how much of it: of the small ones, the names that go with that answer. */
function answers() {
  const list = asked.flatMap((one) => {
    if (one.id !== "fixes") return [[valueOf(one), one.dataset.ask]];
    const [kept, left] = [false, true].map((is) => small.map((box) => box.dataset.with).filter((id) => out.has(id) === is).map(nameOf));
    return [...(kept.length ? [[valueOf(one), `${words.fixes[kept.length]}: ${kept.join("; ")}`]] : []), ...left.map((name) => ["out", name])];
  });
  return Object.entries(words.lines).map(([value, line]) => [line, list.filter(([own]) => own === value).map(([, text]) => text)]).filter(([, texts]) => texts.length).map(([line, texts]) => `${line}\n${texts.join("\n")}`).join("\n\n");
}
const copy = $("[data-copy]"), box = $("[data-answer]"), copyName = () => (missing() ? words.some.replace("{n}", missing()) : words.copy);
function draw() {
  for (const one of asked) {
    $("summary [data-said]", one).replaceChildren(...titleOf(one).map(([value, text]) => { const part = document.createElement("span"); part.dataset.said = value; part.textContent = text; return part; }));
    for (const input of document.getElementsByName(one.id)) { input.checked = valueOf(one) === input.value; input.disabled = none(one); }
  }
  for (const box of small) { const left = out.has(box.dataset.with), mark = $("summary [data-said]", document.getElementById(box.dataset.with)); box.checked = !left; mark.textContent = left ? words.answers.out : ""; }
  $("[data-count]").textContent = words.count.replace("{done}", asked.length - missing()).replace("{all}", asked.length);
  copy.textContent = copyName();
}
for (const one of asked) {
  for (const input of document.getElementsByName(one.id)) input.addEventListener("change", () => { said[one.id] = input.value; write(KEY, said); draw(); });
}
for (const box of small) box.addEventListener("change", () => { out[box.checked ? "delete" : "add"](box.dataset.with); write(LEFT, [...out]); draw(); });
draw();
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(answers()); copy.textContent = words.copied; setTimeout(() => { copy.textContent = copyName(); }, 2500); }
  catch { $("textarea", box).value = answers(); box.showModal(); $("textarea", box).select(); }
});
$("[data-close]").addEventListener("click", () => box.close());

// One open at a time, with its name at the top: the page is never longer than the list and one change. The one that was
// open is so again when somebody comes back from touching it, at the same height. The box of the small ones stays open
// around each of them.
history.scrollRestoration = "manual";
let coming = read(AT, null, "sessionStorage");
write(AT, null, "sessionStorage");
for (const one of all) {
  one.addEventListener("toggle", () => {
    if (!one.open) { if (read(OPEN, "", "sessionStorage") === one.id) write(OPEN, "", "sessionStorage"); return; }
    // Of two that open at once, the one inside is the one that was asked for.
    if ($("details[id][open]", one)) return;
    write(OPEN, one.id, "sessionStorage");
    for (const other of all) if (other !== one && !other.contains(one)) other.open = false;
    if (coming === null) one.scrollIntoView({ block: "start" });
  });
}
for (const button of $$("[data-next]")) button.addEventListener("click", () => { const next = document.getElementById(button.dataset.next); next.open = true; $("summary", next).focus({ preventScroll: true }); });
const last = document.getElementById(location.hash.slice(1) || read(OPEN, "", "sessionStorage"));
if (all.includes(last)) for (const around of all) if (around.contains(last)) around.open = true;
if (coming !== null) { scrollTo(0, coming); setTimeout(() => { scrollTo(0, coming); coming = null; }, 60); }

// On a computer, the pictures of the two sizes.
const see = (size) => { document.body.dataset.see = size; for (const button of $$("button[data-see]")) button.setAttribute("aria-pressed", String(button.dataset.see === size)); };
for (const button of $$("button[data-see]")) button.addEventListener("click", () => see(button.dataset.see));

// A picture, as large as the screen, with its name; a touch changes it for the other one in the same place. The way back of
// the phone closes it, and does not leave the guide.
const large = $("[data-large]"), picture = $("img", large);
let pair = null;
const show = (side) => { const own = pair[side]; Object.assign(picture, { src: own.currentSrc || own.src, alt: own.alt, width: own.width, height: own.height }); for (const button of $$("[data-show]", large)) button.setAttribute("aria-pressed", String(button.dataset.show === side)); large.dataset.now = side; };
for (const button of $$("button[data-side]")) button.addEventListener("click", () => {
  pair = Object.fromEntries($$("button[data-side]", button.parentElement).map((one) => [one.dataset.side, $("img", one)]));
  show(button.dataset.side);
  large.showModal();
  history.pushState({ large: true }, "");
});
for (const button of $$("[data-show]", large)) button.addEventListener("click", () => show(button.dataset.show));
$("[data-turn]", large).addEventListener("click", () => show(large.dataset.now === "before" ? "after" : "before"));
$("[data-shut]", large).addEventListener("click", () => large.close());
large.addEventListener("close", () => { if (history.state?.large) history.back(); });
addEventListener("popstate", () => { if (large.open) large.close(); });
