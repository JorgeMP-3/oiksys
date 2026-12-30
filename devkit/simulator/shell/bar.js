// The script of the bar over a page that is being tried (bar.mjs). A classic script at the top of the page, so that it is
// ready before the page asks for anything.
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

  // A new version shows itself. Not over something half written: then the bar offers it.
  let written = false, fresh = false;
  addEventListener("input", (e) => { if (e.isTrusted) written = Boolean(e.target?.value); }, true);
  addEventListener("submit", () => { written = false; }, true);
  const busy = () => {
    const field = document.activeElement;
    return Boolean(document.querySelector("dialog[open], [role=dialog]")) || (written && field?.matches("input, textarea, select, [contenteditable]") === true);
  };
  async function look() {
    try {
      const answer = await ask(`/_sim/version/${tool}`, { cache: "no-store" });
      if (answer.ok && String((await answer.json()).version) !== version) fresh = true;
    } catch { /* it does not answer now: the page stays, and it asks again */ }
    if (!fresh || document.hidden) return;
    if (!busy()) return location.reload();
    const button = document.querySelector(".sim-bar-fresh");
    if (button) { button.hidden = false; button.onclick = () => location.reload(); }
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
