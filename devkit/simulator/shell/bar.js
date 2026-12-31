// The script of the bar over a page that is being tried (bar.mjs), in the page around the frame. A classic script before the
// frame, so that it is ready before anything is asked for.
(() => {
  const { persona, tool, version } = document.currentScript.dataset;

  // Each tab keeps its own person, also with two open at once: whoever asks goes with each request, not in a cookie.
  const ask = window.fetch.bind(window);
  window.fetch = (input, options = {}) => {
    const request = new Request(input, options);
    if (new URL(request.url).origin !== location.origin) return ask(input, options);
    request.headers.set("x-oiksys-sim-persona", persona);
    return ask(request);
  };

  // A new version shows itself. Not over something half written, which only the frame knows (writing.js): then the bar offers it.
  let fresh = false;
  async function look() {
    try {
      const answer = await ask(`/_sim/version/${tool}`, { cache: "no-store" });
      if (answer.ok && String((await answer.json()).version) !== version) fresh = true;
    } catch { /* it does not answer now: the page stays, and it asks again */ }
    if (!fresh || document.hidden) return;
    if (!(await busy())) return location.reload();
    const button = document.querySelector(".sim-bar-fresh");
    if (button) { button.hidden = false; button.onclick = () => location.reload(); }
  }
  /** Without an answer there is no page in the frame, and so nothing to lose. */
  function busy() {
    const frame = document.querySelector("iframe[data-caja]")?.contentWindow;
    if (!frame) return false;
    return new Promise((resolve) => {
      const answer = (value) => { removeEventListener("message", hear); clearTimeout(late); resolve(value); };
      const hear = ({ source, data }) => { if (source === frame && typeof data?.oiksysSimWriting === "boolean") answer(data.oiksysSimWriting); };
      const late = setTimeout(answer, 1000, false);
      addEventListener("message", hear);
      frame.postMessage("oiksys-sim:writing", "*");
    });
  }
  setInterval(look, 1500);
  document.addEventListener("visibilitychange", look);

  // The people of the bar open this same place of the page.
  document.addEventListener("click", (e) => {
    const link = e.target.closest?.(".sim-bar a[data-alias]");
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const to = new URL(location.href);
    to.searchParams.set("persona", link.dataset.alias);
    e.preventDefault();
    location.assign(to);
  });
})();
