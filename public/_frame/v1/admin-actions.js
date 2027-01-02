// OikSys frame v1 · everything Administración can change: where each thing is asked for, what is sent, how it is taken
// back and why it was not done. One list for the panel, the menus and the questions. No DOM and no text
// (tests/admin-state.test.mjs). A request is sent once: when nobody knows whether it was saved, the person checks.
import { changed, invitationAgent, invitationOffice, isUuid, levelOf, permitBack, permitChange, same, settingOf, thingOf, union, valueOf } from "./admin-model.js";
import { changeProblem } from "./work-actions.js";
import { URL_GITHUB } from "./admin-github.js";

export const URLS = { roles: "/api/admin/roles", permits: "/api/admin/permisos", access: "/api/admin/access", config: "/api/admin/config", clients: "/api/admin/client-registry", matrix: "/roles.json", accounts: "/api/admin/identities",
  factor: "/api/admin/mfa", invites: "/api/admin/invitations", membership: "/api/admin/membership", guests: "/api/admin/clients", whatsapp: "/api/admin/whatsapp-binding", adopted: "/api/admin/adopted-enrollments", departures: "/api/equipo/v1/bajas",
  plane: "/api/equipo/v1/personas", record: "/api/admin/audit", tokens: "/api/admin/personal-tokens", jev: "/api/admin/jev", agents: "/api/admin/agents" };
const order = (command, more) => [URLS.accounts, { orden: command, ...more }], invite = (what) => ({ person }) => [`${URLS.invites}/${encodeURIComponent(person.invite.id)}/${what}`, {}];
const good = (answer) => answer?.status >= 200 && answer?.status < 300;
const wrong = (code) => ({ status: 400, body: { error: { code } } });

/** What a permission would be after this form. Giving adds to what there is: it never leaves somebody with less. */
export function permitValues(permits, { target, thing: id, actions, scope, clients, give }) {
  const thing = thingOf(permits, id), chosen = scope === "all" ? "*" : scope === "none" ? [] : clients;
  return thing ? actions.map((action) => ({ thing, action, value: give ? union(valueOf(permits, target, thing, action).value, chosen) : chosen })) : [];
}

async function comeBack(send, { person }) {
  const open = person.departures.find((row) => person.blocked && ["preparada", "enviando", "desconocida", "no_aplicada", "rechazada"].includes(row.estado));
  if (open) {
    const stopped = await send(`${URLS.departures}/${open.id}/cancelar`, {});
    if (!good(stopped) || !["cancelada", "hecha"].includes(stopped.body?.baja?.estado)) return good(stopped) ? wrong("departure") : stopped;
  }
  return send(...order("activar", { user_id: person.id }));
}
/** One order for each person of the plan, and it stops at the first that does not come out. */
async function adopt(send, { links, back }) {
  const results = [];
  for (const link of links) {
    const answer = await send(...order(back ? "deshacer-adopcion" : "adoptar", link)).catch(() => null), result = answer?.body?.resultado, ok = answer?.status === 200 && (back ? result === true : typeof result?.adopted === "boolean");
    results.push({ link, ok, status: answer?.status ?? 0, code: answer?.body?.error?.code ?? null, again: ok && !back && result.adopted === false });
    if (!ok) break;
  }
  return { status: 200, body: {}, results };
}

/** Whoever leaves loses their access first, and that never waits for the rest. Then, in one writing, the clients that would be left with nobody. */
async function leave(send, { person, lending }) {
  const left = await send(...order("desactivar", { user_id: person.id }));
  if (!lending || !good(left) || left.body?.resultado === false) return left;
  const given = await send(URLS.permits, lending, "PUT").catch(() => null);
  // An answer that was lost says nothing: the page reads again and shows who has them.
  return { ...left, note: good(given) ? "given" : given?.status === 409 ? "moved" : given?.status >= 400 && given.status < 500 ? "notGiven" : null };
}

/** What is sent of a permission: only what is different. */
const changesOf = (permits, form) => form.changes ?? permitValues(permits, form).filter(({ thing, action, value }) => changed(permits, form.target, thing, action, value)).map(({ thing, action, value }) => permitChange(permits, form.target, thing, action, value));
const sameChange = (a, b) => same(a.clients, b.clients) && same(a.permitido, b.permitido);

/**
 * Each action. `ask`: [url, body, method], or `run` when it takes more than one request. `missing`: the field that is
 * not filled in. `undo`: the action that takes it back, read before it is done, as [id, input]. `left`: read before it is
 * done too, says of what there is later whether it is still what this one left: before taking it back, and when its answer
 * was lost. `needs`: the source that says it, when it is not one of those without which there is no list.
 */
