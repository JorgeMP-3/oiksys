// What somebody does with this page, step by step. ./show does it on a copy of the data before anybody sees a new version.
export default async function (page) {
  await page.getByLabel("Qué", { exact: true }).fill("Altavoz");
  await page.getByRole("button", { name: "Bea", exact: true }).click();
  await page.getByRole("button", { name: "Apuntarlo" }).click();
  await page.getByRole("heading", { name: "Altavoz" }).waitFor();
  await page.getByRole("button", { name: "Altavoz: ya está de vuelta" }).click();
  await page.getByRole("button", { name: "Me llevo: Altavoz" }).waitFor();
}
