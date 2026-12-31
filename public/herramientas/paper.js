// The sheet that a page of a tool is printed on (oiksys-caja.v1, «Printing»). It is the only script, besides the guard, that
// runs in that frame, which may open the browser's print dialog. What comes in was written by code that nobody has read: it
// is put here as text and pictures, without scripts (the policy of this document would not run them either), addresses or
// anything that loads from another place.
(() => {
  if (globalThis.parent === globalThis) return;
  const home = parent, { origin } = new URL(document.currentScript.src), WAIT_MS = 8000;
  const loaded = (node) => new Promise((ok) => { node.addEventListener("load", ok, { once: true }); node.addEventListener("error", ok, { once: true }); });
  // What needs an address to be seen: it can only be of the page itself, by the policy. Any other one is a link.
  const SEEN = /^(link|image|feimage|use)$/i, XLINK = "http://www.w3.org/1999/xlink";
  const attributes = (from, to) => { for (const { name, value } of [...from.attributes]) if (!/^on/i.test(name)) to.setAttribute(name, value); };

  async function lay({ title, html }) {
    const page = new DOMParser().parseFromString(html, "text/html");
    for (const node of page.querySelectorAll("script, noscript, template, meta, base, title, iframe, frame, object, embed, audio, video, link:not([rel='stylesheet'])")) node.remove();
    // An animation of SVG can write an address again on a link, and it stays in the PDF. On paper nothing moves.
    for (const node of page.querySelectorAll("svg *")) if (node instanceof SVGAnimationElement) node.remove();
    for (const node of page.querySelectorAll("*")) {
      for (const { name } of [...node.attributes]) if (/^on/i.test(name)) node.removeAttribute(name);
      if (!SEEN.test(node.localName)) for (const space of [null, XLINK]) if (!(node.getAttributeNS(space, "href") ?? "").startsWith("#")) node.removeAttributeNS(space, "href");
    }
    document.title = title;
    attributes(page.documentElement, document.documentElement); attributes(page.body, document.body);
    // Paper is white, whatever the screen was.
    const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); if (root.dataset.okMode) root.dataset.okMode = "light";
    const sheets = [...page.head.querySelectorAll("link, style")], waits = [...sheets, ...page.body.querySelectorAll("link")].filter((node) => node.localName === "link").map(loaded);
    const fit = document.createElement("style"); fit.textContent = "@media print { img, svg { max-width: 100% } }";
    document.head.append(...sheets, fit);
    document.body.replaceChildren(...page.body.childNodes);
    await Promise.all(waits);
    await Promise.all([document.fonts?.ready, ...[...document.images].map((image) => image.decode().catch(() => {}))]);
  }

  addEventListener("message", async (event) => {
    if (event.source !== home || event.origin !== origin || event.data?.tipo !== "oiksys-caja.v1/paper") return;
    const say = (kind) => home.postMessage({ v: 1, tipo: `oiksys-caja.v1/${kind}` }, origin);
    say("laying");
    try {
      await Promise.race([lay(event.data), new Promise((ok) => setTimeout(ok, WAIT_MS))]);
      print();
      say("printed");
    } catch { say("not-printed"); }
  }, { once: true });
})();
