"""M2 helpers; keep M1's bridge, confirmation and action contracts unchanged."""
from mcp.server.mcpserver.exceptions import ToolError
from typing import Annotated
from pydantic import Field
from plane_mcp import actions, confirm
from plane_mcp.tools._common import compact, page

ConfirmToken = Annotated[str | None, Field(min_length=1, max_length=200)]


def collection(value, limit, cursor, detail):
    if not isinstance(value, list):
        return page(value, detail)
    if cursor is not None and (not cursor.startswith("offset:") or not cursor[7:].isdigit()):
        raise ToolError("Invalid collection cursor")
    offset = int(cursor[7:]) if cursor else 0
    rows = value[offset:offset + limit]
    return {"results": compact(rows, detail), "total_count": len(value),
            "next_cursor": f"offset:{offset + limit}" if offset + limit < len(value) else None}


async def logged(bridge, *, tool, area, method, path, payload=None, access="write", entity_id=None, summary=None,
                 full_result=False, non_destructive_delete=False):
    action_id = actions.begin(bridge.check(area, access), tool=tool, area=area,
                              summary=summary or actions.summary(tool, path, payload), entity_id=entity_id)
    with actions.writing(action_id):
        result = await bridge.api(path, area=area, access=access, method=method, json=payload,
                                  non_destructive_delete=non_destructive_delete)
    if entity_id is None and isinstance(result, dict):
        entity_id = result.get("id") or result.get("asset_id")
    actions.finish(action_id, entity_id=entity_id)
    output = result if full_result else compact(result)
    if isinstance(result, dict) and "archived_at" in result:
        output["archived_at"] = result["archived_at"]
    return {"result": output, "action_id": action_id, "undoable": False}


async def destructive(bridge, *, tool, area, path, confirm_token, current=None,
                      method="DELETE", payload=None, preview_target=None, summary=None, full_result=False):
    bridge.check(area, "delete")
    if current is None:
        current = await bridge.api(path, area=area)
    args = {"path": path, "method": method, "payload": payload}
    target = current.get("results", current) if isinstance(current, dict) else current
    preview = {"operation": tool, "target": compact(target) if preview_target is None else preview_target,
               "undoable": False}

    async def apply():
        return await logged(bridge, tool=tool, area=area, method=method, path=path,
                            payload=payload, access="delete",
                            full_result=full_result,
                            entity_id=current.get("id") if isinstance(current, dict) else None,
                            summary=summary or tool + ": " + path + (" " + str(payload) if payload else ""))

    return await bridge.structural(tool, args, confirm_token, area=area, access="delete",
        preview=preview, state=confirm.state_of(current), apply=apply)
