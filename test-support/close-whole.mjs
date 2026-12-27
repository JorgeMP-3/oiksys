/** An answer that a test was still changing goes with its page: its error would come out of any test and bring the whole file down. */
export async function closeWhole(context) {
  // The browser may have gone first, with everything it had open.
  if (context.browser()?.isConnected() === false) return;
  await Promise.all([context, ...context.pages()].map((one) => one.unrouteAll({ behavior: "ignoreErrors" })));
  await context.close();
}
