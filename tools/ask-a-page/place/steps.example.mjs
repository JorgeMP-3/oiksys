// What somebody does with this page, step by step. ./show does it on a copy of the data before anybody sees the new
// version, and takes the pictures afterwards. If a step does not work, the version before stays. Change it with the page.
// `page` is of Playwright. `as("luis")` opens the page as another person.
export default async function (page, as) {
  await page.getByLabel("Nueva nota").fill("Llamar a la imprenta");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("Llamar a la imprenta").waitFor();
}
