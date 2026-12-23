// En el móvil, los enlaces de la cabecera están tras «Menú»: se abre antes de usarlos.
export async function openMenu(page) {
  const toggle = page.locator("[data-menu-toggle]");
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
}
export async function go(page, selector) {
  await openMenu(page);
  await page.locator(selector).click();
}
// «Mi perfil» es un diálogo (#421): «Tu vista» (Ver como, Tema, Fondo) vive dentro.
export async function openProfile(page) {
  if (await page.locator("[data-profile-dialog]").isVisible()) return;
  await go(page, "[data-profile-open]");
  await page.locator("[data-profile-dialog]").waitFor({ state: "visible" });
}
export async function closeProfile(page) {
  await page.keyboard.press("Escape");
  await page.locator("[data-profile-dialog]").waitFor({ state: "hidden" });
}
// En el primer uso «Mi perfil» se abre solo y tapa la página: los tests de otras vistas lo cierran antes.
export async function closeFirstProfile(page) {
  await page.locator("[data-profile-dialog]").waitFor({ state: "visible" });
  await closeProfile(page);
}
