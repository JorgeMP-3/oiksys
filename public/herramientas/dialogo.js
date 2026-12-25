export function crearConfirmador(documento, marco, tituloHerramienta) {
  let abierto = false;
  return (vista, signal) => new Promise(resolve => {
    if (abierto || signal.aborted) return resolve(false);
    abierto = true;
    const dialogo = documento.createElement('dialog'); dialogo.className = 'ok-ask';
    const title = documento.createElement('h2'); title.id = 'caja-accion-titulo'; title.className = 'ok-ask-title'; title.textContent = `${tituloHerramienta}: ${vista.titulo}`;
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
    aceptar.className = 'ok-btn is-primary'; cancelar.className = 'ok-btn'; resumen.className = 'ok-ask-text';
    const final = documento.createElement('div'); final.className = 'ok-ask-end'; final.append(cancelar, aceptar);
    dialogo.append(title, resumen, detalles, final); documento.body.append(dialogo);
    marco.inert = true;
    const terminar = resultado => {
      if (!abierto) return;
      abierto = false; signal.removeEventListener('abort', abortar);
      marco.inert = false; dialogo.remove(); resolve(resultado);
    };
    const abortar = () => terminar(false);
    aceptar.addEventListener('click', event => { if (event.isTrusted) terminar(true); });
    cancelar.addEventListener('click', () => terminar(false));
    dialogo.addEventListener('cancel', event => { event.preventDefault(); terminar(false); });
    signal.addEventListener('abort', abortar, { once: true });
    dialogo.showModal(); cancelar.focus();
  });
}
