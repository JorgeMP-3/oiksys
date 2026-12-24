// The browser may paint a page while it is still arriving, or before its fonts, and on a busy machine it does. A test
// that measures what the answers move does not want that paint. The pages of this context are painted for the first time
// once their document and their fonts are there: wholePage() adds a script the browser waits for before painting, and
// it is answered then. One page for each context.
export async function holdFirstPaint(context) {
  let arrived;
  const whole = new Promise(resolve => { arrived = resolve; });
  await context.exposeFunction("pageHasArrived", () => arrived());
  await context.addInitScript(() => addEventListener("DOMContentLoaded", async () => {
    await Promise.allSettled([...document.fonts].map(font => font.load()));
    window.pageHasArrived();
  }));
  await context.route("**/whole-page.js", async route => { await whole; await route.fulfill({ contentType: "text/javascript", body: "" }); });
}
export const wholePage = html => html.replace("<head>", '$&<script async blocking="render" src="/whole-page.js"></script>');
