// One hint from the initial paint of a private draft. This runs inside the opaque frame,
// so the parent and the portal treat every field as untrusted. Never send text or errors.
(() => {
  const script = document.currentScript;
  const { origin } = new URL(script.src);
  const labels = JSON.parse(script.dataset.labels);
  let errors = 0, sent = false;
  const count = () => { errors++; };
  addEventListener("error", count);
  addEventListener("unhandledrejection", count);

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
    const root = document.querySelector("#root"), examples = new Set();
    if (root?.querySelector("[data-tool-error]")) errors++;
    const words = document.createTreeWalker(root ?? document.body, NodeFilter.SHOW_TEXT);
    let low = 0, visible = 0;
    for (let i = 0; i < 2000 && words.nextNode(); i++) {
      const text = words.currentNode, element = text.parentElement;
      if (!element || element.closest("textarea,input,select,script,style,[contenteditable],[hidden]") || !text.data.trim()) continue;
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if (!range.getClientRects().length) continue;
      visible++;
      if (!faint(element)) continue;
      low++;
      const index = labels.indexOf(text.data.trim());
      if (index >= 0 && examples.size < 5) examples.add(index);
    }
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    parent.postMessage({ tipo: "oiksys.draft-check.v1", low, examples: [...examples], overflow, errors: Math.min(errors, 99), empty: !visible }, origin);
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
