// What the widgets share: the visible name and the host's theme and font. The server sets the visible name when it
// serves the resource; it is never written by hand here.
export const brand = document.querySelector('meta[name="oiksys-marca"]')?.content || '';
const FONT = /^[\w\s"',.-]{1,200}$/;

export function applyContext(context) {
  if (context.theme === 'light' || context.theme === 'dark') document.documentElement.dataset.theme = context.theme;
  const font = context.styles?.variables?.['--font-sans'];
  if (typeof font === 'string' && FONT.test(font)) document.body.style.setProperty('--ox-font', font);
}
