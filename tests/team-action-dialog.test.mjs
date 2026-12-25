import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearConfirmador } from '../public/herramientas/dialogo.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, handler) { this.events[name] = handler; }
  emit(name, event = {}) { this.events[name]?.(event); }
  showModal() { this.open = true; }
  focus() { this.focused = true; }
  remove() { this.removed = true; }
}

test('shell dialog treats content as text, ignores synthetic confirmation and cancels on closure', async () => {
  const document = { body: new Element('body'), createElement: tag => new Element(tag) }, frame = { inert: false };
  const confirm = crearConfirmador(document, frame, 'Herramienta');
  const controller = new AbortController(), pending = confirm({ titulo: 'Acción', resumen: '<b>texto</b>', detalles: [{ etiqueta: 'Dato', valor: '<script>' }] }, controller.signal);
  const dialog = document.body.children[0], [title, summary, details, end] = dialog.children, [no, yes] = end.children;
  assert.equal(frame.inert, true); assert.equal(title.textContent, 'Herramienta: Acción');
  assert.equal(summary.textContent, '<b>texto</b>'); assert.equal(details.children[1].textContent, '<script>');
  yes.emit('click', { isTrusted: false }); assert.equal(dialog.removed, undefined);
  assert.equal(await confirm({ titulo: '', resumen: '', detalles: [] }, controller.signal), false);
  no.emit('click'); assert.equal(await pending, false); assert.equal(frame.inert, false);
  const secondController = new AbortController(), second = confirm({ titulo: 'A', resumen: 'B', detalles: [] }, secondController.signal);
  secondController.abort(); assert.equal(await second, false); assert.equal(frame.inert, false);
  const third = confirm({ titulo: 'A', resumen: 'B', detalles: [] }, new AbortController().signal);
  document.body.children.at(-1).children[3].children[1].emit('click', { isTrusted: true }); assert.equal(await third, true);
});
