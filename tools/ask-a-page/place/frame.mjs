// The page of a tool runs in a frame, as in OikSys, with the bar in the page around it. Whoever tries a page (steps.mjs, the
// pictures, try*.mjs) speaks to what is in the frame as if it were the page.
const IN_PLACE = /^(getBy[A-Z]\w*|locator|frameLocator)$/;
const OF_FRAME = new Set(["evaluate", "evaluateHandle", "waitForFunction", "waitForSelector", "$", "$$", "$eval", "$$eval", "content", "title", "click", "dblclick", "fill", "press", "type", "check", "uncheck", "setChecked",
  "selectOption", "hover", "focus", "tap", "textContent", "innerText", "innerHTML", "inputValue", "getAttribute", "isVisible", "isHidden", "isChecked", "isEnabled", "isDisabled", "isEditable", "dispatchEvent"]);

/** The frame of the tool, once its document has loaded. The frame of the markup gives its place to another one (caja.js). */
export async function frameOf(page) {
  const frame = await (await page.waitForSelector("iframe[data-caja][src]")).contentFrame();
  await frame.waitForLoadState("load");
  return frame;
}

/** The page, seen from inside its frame. It is looked for each time, because a new version brings another one. `around` is the page with the bar. */
export const inside = (page) => new Proxy(page, {
  get(_, key) {
    if (key === "around") return page;
    if (IN_PLACE.test(String(key))) { const frame = page.frameLocator("iframe[data-caja]"); return frame[key].bind(frame); }
    if (OF_FRAME.has(key)) return async (...args) => (await frameOf(page))[key](...args);
    const value = page[key];
    return typeof value === "function" ? value.bind(page) : value;
  },
});
