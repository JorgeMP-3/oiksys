// Mi perfil → «Tu puesto» (oiksys-frame.v1): the role and department a person proposes, written to their
// profile without losing the rest of it, and the notice of Inicio for who has no confirmed role.
import assert from "node:assert/strict";
import test from "node:test";
import { emptyProfile, validateProfile } from "../public/profile-model.js";
import { ROLE_OPTIONS, patchMissing, proposalPatch, roleNotice, roleState, withProposal } from "../public/_frame/v1/profile-model.js";

// A profile as the previous interface leaves it: everything but the proposal must survive a save.
const KEPT = { version: 1, status: "skipped", proposed_role: null, proposed_department: null, theme: "dark", background: "warm", apps: ["plane", "crm"], interests: ["resultados"], block_order: ["today", "alerts"], dismissed: ["app:plane"] };

test("the state of the role: what is confirmed is of the session, what is proposed is of the profile", () => {
  assert.deepEqual(roleState({ role: null }, null), { confirmed: null, role: null, department: null, pending: false });
  assert.deepEqual(roleState({ role: null }, { proposed_role: "studio", proposed_department: "paid" }), { confirmed: null, role: "studio", department: "paid", pending: true });
  assert.deepEqual(roleState({ role: "paid" }, { proposed_role: "paid", proposed_department: null }), { confirmed: "paid", role: "paid", department: null, pending: false });
  assert.deepEqual(roleState({ role: "paid" }, { proposed_role: "studio" }), { confirmed: "paid", role: "studio", department: null, pending: true });
  // What is not one of the options is no proposal.
  assert.deepEqual(roleState({ role: "" }, { proposed_role: "toString", proposed_department: 7 }), { confirmed: null, role: null, department: null, pending: false });
  assert.deepEqual(ROLE_OPTIONS.map(([id]) => id), ["admin", "management", "studio", "paid", "accounts", "agile", "administration"]);
});

test("what is saved: only the proposal changes; the rest of the profile comes back as it was, and «new» becomes «complete»", () => {
  assert.deepEqual(withProposal(KEPT, { role: "studio", department: "paid" }), { ...KEPT, proposed_role: "studio", proposed_department: "paid" });
  assert.deepEqual(withProposal(null, { role: "paid", department: "" }), { ...emptyProfile(), status: "complete", proposed_role: "paid", proposed_department: null });
  assert.deepEqual(["new", "skipped", "complete"].map((status) => withProposal({ ...KEPT, status }, { role: "paid", department: "paid" }).status), ["complete", "skipped", "complete"]);
  // Taking the proposal back is a proposal too; an unknown option is none. What comes out is a valid document.
  assert.deepEqual([withProposal(KEPT, { role: "", department: "" }).proposed_role, withProposal(KEPT, { role: "jefe", department: "constructor" }).proposed_department], [null, null]);
  for (const doc of [withProposal(KEPT, { role: "studio", department: "paid" }), withProposal(null, { role: "", department: "" })]) assert.deepEqual(validateProfile(doc), doc);
});

test("what the PATCH carries: the two keys of the proposal and nothing more; only a 405 is «there is no PATCH»", () => {
  assert.deepEqual(proposalPatch({ role: "studio", department: "paid" }), { proposed_role: "studio", proposed_department: "paid" });
  assert.deepEqual(proposalPatch({ role: "", department: "" }), { proposed_role: null, proposed_department: null });
  assert.deepEqual(proposalPatch({ role: "jefe", department: "constructor", theme: "dark", status: "complete" }), { proposed_role: null, proposed_department: null });
  assert.deepEqual([405, 400, 401, 403, 404, 500, 503, 0, undefined].map(patchMissing), [true, false, false, false, false, false, false, false, false]);
});

test("the notice of Inicio: only without a confirmed role, with two texts; neither the owner nor a guest", () => {
  assert.deepEqual([roleNotice({ role: null }, null), roleNotice({ role: null }, emptyProfile()), roleNotice({ role: null }, { proposed_role: "studio" })], ["propose", "propose", "pending"]);
  assert.deepEqual([roleNotice({ role: "paid" }, null), roleNotice({ role: "paid" }, { proposed_role: "studio" }), roleNotice({ role: null, is_owner: true }, null), roleNotice({ role: null, is_guest: true }, null), roleNotice(null, null)], [null, null, null, null, null]);
});
