import T from "./es.js";
const fields = ["project_id", "work_item_id", "execution_id", "expected_review_version", "expected_issue_revision", "artifact_sha256"];
const node = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; };
const failure = code => ({
  author_cannot_approve: T.formatApprovals.failures.author_cannot_approve,
  unresolved_annotations: T.formatApprovals.failures.unresolved_annotations,
  not_found: T.formatApprovals.failures.not_found,
  source_unavailable: T.formatApprovals.failures.source_unavailable,
  insufficient_scope: T.formatApprovals.failures.insufficient_scope,
  approval_unavailable: T.formatApprovals.failures.approval_unavailable,
}[code] ?? T.formatApprovals.failed);

// The candidates come only from approval in to_review: never from href/id or from siblings. `ui`: the classes of what
// it paints, which are the page's; what is selected, confirmed and sent does not depend on them.
export function mountFormatApprovals({ content, candidates, session, send, isCurrent, ui: cls }) {
  if (!session?.capabilities?.format_approvals) return;
  const seen = new Set(), choices = [];
  for (const { item, row, name } of candidates) {
    const approval = item.approval;
    if (item.what !== "format" || !approval || !fields.every(key => Object.hasOwn(approval, key)) || seen.has(approval.execution_id)) continue;
    seen.add(approval.execution_id);
    const label = node("label"), input = node("input"), result = node("p");
    input.type = "checkbox"; input.dataset.formatChoice = ""; input.setAttribute("aria-label", "Seleccionar " + name);
    result.setAttribute("role", "status"); result.className = cls.result;
    label.className = cls.choice; label.append(input, node("span", T.formatApprovals.select)); row.append(label, result);
    choices.push({ input, result, approval, name, row, finished: false });
  }
  if (!choices.length) return;
  let busy = false;
  const actions = node("div"), button = node("button", T.formatApprovals.approve), count = node("p");
  actions.className = cls.actions; button.className = cls.button; button.type = "button";
  count.className = cls.count; count.setAttribute("role", "status"); actions.append(count, button); content.append(actions);
  const dialog = node("dialog"), title = node("h2", T.formatApprovals.confirmTitle), names = node("ul");
  const explanation = node("p", T.formatApprovals.explanation);
  const cancel = node("button", T.formatApprovals.cancel), confirm = node("button", T.formatApprovals.confirm);
  dialog.className = cls.dialog; dialog.setAttribute("aria-label", T.formatApprovals.confirmTitle);
  cancel.type = confirm.type = "button"; cancel.className = cls.cancel; confirm.className = cls.confirm;
  const dialogActions = node("div"); dialogActions.className = cls.actions; dialogActions.append(cancel, confirm);
  dialog.append(title, explanation, names, dialogActions); content.append(dialog);
  const selected = () => choices.filter(choice => choice.input.checked && !choice.finished);
  const update = () => {
    const size = selected().length;
    count.textContent = T.formatApprovals.count(size);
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
    for (const choice of batch) choice.result.textContent = T.formatApprovals.checking;
    const active = () => isCurrent() && batch.every(choice => choice.row.isConnected);
    try {
      const value = await send({ request_id: requestId, items: batch.map(choice => choice.approval) });
      if (!active()) return;
      if (value?.schema_version !== "nexo-format-approvals.v1" || value.request_id !== requestId
          || !Array.isArray(value.results) || value.results.length !== batch.length
          || value.results.some((result, i) => result.execution_id !== batch[i].approval.execution_id || !["approved", "failed"].includes(result.status))) throw new Error("unknown_result");
      for (const [i, choice] of batch.entries()) {
        const result = value.results[i];
        choice.result.textContent = result.status === "approved" ? T.formatApprovals.approved(result.review_version) : `${failure(result.error?.code)} (${result.error?.code ?? "approval_unavailable"})`;
        choice.finished = true; choice.input.checked = false;
      }
    } catch (error) {
      if (!active()) return;
      for (const choice of batch) {
        choice.result.textContent = error.status === 403 ? T.formatApprovals.denied
          : error.status === 404 ? T.formatApprovals.notEnabled
          : T.formatApprovals.unknown;
        // No automatic retries and no second request_id for the same uncertain sending.
        choice.finished = true; choice.input.checked = false;
      }
    } finally { if (active()) { busy = false; update(); } }
  });
  update();
}
