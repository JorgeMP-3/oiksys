// The record of Administración: each change in a sentence, with who made it. Texts only, without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sentenceOf } from "../public/_frame/v1/admin-record.js";

const tell = (entry) => sentenceOf(entry, { config: null, access: null, permits: { apps: [], tools: [], agentList: [] }, who: (one, nobody = "Alguien") => one?.name ?? nobody,
  roleName: (id) => ({ studio: "Estudio" })[id] ?? "sin puesto", scope: () => "", verb: (_, action) => action });
const bea = { name: "Bea" }, ana = { name: "Ana" };

test("what is done on the server has nobody's name, and is not told as if somebody of the team had done it", () => {
  assert.equal(tell({ kind: "identidad", action: "user_created", target: bea }), "Quien administra el servidor creó la cuenta de Bea");
  assert.equal(tell({ kind: "identidad", action: "recovery_requested", actor: ana, target: bea }), "Ana pidió recuperar la cuenta de Bea");
  assert.equal(tell({ kind: "identidad", action: "recovery_sent", target: bea }), "Quien administra el servidor envió un enlace de recuperación a Bea");
  assert.equal(tell({ kind: "invitacion", action: "retry_scheduled", target: bea }), "El servidor dejó para luego la invitación de Bea");
});

test("what happens by itself when somebody comes in is not the act of anybody", () => {
  assert.equal(tell({ kind: "identidad", action: "email_set", actor: bea, target: bea }), "Se actualizó el correo de Bea al entrar");
  assert.equal(tell({ kind: "identidad", action: "email_cleared_unverified", target: bea }), "Se quitó el correo de Bea al entrar");
  assert.equal(tell({ kind: "identidad", action: "probe_expired" }), "Caducó una sesión de prueba de un módulo");
});

test("a role says what it was, and an act nobody has named keeps its own name", () => {
  assert.equal(tell({ kind: "rol", actor: ana, target: bea, before: null, after: "studio" }), "Ana dio a Bea el puesto Estudio");
  assert.equal(tell({ kind: "mfa", action: "something_new", actor: ana, target: bea }), "Ana: something_new (Bea)");
});
