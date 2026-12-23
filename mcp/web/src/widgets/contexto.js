// What the widgets share: the visible name and the host's theme and font. The server sets the visible name when it
// serves the resource; it is never written by hand here.
export const marca = document.querySelector('meta[name="oiksys-marca"]')?.content || '';
const FUENTE = /^[\w\s"',.-]{1,200}$/;

export function aplicarContexto(contexto) {
  if (contexto.theme === 'light' || contexto.theme === 'dark') document.documentElement.dataset.theme = contexto.theme;
  const fuente = contexto.styles?.variables?.['--font-sans'];
  if (typeof fuente === 'string' && FUENTE.test(fuente)) document.body.style.setProperty('--ox-font', fuente);
}
