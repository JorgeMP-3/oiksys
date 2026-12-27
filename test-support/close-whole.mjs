/** An answer that a test was still changing goes with its page: its error would come out of any test and bring the whole file down. */
export async function closeWhole(context) {
  await Promise.all([context, ...context.pages()].map((one) => one.unrouteAll({ behavior: "ignoreErrors" })));
  await context.close();
}
