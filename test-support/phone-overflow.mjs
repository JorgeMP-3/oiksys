// The shell on the phone: what goes out on the right and which tabs wrap. It is passed to page.evaluate().
// `outside`: elements that end beyond the width of the window with no container of their own that scrolls or cuts them.
// html and body do not count: the overflow-x: clip of styles.css would hide the overflow instead of avoiding it.
// `wrapped`: tabs (.ox-tabs or role=tablist) whose elements take more than one line.
export function measureOverflow() {
  const W = innerWidth;
  const contained = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const label = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].slice(0, 3).map((c) => `.${c}`).join("");
  const outside = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || r.right <= W + 1 || cs.position === "fixed" || cs.visibility === "hidden" || contained(el)) continue;
    if (outside.some((f) => f.el.contains(el))) continue;
    outside.push({ el, txt: `${label(el)} ${Math.round(r.right)}` });
  }
  const inFlow = (c) => c.offsetParent && !/absolute|fixed/.test(getComputedStyle(c).position);
  const tabs = [...document.querySelectorAll(".ox-tabs, [role=tablist]")].filter((t) => t.offsetParent)
    .map((t) => ({ t: label(t), lines: new Set([...t.children].filter(inFlow).map((c) => c.offsetTop)).size }));
  return {
    pageWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight, pageTitle: document.title,
    outside: outside.slice(0, 6).map((f) => f.txt), wrapped: tabs.filter((p) => p.lines > 1).map((p) => `${p.t}×${p.lines}`),
  };
}
