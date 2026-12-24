import { UUID } from "./roles.mjs";
import { OAuthError } from "./oauth-client.mjs";

const fields = ["project_id", "work_item_id", "execution_id", "expected_review_version", "expected_issue_revision", "artifact_sha256"];
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const uuid = value => typeof value === "string" && UUID.test(value) && value === value.toLowerCase();
const version = value => Number.isInteger(value) && value >= 0 && value <= 2147483647;
export function approvalRequest(body, workspace) {
  if (!exact(body, ["request_id", "items"]) || !uuid(body.request_id) || !Array.isArray(body.items)
      || body.items.length < 1 || body.items.length > 20 || new Set(body.items.map(item => item?.execution_id)).size !== body.items.length
      || body.items.some(item => !exact(item, fields) || !fields.slice(0, 3).every(key => uuid(item[key]))
        || !version(item.expected_review_version) || typeof item.expected_issue_revision !== "string"
        || !item.expected_issue_revision.trim() || item.expected_issue_revision.length > 80
        || typeof item.artifact_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.artifact_sha256))) throw new OAuthError(400, "invalid_request");
  return { workspace, request_id: body.request_id, items: body.items };
}
export function approvalResponse(value, request) {
  if (value?.schema_version !== "nexo-format-approvals.v1" || value.request_id !== request.request_id
      || !Array.isArray(value.results) || value.results.length !== request.items.length) throw new OAuthError(503, "approval_unavailable");
  const results = value.results.map((result, i) => {
    if (result?.execution_id !== request.items[i].execution_id) throw new OAuthError(503, "approval_unavailable");
    if (result.status === "approved" && version(result.review_version))
      return { execution_id: result.execution_id, status: "approved", review_version: result.review_version };
    if (result.status === "failed" && /^[a-z][a-z0-9_]{0,63}$/.test(result.error?.code ?? "")
        && Number.isInteger(result.error.status) && result.error.status >= 400 && result.error.status <= 599)
      return { execution_id: result.execution_id, status: "failed", error: { code: result.error.code, status: result.error.status } };
    throw new OAuthError(503, "approval_unavailable");
  });
  return { schema_version: value.schema_version, request_id: value.request_id, results };
}
