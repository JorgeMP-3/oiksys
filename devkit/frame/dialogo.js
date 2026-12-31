// The tool chooses when this dialog opens, so it can open it under a click that is already on its way. «Confirmar» does
// nothing during the first second, nor with a press that began in it.
export const WAIT_MS = 1000;
export function createConfirmer(page, frame, toolTitle) {
  let open = false;
  return (preview, signal) => new Promise(resolve => {
    if (open || signal.aborted) return resolve(false);
    open = true;
    const dialog = page.createElement('dialog'); dialog.className = 'ok-ask';
    const title = page.createElement('h2'); title.id = 'caja-accion-titulo'; title.className = 'ok-ask-title'; title.textContent = `${toolTitle}: ${preview.titulo}`;
    dialog.setAttribute('aria-labelledby', title.id);
    const summary = page.createElement('p'); summary.textContent = preview.resumen;
    const details = page.createElement('dl');
    for (const pair of preview.detalles) {
      if (typeof pair?.etiqueta !== 'string' || typeof pair?.valor !== 'string') continue;
      const label = page.createElement('dt'), value = page.createElement('dd');
      label.textContent = pair.etiqueta; value.textContent = pair.valor; details.append(label, value);
    }
    const accept = page.createElement('button'), cancel = page.createElement('button');
    accept.textContent = 'Confirmar'; cancel.textContent = 'Cancelar';
    accept.disabled = true;
    accept.className = 'ok-btn is-primary'; cancel.className = 'ok-btn'; summary.className = 'ok-ask-text';
    const end = page.createElement('div'); end.className = 'ok-ask-end'; end.append(cancel, accept);
    dialog.append(title, summary, details, end); page.body.append(dialog);
    frame.inert = true;
    let early = false, timer;
    for (const press of ['pointerdown', 'keydown']) dialog.addEventListener(press, () => { early = accept.disabled; }, true);
    const finish = result => {
      if (!open) return;
      open = false; clearTimeout(timer); signal.removeEventListener('abort', abort);
      frame.inert = false; dialog.remove(); resolve(result);
    };
    const abort = () => finish(false);
    accept.addEventListener('click', event => { if (event.isTrusted && !accept.disabled && !early) finish(true); });
    cancel.addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
    signal.addEventListener('abort', abort, { once: true });
    dialog.showModal(); cancel.focus();
    timer = setTimeout(() => { accept.disabled = false; }, WAIT_MS);
  });
}