export const ACTIONS = {
  invite: { ask: (form, state) => {
    const office = invitationOffice(state, form), agent = invitationAgent(state, form)?.choice;
    return [URLS.invites, { nombre: form.name.trim(), correo: form.email.trim().toLowerCase(), role: form.role, ...(office ? { office } : {}), ...(agent ? { agent } : {}) }];
  },
    missing: ({ name, email, role }) => (!name?.trim() ? "name" : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email?.trim() ?? "") ? "email" : !role ? "role" : null) },
  send: { ask: invite("resend") }, resend: { ask: invite("resend") }, retry: { ask: invite("retry") }, cancelInvite: { ask: invite("cancel") },
  role: { ask: ({ person, role }) => [URLS.roles, { user_id: person.id, role }, "PUT"], missing: ({ person, role }) => (!role ? "role" : role === person.role ? "same" : null), undo: ({ person }) => (person.role ? ["role", { person: { ...person, role: null }, role: person.role }] : null),
    left: ({ person, role }) => ({ people }) => people.find((one) => one.id === person.id)?.role === role },
  permit: {
    ask: (form, { permits }) => [URLS.permits, { version: permits.version, changes: changesOf(permits, form) }, "PUT"],
    // Without the list of clients nobody knows whose data they are giving: what is taken away needs no list.
    missing: (form, { permits, has }) => (form.changes ? null : !thingOf(permits, form.thing) ? "thing" : thingOf(permits, form.thing).byClient && has.clients !== "ready" ? "registry" : !form.actions.length ? "action" : form.scope === "some" && !form.clients.length ? "clients" : !permitValues(permits, form).some(({ thing, action, value }) => changed(permits, form.target, thing, action, value)) ? "same" : null),
    undo: (form, { permits }) => { const own = thingOf(permits, form.thing), actions = form.changes ? form.actions : permitValues(permits, form).filter(({ thing, action, value }) => changed(permits, form.target, thing, action, value)).map(({ action }) => action); return ["permit", { target: form.target, changes: actions.map((action) => permitBack(permits, form.target, own, action)) }]; },
    left: (form, { permits }) => { const sent = changesOf(permits, form); return ({ permits: now }) => { const own = thingOf(now, form.thing); return Boolean(own) && sent.every((change) => sameChange(permitBack(now, form.target, own, change.action), change)); }; } },
  level: { ask: ({ role, section, level }, { access }) => [URLS.access, { version: access.version, changes: [{ role, section, level }] }, "PUT"], missing: ({ level, before }) => (level === before ? "same" : null), undo: ({ role, section, before }) => ["level", { role, section, level: before, before: null }],
    needs: "access", left: ({ role, section, level }) => ({ access }) => levelOf(access, role, section) === level },
  config: { ask: ({ values }, { config }) => [URLS.config, { version: config.version, values }, "PUT"], undo: ({ values }, { config }) => ["config", { values: Object.fromEntries(Object.keys(values).map((key) => [key, config.settings.find((one) => one.key === key).value])) }],
    needs: "config", left: ({ values }) => ({ config }) => Object.entries(values).every(([key, value]) => same(settingOf(config, key)?.value, value)) },
  factor: { ask: ({ person, required }) => [URLS.factor, { user_id: person.id, required }, "PUT"], undo: ({ person, required }) => ["factor", { person, required: !required }],
    needs: "factor", left: ({ person, required }) => ({ people }) => people.find((one) => one.id === person.id)?.required === required },
  type: { ask: ({ person, type }) => [URLS.membership, { user_id: person.id, member_type: type }, "PUT"], missing: ({ person, type }) => (!type ? "type" : type === person.type ? "same" : null) },
  // Undo the whole handover only while every exception is still as we left it.
  lend: { ask: ({ version, changes, handover }, { permits }) => [URLS.permits, { version: version ?? permits.version, changes, handover }, "PUT"],
    undo: ({ changes }, { permits }) => ["lend", { changes: changes.map(({ user_id, app, action }) => permitBack(permits, { kind: "person", id: user_id }, thingOf(permits, app), action)) }],
    left: ({ changes }) => ({ permits }) => changes.every(change => {
      const app = thingOf(permits, change.app);
      return app && !permits.invalid.has([change.user_id, change.app, change.action].join("|")) &&
        sameChange(permitBack(permits, { kind: "person", id: change.user_id }, app, change.action), change);
    }) },
  off: { run: leave, left: ({ person }) => ({ people }) => people.find((one) => one.id === person.id)?.status === "out" }, on: { run: comeBack, left: ({ person }) => ({ people }) => ["in", "waiting", "none"].includes(people.find((one) => one.id === person.id)?.status) },
  departure: { ask: ({ row, me }) => [`${URLS.departures}/${row.id}/${{ reactivada: "recuperada", verificar_bff: "comprobar" }[row.estado] ?? (row.estado === "preparada" && row.actor === me.id ? "confirmar" : "reintentar")}`, {}] },
  link: { ask: ({ person, subject, issuer }) => order("enlazar", { issuer, subject: subject.trim().toLowerCase(), plane_user_id: person.id, nombre: person.name }), missing: ({ subject }) => (isUuid(subject?.trim().toLowerCase()) ? null : "subject") },
  unlink: { ask: ({ person }) => order("retirar", { issuer: person.link.issuer, subject: person.link.subject, user_id: person.id, generation: person.link.generation }) },
  whatsapp: { ask: ({ person, number }) => [URLS.whatsapp, { action: "enroll", person_id: person.id, sender: number.replaceAll(/[\s-]/g, "") }], missing: ({ number }) => (/^\+[1-9][0-9]{7,14}$/.test(number?.replaceAll(/[\s-]/g, "") ?? "") ? null : "number") },
  whatsappOk: { ask: ({ person }) => [URLS.whatsapp, { action: "confirm", person_id: person.id, binding_id: person.whatsapp.binding_id, version: person.whatsapp.version }] },
  whatsappOff: { ask: ({ person }) => [URLS.whatsapp, { action: "revoke", person_id: person.id }] },
  adopted: { ask: ({ person, request }) => [`${URLS.adopted}/${encodeURIComponent(person.id)}/resend`, { request_id: request }] },
  disconnect: { ask: ({ agent }) => [`${URLS.agents}/${agent.id}`, {}, "DELETE"], needs: "agents", left: ({ agent }) => ({ connected }) => connected?.agents.some((one) => one.id === agent.id && !one.connected) === true },
  githubOff: { ask: ({ organisation }) => [`${URL_GITHUB}/disconnect`, { organisation }], needs: "github", left: ({ organisation }) => ({ github }) => github?.kind === "ready" && github.organisation !== organisation },
  token: { ask: ({ token }) => [`${URLS.tokens}/${token.id}`, {}, "DELETE"] },
  adopt: { run: adopt },
};

