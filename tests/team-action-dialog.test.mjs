import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAIT_MS, createConfirmer } from '../public/herramientas/dialogo.js';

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
  const confirm = createConfirmer(document, frame, 'Herramienta');
  const controller = new AbortController(), pending = confirm({ titulo: 'Acción', resumen: '<b>texto</b>', detalles: [{ etiqueta: 'Dato', valor: '<script>' }] }, controller.signal);
  const dialog = document.body.children[0], [title, summary, details, end] = dialog.children, [no, yes] = end.children;
  assert.equal(frame.inert, true); assert.equal(title.textContent, 'Herramienta: Acción');
  assert.equal(summary.textContent, '<b>texto</b>'); assert.equal(details.children[1].textContent, '<script>');
  yes.emit('click', { isTrusted: false }); assert.equal(dialog.removed, undefined);
  assert.equal(await confirm({ titulo: '', resumen: '', detalles: [] }, controller.signal), false);
  no.emit('click'); assert.equal(await pending, false); assert.equal(frame.inert, false);
  const secondController = new AbortController(), second = confirm({ titulo: 'A', resumen: 'B', detalles: [] }, secondController.signal);
  secondController.abort(); assert.equal(await second, false); assert.equal(frame.inert, false);
});

test('a click that was already on its way does not confirm, and one made on purpose does', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const document = { body: new Element('body'), createElement: tag => new Element(tag) };
  const confirm = createConfirmer(document, { inert: false }, 'Herramienta');
  const open = () => { const answer = confirm({ titulo: 'A', resumen: 'B', detalles: [] }, new AbortController().signal), dialog = document.body.children.at(-1);
    return { answer, dialog, no: dialog.children[3].children[0], yes: dialog.children[3].children[1] }; };
  const click = { isTrusted: true }, first = open();
  assert.equal(first.yes.disabled, true); assert.ok(first.no.focused, 'the focus is on «Cancelar»');
  first.yes.emit('click', click); assert.equal(first.dialog.removed, undefined, 'the click that was coming');
  t.mock.timers.tick(WAIT_MS - 1); first.dialog.emit('pointerdown');
  t.mock.timers.tick(1); assert.equal(first.yes.disabled, false);
  first.yes.emit('click', click); assert.equal(first.dialog.removed, undefined, 'a press that began too early');
  first.dialog.emit('pointerdown'); first.yes.emit('click', click); assert.equal(await first.answer, true);
  // With the keyboard there is no pointer: it works after the wait. And each dialog has a wait of its own.
  const second = open(); second.dialog.emit('pointerdown'); second.yes.emit('click', click); assert.equal(second.dialog.removed, undefined);
  t.mock.timers.tick(WAIT_MS); second.dialog.emit('keydown'); second.yes.emit('click', click); assert.equal(await second.answer, true);
  const third = open(); third.no.emit('click', click); assert.equal(await third.answer, false, '«Cancelar» never waits');
  const fourth = open(); t.mock.timers.tick(WAIT_MS - 1); assert.equal(fourth.yes.disabled, true, 'the wait of the one before is not its own');
  fourth.no.emit('click', click); await fourth.answer;
});
