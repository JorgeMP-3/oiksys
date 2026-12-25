// Which pieces in review can be approved from OikSys, said once for every page that offers it (Piezas and Inicio): a
// format, never a proposal or a package, with every field the BFF asks for in its `approval`, and one appearance of
// each execution. Nothing is taken from the link, the identifier or a sibling of the piece. No DOM here.
const FIELDS = ["project_id", "work_item_id", "execution_id", "expected_review_version", "expected_issue_revision", "artifact_sha256"];

/** The `approval` each item of `to_review` can be decided with, in the same order; null for one that only opens. */
export function approvalsOf(items) {
  const seen = new Set();
  return items.map((item) => {
    const approval = item?.approval;
    if (item?.what !== "format" || !approval || !FIELDS.every((key) => Object.hasOwn(approval, key)) || seen.has(approval.execution_id)) return null;
    seen.add(approval.execution_id);
    return approval;
  });
}
