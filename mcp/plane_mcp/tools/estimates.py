from typing import Any, Literal
from typing import Annotated
from typing_extensions import TypedDict
from pydantic import Field, ConfigDict
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.tools._common import Slug, Id, Data, Name, Text, Limit, Cursor, project, item, uuid, compact, clean_fields
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken

Points = Annotated[list[Data], Field(min_length=1, max_length=50)]


class EstimateFields(TypedDict, total=False):
    __pydantic_config__ = ConfigDict(extra='forbid')
    name: Name
    description: Text
    type: Literal['categories', 'points']


def point_base(slug, project_id, estimate_id):
    return project(slug, project_id) + "estimates/" + uuid(estimate_id) + "/estimate-points/"


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def get_estimate(workspace_slug: Slug, project_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read the project's native estimate scheme."""
        return compact(await bridge.api(project(workspace_slug, project_id) + "estimates/", area="structure"), detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_estimate(workspace_slug: Slug, project_id: Id, fields: EstimateFields) -> dict[str, Any]:
        """Create the project's estimate scheme; undo checks later edits. Example: fields={"name":"Effort","type":"points"}."""
        path = project(workspace_slug, project_id) + "estimates/"
        payload = clean_fields(fields, "name description type".split())
        action_id = actions.begin(bridge.check("structure", "write"), tool="create_estimate", area="structure",
            summary=actions.summary("create_estimate", path, payload), undo_kind="delete_created", undo_data={"path": path, "expected": {}})
        with actions.writing(action_id):
            result = await bridge.api(path, area="structure", access="write", method="POST", json=payload)
        try:
            after = await bridge.api(path, area="structure")
            points_path = point_base(workspace_slug, project_id, result["id"])
            points = await bridge.api(points_path, area="structure")
        except Exception:
            actions.finish(action_id, entity_id=result.get("id"), clear_undo=True)
            return {"result": compact(result), "action_id": action_id, "undoable": False,
                    "warning": "Mutation succeeded; undo snapshot unavailable. Do not repeat the mutation."}
        actions.finish(action_id, data={"path": path, "expected": after, "checks": [
            {"path": points_path, "params": None, "expected": actions.content(points)}]}, entity_id=result.get("id"))
        return {"result": compact(result), "action_id": action_id, "undoable": True}

    @server.tool(annotations=SET, structured_output=True)
    async def update_estimate(workspace_slug: Slug, project_id: Id, fields: Data) -> dict[str, Any]:
        """Edit estimate name/description; returns action_id for undo."""
        return await actions.mutation(bridge, tool="update_estimate", area="structure", method="PATCH",
            path=project(workspace_slug, project_id) + "estimates/", payload=fields, allowed=["name", "description"])

    @server.tool(annotations=READ, structured_output=True)
    async def list_estimate_points(workspace_slug: Slug, project_id: Id, estimate_id: Id,
                                   limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List estimate points with their key/value; detail=true includes complete native metadata."""
        result = collection(await bridge.api(point_base(workspace_slug, project_id, estimate_id), area="structure"), limit, cursor, True)
        if not detail:
            result["results"] = [{key: row[key] for key in ("id", "key", "value", "description") if key in row}
                                 for row in result["results"]]
        return result

    @server.tool(annotations=WRITE, structured_output=True)
    async def create_estimate_points(workspace_slug: Slug, project_id: Id, estimate_id: Id, points: Points) -> dict[str, Any]:
        """Add at most 50 estimate points (key/value/description). Logged; native point detail has no GET for generic undo."""
        payload = [clean_fields(point, ["key", "value", "description"]) for point in points]
        return await logged(bridge, tool="create_estimate_points", area="structure", method="POST",
            path=point_base(workspace_slug, project_id, estimate_id), payload={"estimate_points": payload})

    @server.tool(annotations=SET, structured_output=True)
    async def update_estimate_point(workspace_slug: Slug, project_id: Id, estimate_id: Id,
                                     point_id: Id, fields: Data) -> dict[str, Any]:
        """Edit point key/value/description. Logged; native point detail has no GET for generic undo."""
        return await logged(bridge, tool="update_estimate_point", area="structure", method="PATCH",
            path=point_base(workspace_slug, project_id, estimate_id) + uuid(point_id) + "/",
            payload=clean_fields(fields, ["key", "value", "description"]), entity_id=uuid(point_id))

    @server.tool(annotations=SET, structured_output=True)
    async def set_work_item_estimate(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                     point_id: Id | None = None) -> dict[str, Any]:
        """Assign an estimate point to a work item, or clear it with null. Returns action_id for undo."""
        return await actions.mutation(bridge, tool="set_work_item_estimate", area="work", method="PATCH",
            path=item(workspace_slug, project_id, work_item_id), payload={"estimate_point": uuid(point_id) if point_id else None},
            allowed=["estimate_point"])

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_estimate(workspace_slug: Slug, project_id: Id, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview removing the scheme and its points, then confirm with confirm_token.
        Example: project_id="project-uuid"; repeat with confirm_token after approval. Any point change invalidates it; no native undo."""
        bridge.check("structure", "delete")
        path = project(workspace_slug, project_id) + "estimates/"
        scheme = await bridge.api(path, area="structure")
        points = await bridge.api(point_base(workspace_slug, project_id, scheme["id"]), area="structure")
        # The native scheme GET excludes points; their writes do not update it.
        # Hash every complete point, independent of native collection ordering.
        current = {**scheme, "estimate_points": sorted(points, key=lambda row: row["id"])}
        shown = collection(points, 50, None, True)
        shown["results"] = [{key: row[key] for key in ("id", "key", "value", "description") if key in row}
                            for row in shown["results"]]
        return await destructive(bridge, tool="delete_estimate", area="structure", confirm_token=confirm_token,
            path=path, current=current, preview_target={**compact(scheme), "estimate_points": shown})

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_estimate_point(workspace_slug: Slug, project_id: Id, estimate_id: Id, point_id: Id,
                                     confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deleting the point, then confirm with confirm_token; no native undo.
        Example: estimate_id="estimate-uuid", point_id="point-uuid"; repeat with confirm_token after approval."""
        path = point_base(workspace_slug, project_id, estimate_id)
        rows = await bridge.api(path, area="structure")
        current = next((row for row in rows if row["id"] == uuid(point_id)), None)
        if current is None:
            raise ToolError("Estimate point not found")
        return await destructive(bridge, tool="delete_estimate_point", area="structure", current=current,
            confirm_token=confirm_token, path=path + uuid(point_id) + "/")
