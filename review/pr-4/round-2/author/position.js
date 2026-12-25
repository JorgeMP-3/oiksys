function align(event) {
  const button = event.target.closest('.tray-menu > button[aria-expanded="true"]');
  if (!button) return;
  const panel = button.nextElementSibling;
  const from = button.getBoundingClientRect();
  panel.dataset.align = from.right - panel.offsetWidth < 8 ? "start" : "end";
  panel.dataset.side = from.bottom + panel.offsetHeight + 8 > innerHeight ? "top" : "bottom";
}
document.addEventListener("click", align);
document.addEventListener("keydown", align);
