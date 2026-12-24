// The browser may paint a page while it is still arriving, or before its fonts, and on a busy machine it does. A test
// that measures what the answers move does not want that paint, and does want one before the first answer: what moves
// between the two is what it measures.
//
// The pages of this context are painted for the first time once their document and their fonts are there: wholePage()
// adds a script the browser waits for before painting, and it is answered then. The `painted` it returns resolves when
// the browser says it has painted; the double answers after it. It goes inside an object because the page is opened
// after this function ends: returned alone, `await holdFirstPaint()` would wait for that paint. One page per context.
export async function holdFirstPaint(context) {
  const arrived = Promise.withResolvers(), painted = Promise.withResolvers();
  await context.exposeFunction("pageHasArrived", () => arrived.resolve());
  await context.exposeFunction("pageWasPainted", () => painted.resolve());
  await context.addInitScript(() => {
    addEventListener("DOMContentLoaded", async () => {
      await Promise.allSettled([...document.fonts].map(font => font.load()));
      window.pageHasArrived();
    });
    new PerformanceObserver((list, observer) => {
      if (!list.getEntriesByName("first-contentful-paint").length) return;
      observer.disconnect();
      window.pageWasPainted();
    }).observe({ type: "paint", buffered: true });
  });
  await context.route("**/whole-page.js", async route => { await arrived.promise; await route.fulfill({ contentType: "text/javascript", body: "" }); });
  return { painted: painted.promise };
}
export const wholePage = html => html.replace("<head>", '$&<script async blocking="render" src="/whole-page.js"></script>');
