"""Shared M3 wire handling; native CRUD projections do not contain app metrics."""
from typing import Annotated, Any

from pydantic import Field
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import clean_fields, project, uuid

# Analysis signed cursors exceed the native CRUD cursor's 100 characters.
Cursor = Annotated[str | None, Field(max_length=2048)]


def analysis(slug, project_id=None):
    from plane_mcp.tools._common import workspace
    return (project(slug, project_id) if project_id else workspace(slug)) + "analysis/user/"


def grapheus(slug, project_id=None, work_item_id=None):
    from plane_mcp.tools._common import workspace
    base = project(slug, project_id) if project_id else workspace(slug)
    if work_item_id:
        base += "issues/" + uuid(work_item_id) + "/"
    return base + "grapheus/"


def compact(value, detail=False) -> dict[str, Any]:
    """Keep metrics, verdicts and provenance; cap collections and omit binary data.

    Even detail=true keeps artifacts as receipts or links. Page identities and
    continuation metadata survive the text budget; truncation affects details.
    Native paged tools request at most fifty rows, all of which remain addressable.
    """
    omitted = []
    budget = [100000 if detail else 20000]
    identities = {"id", "execution_id", "version_id", "asset_id", "sequence", "sequence_id",
                  "account_id", "campaign_id", "adset_id"}
    pagination = {"page", "limit", "count", "group_count", "total_count", "has_more",
                  "next_page_results", "previous_page_results", "last_sequence", "last_event_sequence"}
    collections = {"items", "results", "groups", "messages", "events"}
    essential_fields = identities | pagination

    def required(field):
        return field is not None and (field in essential_fields or field == "cursor" or field.endswith("_cursor"))

    def visit(entry, path="", depth=0, field=None):
        if required(field) and isinstance(entry, (str, int, float, bool, type(None))):
            # Essential overhead may exceed the text budget: IDs and opaque
            # continuation tokens must round-trip even after details consume it.
            budget[0] -= len(str(entry)) + 1
            return entry
        if depth > 12 or (budget[0] <= 0 and not isinstance(entry, (dict, list))):
            omitted.append(path)
            return None
        if isinstance(entry, (bytes, bytearray)):
            omitted.append(path)
            return {"omitted": "binary"}
        if isinstance(entry, str):
            if entry.lstrip().startswith(("data:", "<svg", "<?xml")):
                omitted.append(path)
                return {"omitted": "inline_asset"}
            limit = min(20000 if detail else 600, budget[0])
            budget[0] -= min(len(entry), limit)
            if len(entry) > limit:
                omitted.append(path)
                return entry[:limit] + "…"
            return entry
        if isinstance(entry, list):
            if len(entry) > 50:
                omitted.append(path)
            result = []
            for i, row in enumerate(entry[:50]):
                if budget[0] <= 0 and not isinstance(row, dict):
                    omitted.append(path)
                    break
                budget[0] -= 1
                result.append(visit(row, f"{path}[{i}]", depth + 1))
            return result
        if isinstance(entry, dict):
            result = {}
            for key, val in entry.items():
                child = f"{path}.{key}" if path else key
                if key in {"base64", "binary", "image_base64", "image_data", "svg_content", "raw_bytes"}:
                    omitted.append(child)
                    continue
                if not detail and key in {"context_snapshot", "briefing_snapshot", "source_inventory"}:
                    omitted.append(child)
                    continue
                if budget[0] <= 0 and not required(key) and not (key in collections and isinstance(val, list)):
                    omitted.append(child)
                    continue
                budget[0] -= len(key) + 4
                result[key] = visit(val, child, depth + 1, key)
            return result
        budget[0] -= len(str(entry)) + 1
        return entry
    result = visit(value)
    if not isinstance(result, dict):
        result = {"results": result}
    if omitted:
        result["truncated_fields"] = omitted[:50]
    return result


async def app_api(bridge, path, params=None, *, area, **kwargs):
    try:
        return await bridge.api(path, params, area=area, **kwargs)
    except PlaneError as exc:
        # This native code follows authorization; other 404s can hide access.
        if area == "grapheus" and exc.status_code == 404 and exc.code == "capability_unavailable":
            raise PlaneError(404, "Grapheus is not configured in this project.", code=exc.code) from exc
        raise


async def read(bridge, path, *, area, params=None, detail=False):
    return compact(await app_api(bridge, path, params, area=area), detail)


def query(filters, allowed, *, limit=None, cursor=None):
    values = clean_fields(filters, allowed) if filters else {}
    if any(isinstance(value, dict) for value in values.values()):
        from mcp.server.mcpserver.exceptions import ToolError
        raise ToolError("Query values must be scalars or scalar lists")
    return {**values, **({"limit": limit} if limit is not None else {}), **({"cursor": cursor} if cursor else {})}


async def write(bridge, path, *, tool, area, body=None, method="POST", before=None, detail=False,
                non_destructive_delete=False):
    """Pending before HTTP; unsupported non-CRUD undo stays visibly unavailable."""
    import json
    from plane_mcp import actions
    payload = clean_fields(body, body.keys()) if body else body
    call = bridge.check(area, "write")
    summary = actions.summary(tool, path, payload, before)
    if before is not None:
        summary += "; previous state: " + json.dumps(before, ensure_ascii=False, separators=(",", ":"))
    action_id = actions.begin(call, tool=tool, area=area, summary=summary)
    # An uncertain HTTP outcome deliberately leaves pending for reconciliation.
    with actions.writing(action_id):
        result = await app_api(bridge, path, area=area, access="write", method=method, json=payload,
                                  non_destructive_delete=non_destructive_delete)
    entity_id = (result.get("execution_id") or result.get("id") or result.get('operation_id')) if isinstance(result, dict) else None
    actions.finish(action_id, entity_id=entity_id)
    response = {"result": compact(result, detail), "action_id": action_id, "undoable": False}
    if before is not None:
        response["previous"] = before
        response["undo_reason"] = "M1 undo supports native PATCH/DELETE; this app requires PUT or revision-checked POST."
    return response