// An order that is accepted and changes nothing says so: the person had already changed.
const useless = (id, body) => ["off", "on", "unlink"].includes(id) && body?.resultado === false;
const CODES = { own_permissions: "own", own_role: "own", agent_grant_out_of_scope: "agentScope", mfa_required: "secondFactor", email_taken: "taken", iam_unavailable: "login", identity_taken: "linked", user_has_identity: "linked", plane_user_taken: "linked", user_conflict: "linked", preexisting: "linked", invalid_identity: "identity", not_adopted: "notAdopted", departure: "departure" };
/** Why it was not done. `body.error` is a code or an object with one: the routes write it in both ways. */
export function whyNot(status, body) {
  const code = typeof body?.error === "string" ? body.error : body?.error?.code;
  if (CODES[code]) return { kind: CODES[code] };
  if (code === "too_many_clients") return { kind: "tooMany", max: body.max };
  return status === 413 ? { kind: "tooBig" } : status === 400 ? { kind: "invalid", field: { nombre: "name", correo: "email", role: "role" }[body?.error?.field] ?? null } : changeProblem({ status, body: { error: { code } } });
}
/** What a yes does not say by itself: how it is now in Plane, or that the account was already theirs. */
const noteOf = (id, body) => (id === "link" && body?.resultado?.created === false ? "already" : id === "departure" ? departureOf(body?.baja) : null);
/** How the leaving of somebody stands in Plane: its state and, where it says more, its result. */
export const departureOf = (row) => (row?.estado === "reactivada" && row.resultado === "vinculo_cambiado" ? "moved" : row?.resultado === "conflicto_clave" && !["reactivada", "verificar_bff"].includes(row.estado) ? "clash" : row?.estado ?? null);
/** @returns {Promise<{ ok: true, body: any, note?: string | null, results?: object[] } | { ok: false, problem: { kind: string } }>} */
export async function perform(send, id, input, state) {
  const { ask, run } = ACTIONS[id];
  let answer;
  try { answer = await (run ? run(send, input) : send(...ask(input, state))); } catch { return { ok: false, problem: { kind: "unknown" } }; }
  // The connector that does not answer leaves no way to know whether the agent has ended.
  if (id === "disconnect" && (answer?.status >= 500 || (good(answer) && answer.body?.agent?.connected !== false))) return { ok: false, problem: { kind: "unknown" } };
  if (!good(answer)) return { ok: false, problem: whyNot(answer?.status, answer?.body) };
  return useless(id, answer.body) ? { ok: false, problem: { kind: "already" } } : { ok: true, body: answer.body, note: answer.note ?? noteOf(id, answer.body), results: answer.results };
}
