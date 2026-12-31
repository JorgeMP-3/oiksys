// What somebody does with this page, step by step. ./show does it before anybody sees a new version.
export default async function (page) {
  await page.getByText("Obrador Lumbre").first().waitFor();
  await page.getByRole("checkbox", { name: "Obrador Lumbre" }).click();
  await page.getByText("3 etiquetas").waitFor();
  await page.getByText("En el lomo").click();
  await page.getByRole("button", { name: "Imprimir" }).waitFor();
}
