// Presentation of nexo-planificador.v1. A root work item is the only piece this read enumerates;
// children, assignees and due dates are absent. Native completion does not prove creative approval.
import { visibleRow, nextOf, currentMonth, NO_BRAND, NO_MODEL } from "../../planner-model.js";

export function chain(row) {
  const offer = row.offer?.state !== "available" ? "missing" : row.offer.expired === true ? "expired"
    : row.offer.expired === false ? "available" : "undated";
  const review = ["proposal_review", "final_review"].includes(row.phase);
  const approved = row.phase === "production";
  const completed = row.state?.group === "completed";
  const pieces = { total: 1, produced: Number(review || approved || completed), review: Number(review), approved: Number(approved),
    state: approved ? "approved" : review ? "review" : row.state?.group === "cancelled" ? "cancelled" : completed ? "completed" : row.phase ? "pending" : "unknown" };
  const ads = row.ads == null ? "unknown" : row.ads.active > 0 ? "running" : row.ads.linked > 0 ? "paused" : "missing";
  const stopped = ["missing", "expired", "undated"].includes(offer) ? "offer"
    : !approved && !completed ? "pieces" : ads === "missing" || ads === "paused" ? "ads" : null;
  const results = row.results == null ? { state: "unknown" } : !row.results.length ? { state: "empty" }
    : row.results.length > 1 ? { state: "groups" } : Number.isFinite(row.results[0].leads)
      ? { state: "available", leads: row.results[0].leads } : { state: "unknown" };
  return { offer, pieces, ads, stopped, results };
}

/**
 * The chain as it is drawn, one mark per step in the chain's order (offer, pieces, ads, results): "stopped" for the
 * earliest stop, "done" only where the read establishes it, "" for what is still to come or not known. Each stretch
 * comes from its own step, so unknown ads are never drawn as running and several result groups do count as results.
 */
export function chainMarks(row) {
  const state = chain(row);
  const done = {
    offer: state.offer === "available",
    pieces: state.pieces.approved === 1 || state.pieces.state === "completed",
    ads: state.ads === "running",
    results: state.results.state === "available" || state.results.state === "groups",
  };
  return ["offer", "pieces", "ads", "results"].map((id) => (state.stopped === id ? "stopped" : done[id] ? "done" : ""));
}

export function areaReasons(row) {
  const state = chain(row), accounts = [], studio = [], paid = [];
  if (state.offer === "missing") accounts.push("missingOffer");
  if (state.offer === "expired") accounts.push("expiredOffer");
  if (state.pieces.state === "review") studio.push("reviewPieces");
  else if (["pending", "unknown"].includes(state.pieces.state)) studio.push("unapprovedPieces");
  else if (state.pieces.state === "completed") studio.push("unknownApproval");
  // Linked but paused ads have already been published. Unknown ads never prove non-publication.
  if (state.pieces.approved && state.ads === "missing") paid.push("unpublishedPieces");
  if (state.offer === "expired" && state.ads === "running") paid.push("expiredRunning");
  return { accounts, studio, paid };
}

export function areas(value, filters = {}, brand = null, model = "all") {
  const projects = new Map((value.projects ?? []).map(({ project }) => [project.id, project]));
  const rows = (value.current ?? []).filter((row) => visibleRow(row, filters, nextOf(value, "current"))
    && (!brand || row.vehicle?.brand?.trim() === brand || !row.vehicle?.brand && brand === NO_BRAND)
    && (model === "all" || (row.vehicle?.brand ? row.vehicle?.model?.trim() || NO_MODEL : NO_BRAND) === model));
  return ["accounts", "studio", "paid"].map((id) => ({ id, items: rows.flatMap((row) => {
    const reasons = areaReasons(row)[id];
    return reasons.length ? [{ row, project: projects.get(row.project_id), reasons }] : [];
  }) }));
}

export function planState(address, now = currentMonth()) {
  const q = new URL(address, "http://local.invalid").searchParams;
  return { month: /^\d{4}-(0[1-9]|1[0-2])$/.test(q.get("month")) ? q.get("month") : now,
    view: q.get("vista") === "areas" ? "areas" : "mes", brand: q.get("brand"), model: q.get("model") || "all",
    filters: { type: ["vn", "vo"].includes(q.get("type")) ? q.get("type") : "all", dealer: q.get("dealer") || "all",
      show: ["alerts", "live", "pending", "undecided"].includes(q.get("show")) ? q.get("show") : "all" } };
}

export function planAddress(address, state, { view = state.view, campaign = null } = {}) {
  const url = new URL(address, "http://local.invalid");
  for (const [key, value] of Object.entries({ month: state.month, vista: view === "mes" ? null : view, brand: state.brand,
    model: state.model === "all" ? null : state.model, ...state.filters })) {
    if (value == null || value === "all") url.searchParams.delete(key); else url.searchParams.set(key, value);
  }
  url.hash = campaign ? `campaign-${campaign}` : "";
  return url.pathname + url.search + url.hash;
}

// A finished list restarts on the next response; its fresh cursor must not reopen pagination.
export function remainingCursors(previous, next = {}) {
  return Object.fromEntries(["current", "previous"].map((key) => [key,
    previous == null || previous[key] ? next[key] ?? null : null]));
}
