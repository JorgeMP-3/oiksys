// Local hint in the author's tab only. The outer page chooses its own fixed words.
(() => {
  const { origin } = new URL(document.currentScript.src);
  // Both shortcuts use inside.js's copy of the current document, just like its Print button.
  const printSheet = window.print;
  addEventListener("keydown", event => {
    if (!event.isTrusted || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "p") return;
    event.preventDefault();
    if (!event.repeat) printSheet();
  }, true);
  addEventListener("message", event => {
    if (event.source === parent && event.origin === origin && event.data?.tipo === "oiksys.draft-print.v1") printSheet();
  });
  // A busy frame can keep asking until the next four-second check. Prompt
  // that check once, without sending any address, count or page content.
  if (globalThis.PerformanceObserver) {
    const folder = new URL(".", location.href).href, burst = Number(document.currentScript.dataset.files);
    let files = 0;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.name.startsWith(folder) && ++files > burst) {
          observer.disconnect();
          parent.postMessage({ tipo: "oiksys.draft-files.v1" }, origin);
          break;
        }
      }
    });
    observer.observe({ entryTypes: ["resource"] });
  }
  let error = false, sent = false;
  const failed = () => { error = true; };
  addEventListener("error", failed);
  addEventListener("unhandledrejection", failed);

  function luminance(value) {
    // Skip translucent colours and pictures. This check is only for text on solid ground.
    const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
    if (!rgb) return null;
    const [r, g, b] = rgb.slice(1).map(n => n / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function faint(element) {
    const ink = luminance(getComputedStyle(element).color);
    if (ink === null) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return false;
      if (style.backgroundColor === "rgba(0, 0, 0, 0)") continue;
      const paper = luminance(style.backgroundColor);
      return paper !== null && (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05) < 3;
    }
    return false;
  }

  function inspect() {
    if (sent) return;
    sent = true;
    const root = document.querySelector("#root");
    if (root?.querySelector("[data-tool-error]")) error = true;
    const words = document.createTreeWalker(root ?? document.body, NodeFilter.SHOW_TEXT);
    let unreadable = false, visible = false;
    for (let i = 0; i < 2000 && words.nextNode(); i++) {
      const text = words.currentNode, element = text.parentElement;
      if (!element || element.closest("textarea,input,select,script,style,[contenteditable],[hidden]") || !text.data.trim()) continue;
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if (!range.getClientRects().length) continue;
      visible = true;
      if (faint(element)) { unreadable = true; break; }
    }
    // The portal clips overflow on html and body. Look inside that clip as well.
    const viewport = document.documentElement.clientWidth;
    const overflow = [document.documentElement, document.body, root].some(node => node && node.scrollWidth > viewport + 1);
    if (unreadable || overflow || error || !visible)
      parent.postMessage({ tipo: "oiksys.draft-warning.v1", unreadable, overflow, error: error || !visible }, origin);
  }

  // Settle after the invented reads, or stop at the first interaction, before any input.
  addEventListener("load", () => {
    let timer;
    const settle = () => { clearTimeout(timer); timer = setTimeout(inspect, 800); };
    const observer = new MutationObserver(settle);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    settle();
    setTimeout(() => { observer.disconnect(); inspect(); }, 4000);
  }, { once: true });
  for (const event of ["keydown", "beforeinput", "pointerdown"]) addEventListener(event, inspect, { capture: true, once: true });
})();
