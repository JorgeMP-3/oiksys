const fields = ["project_id", "work_item_id", "execution_id", "expected_review_version", "expected_issue_revision", "artifact_sha256"];
const node = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; };
const failure = code => ({
  author_cannot_approve: "No puedes aprobar un formato de tu autoría.",
  unresolved_annotations: "Hay anotaciones abiertas. Revísalas en Plane.",
  not_found: "El formato ya no está disponible con tus permisos.",
  source_unavailable: "El archivo no está disponible.",
  insufficient_scope: "Vuelve a entrar con permiso de aprobación.",
  approval_unavailable: "La aprobación no está disponible ahora.",
}[code] ?? "La pieza ha cambiado o no se puede aprobar. Revísala en Plane.");

// Las clases de lo que pinta: las del shell de hoy. El marco nuevo (oiksys-frame.v1) pasa las suyas en `ui`;
// lo que se selecciona, se confirma y se envía no depende de ellas.
const UI = { choice: "shell-format-choice", result: "shell-approval-result", actions: "shell-approval-actions", button: "btn", count: "shell-small",
  dialog: "shell-approval-dialog", cancel: "btn btn-outline", confirm: "btn" };

// Las candidatas proceden exclusivamente de approval en to_review: nunca de href/id ni de hermanas.
export function mountFormatApprovals({ content, candidates, session, send, isCurrent, ui = {} }) {
  if (!session?.capabilities?.format_approvals) return;
  const cls = { ...UI, ...ui };
  const seen = new Set(), choices = [];
  for (const { item, row, name } of candidates) {
    const approval = item.approval;
    if (item.what !== "format" || !approval || !fields.every(key => Object.hasOwn(approval, key)) || seen.has(approval.execution_id)) continue;
    seen.add(approval.execution_id);
    const label = node("label"), input = node("input"), result = node("p");
    input.type = "checkbox"; input.dataset.formatChoice = ""; input.setAttribute("aria-label", "Seleccionar " + name);
    result.setAttribute("role", "status"); result.className = cls.result;
    label.className = cls.choice; label.append(input, node("span", "Seleccionar formato")); row.append(label, result);
    choices.push({ input, result, approval, name, row, finished: false });
  }
  if (!choices.length) return;
  let busy = false;
  const actions = node("div"), button = node("button", "Aprobar formatos"), count = node("p");
  actions.className = cls.actions; button.className = cls.button; button.type = "button";
  count.className = cls.count; count.setAttribute("role", "status"); actions.append(count, button); content.append(actions);
  const dialog = node("dialog"), title = node("h2", "Confirmar aprobación de formatos"), names = node("ul");
  const explanation = node("p", "Aprobarás únicamente estos formatos. Cada uno se comprobará en Plane; algunos pueden fallar.");
  const cancel = node("button", "Cancelar"), confirm = node("button", "Confirmar aprobación");
  dialog.className = cls.dialog; dialog.setAttribute("aria-label", "Confirmar aprobación de formatos");
  cancel.type = confirm.type = "button"; cancel.className = cls.cancel; confirm.className = cls.confirm;
  const dialogActions = node("div"); dialogActions.className = cls.actions; dialogActions.append(cancel, confirm);
  dialog.append(title, explanation, names, dialogActions); content.append(dialog);
  const selected = () => choices.filter(choice => choice.input.checked && !choice.finished);
  const update = () => {
    const size = selected().length;
    count.textContent = `${size} seleccionados · máximo 20 por aprobación`;
    button.disabled = busy || size < 1 || size > 20;
    for (const choice of choices) choice.input.disabled = busy || choice.finished || (size >= 20 && !choice.input.checked);
  };
  for (const choice of choices) choice.input.addEventListener("change", update);
  cancel.addEventListener("click", () => dialog.close());
  button.addEventListener("click", () => {
    if (busy || !selected().length || selected().length > 20) return;
    names.replaceChildren(...selected().map(choice => node("li", choice.name))); dialog.showModal(); cancel.focus();
  });
  confirm.addEventListener("click", async () => {
    if (busy || !dialog.open || !selected().length || selected().length > 20) return;
    const batch = selected(), requestId = crypto.randomUUID();
    busy = true; dialog.close(); update();
    for (const choice of batch) choice.result.textContent = "Comprobando aprobación…";
    const active = () => isCurrent() && batch.every(choice => choice.row.isConnected);
    try {
      const value = await send({ request_id: requestId, items: batch.map(choice => choice.approval) });
      if (!active()) return;
      if (value?.schema_version !== "nexo-format-approvals.v1" || value.request_id !== requestId
          || !Array.isArray(value.results) || value.results.length !== batch.length
          || value.results.some((result, i) => result.execution_id !== batch[i].approval.execution_id || !["approved", "failed"].includes(result.status))) throw new Error("unknown_result");
      for (const [i, choice] of batch.entries()) {
        const result = value.results[i];
        choice.result.textContent = result.status === "approved" ? `Aprobado · revisión ${result.review_version}` : `${failure(result.error?.code)} (${result.error?.code ?? "approval_unavailable"})`;
        choice.finished = true; choice.input.checked = false;
      }
    } catch (error) {
      if (!active()) return;
      for (const choice of batch) {
        choice.result.textContent = error.status === 403 ? "No tienes permiso para aprobar. Vuelve a entrar o consulta en Plane."
          : error.status === 404 ? "La aprobación no está habilitada o el formato no está disponible."
          : "Resultado desconocido. Comprueba la pieza en Plane antes de volver a aprobar.";
        // Sin reintentos automáticos ni un segundo request_id para el mismo envío incierto.
        choice.finished = true; choice.input.checked = false;
      }
    } finally { if (active()) { busy = false; update(); } }
  });
  update();
}
