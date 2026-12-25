// The tool chooses when this dialog opens, so it can open it under a click that is already on its way. «Confirmar» does
// nothing during the first second, nor with a press that began in it.
export const WAIT_MS = 1000;
export function crearConfirmador(documento, marco, tituloHerramienta) {
  let abierto = false;
  return (vista, signal) => new Promise(resolve => {
    if (abierto || signal.aborted) return resolve(false);
    abierto = true;
    const dialogo = documento.createElement('dialog');
    const title = documento.createElement('h2'); title.id = 'caja-accion-titulo'; title.textContent = `${tituloHerramienta}: ${vista.titulo}`;
    dialogo.setAttribute('aria-labelledby', title.id);
    const resumen = documento.createElement('p'); resumen.textContent = vista.resumen;
    const detalles = documento.createElement('dl');
    for (const par of vista.detalles) {
      if (typeof par?.etiqueta !== 'string' || typeof par?.valor !== 'string') continue;
      const etiqueta = documento.createElement('dt'), valor = documento.createElement('dd');
      etiqueta.textContent = par.etiqueta; valor.textContent = par.valor; detalles.append(etiqueta, valor);
    }
    const aceptar = documento.createElement('button'), cancelar = documento.createElement('button');
    aceptar.textContent = 'Confirmar'; cancelar.textContent = 'Cancelar';
    aceptar.disabled = true;
    dialogo.append(title, resumen, detalles, aceptar, cancelar); documento.body.append(dialogo);
    marco.inert = true;
    let early = false, timer;
    for (const press of ['pointerdown', 'keydown']) dialogo.addEventListener(press, () => { early = aceptar.disabled; }, true);
    const terminar = resultado => {
      if (!abierto) return;
      abierto = false; clearTimeout(timer); signal.removeEventListener('abort', abortar);
      marco.inert = false; dialogo.remove(); resolve(resultado);
    };
    const abortar = () => terminar(false);
    aceptar.addEventListener('click', event => { if (event.isTrusted && !aceptar.disabled && !early) terminar(true); });
    cancelar.addEventListener('click', () => terminar(false));
    dialogo.addEventListener('cancel', event => { event.preventDefault(); terminar(false); });
    signal.addEventListener('abort', abortar, { once: true });
    dialogo.showModal(); cancelar.focus();
    timer = setTimeout(() => { aceptar.disabled = false; }, WAIT_MS);
  });
}
