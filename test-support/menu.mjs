// On the phone, the links of the header are behind «Menú»: it is opened before using them.
export async function openMenu(page) {
  const toggle = page.locator("[data-menu-toggle]");
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
}
export async function go(page, selector) {
  await openMenu(page);
  await page.locator(selector).click();
}
// «Mi perfil» is a dialog (#421): «Tu vista» (Ver como, Tema, Fondo) lives inside.
export async function openProfile(page) {
  if (await page.locator("[data-profile-dialog]").isVisible()) return;
  await go(page, "[data-profile-open]");
  await page.locator("[data-profile-dialog]").waitFor({ state: "visible" });
}
export async function closeProfile(page) {
  await page.keyboard.press("Escape");
  await page.locator("[data-profile-dialog]").waitFor({ state: "hidden" });
}
// On first use «Mi perfil» opens by itself and covers the page: the tests of other views close it first.
export async function closeFirstProfile(page) {
  await page.locator("[data-profile-dialog]").waitFor({ state: "visible" });
  await closeProfile(page);
}
