from typing import Any
from typing import Annotated
from pydantic import Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, WRITE, SET, REMOVE
from plane_mcp import actions
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import Slug, Id, Name, Limit, Cursor, item, uuid, params, compact
from plane_mcp.tools._m2 import collection, logged, destructive, ConfirmToken
from plane_mcp.tools._attachment_transfer import (
    Mime, MAX_BASE64_LENGTH, file_content, project_public_upload_url, upload_to_s3,
)
import httpx

Size = Annotated[int, Field(ge=1, le=100_000_000)]
FileUrl = Annotated[str | None, Field(min_length=1, max_length=2000)]
ContentBase64 = Annotated[str | None, Field(min_length=1, max_length=MAX_BASE64_LENGTH)]


async def attachment_rows(bridge, slug, project_id, work_item_id, query=None):
    path = item(slug, project_id, work_item_id)
    # Preflight the exact work item even against a CE without our scoped overlay.
    await bridge.api(path, area="work")
    return await bridge.api(path + "attachments/", query, area="work")


async def attachment(bridge, slug, project_id, work_item_id, attachment_id):
    # CE detail GET is a 302 download, not JSON metadata. List supplies the
    # native metadata needed for reading and confirmation fingerprints.
    rows = await attachment_rows(bridge, slug, project_id, work_item_id, {"include_pending": "true"})
    if isinstance(rows, dict):
        rows = rows.get("results", [])
    value = next((row for row in rows if row["id"] == uuid(attachment_id)), None)
    if value is None:
        raise ToolError("Attachment not found")
    return value


def metadata(value, detail):
    if detail:
        return value
    result = compact(value)
    attributes = value.get("attributes", {})
    result.update(name=attributes.get("name", value.get("name")), mime_type=attributes.get("type"), size=value.get("size"),
                  is_uploaded=value.get("is_uploaded"))
    if value.get("video_review") is not None:
        result["video_review"] = value["video_review"]
    return result


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def list_work_item_attachments(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                         limit: Limit = 50, cursor: Cursor = None, detail: bool = False,
                                         include_pending: bool = False) -> dict[str, Any]:
        """List uploaded attachments; include_pending=true also shows incomplete reservations with is_uploaded=false. Example: list_work_item_attachments(..., include_pending=True)."""
        query = {**params(limit, cursor), "include_pending": "true" if include_pending else "false"}
        result = collection(await attachment_rows(bridge, workspace_slug, project_id, work_item_id,
            query), limit, cursor, True)
        result["results"] = [metadata(row, detail) for row in result["results"]]
        return result

    @server.tool(annotations=READ, structured_output=True)
    async def get_work_item_attachment(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                       attachment_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read uploaded or pending attachment metadata, including is_uploaded. Example: get_work_item_attachment(..., attachment_id='uuid')."""
        return metadata(await attachment(bridge, workspace_slug, project_id, work_item_id, attachment_id), detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_attachment_upload(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                         name: Name, mime_type: Mime, size: Size) -> dict[str, Any]:
        """Reserve and return upload_data; project a matching Plane host to its public origin and preserve signed multipart fields. Other storage hosts stay unchanged. Transfer bytes, then complete_attachment_upload. Example: prepare_attachment_upload(..., name='creative.jpg', mime_type='image/jpeg', size=1024). Logged; no generic undo."""
        result = await logged(bridge, tool="prepare_attachment_upload", area="work", method="POST",
            path=item(workspace_slug, project_id, work_item_id) + "attachments/",
            payload={"name": name, "type": mime_type, "size": size}, full_result=True)
        value = result["result"]
        upload = value.get("upload_data")
        if isinstance(upload, dict) and isinstance(upload.get("url"), str):
            # Project the URL only: preserve the complete native signed fields.
            value["upload_data"] = {**upload, "url": project_public_upload_url(upload["url"])}
        return result

    @server.tool(annotations=SET, structured_output=True)
    async def complete_attachment_upload(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                          attachment_id: Id) -> dict[str, Any]:
        """After transferring bytes, mark the reservation uploaded. Example: complete_attachment_upload(..., attachment_id='uuid'). Logged; no generic undo."""
        bridge.check('work', 'write')
        current = metadata(await attachment(bridge, workspace_slug, project_id, work_item_id, attachment_id), False)
        return await logged(bridge, tool="complete_attachment_upload", area="work", method="PATCH",
            path=item(workspace_slug, project_id, work_item_id) + "attachments/" + uuid(attachment_id) + "/",
            payload={}, entity_id=uuid(attachment_id),
            summary=actions.summary('complete_attachment_upload', uuid(attachment_id), before=current))

    @server.tool(annotations=REMOVE, structured_output=True)
    async def delete_work_item_attachment(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                          attachment_id: Id, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Requires allow_delete consent. Preview deleting an uploaded file or pending reservation, then confirm with confirm_token; no native undo.
        Example: attachment_id="attachment-uuid"; repeat with the returned confirm_token after approval."""
        current = await attachment(bridge, workspace_slug, project_id, work_item_id, attachment_id)
        return await destructive(bridge, tool="delete_work_item_attachment", area="work", current=current, confirm_token=confirm_token,
            path=item(workspace_slug, project_id, work_item_id) + "attachments/" + uuid(attachment_id) + "/",
            preview_target=metadata(current, False))

    @server.tool(annotations=WRITE, structured_output=True)
    async def attach_work_item_file(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                                    file_url: FileUrl = None, content_base64: ContentBase64 = None,
                                    filename: Name | None = None, mime_type: Mime | None = None) -> dict[str, Any]:
        """Download a public HTTP(S) URL or decode base64, reserve, upload and complete a file in server. At most 5 MiB; downloads stop after 30s and reject private addresses/unsafe redirects. Example: attach_work_item_file(..., content_base64='SGVsbG8=', filename='hello.txt', mime_type='text/plain'); or file_url='https://cdn.example.org/creative.png'. Logged with undoable=false. Failed transfers remain visible via include_pending=true; use confirmed deletion to clean a reservation."""
        call = bridge.check("work", "write")
        path = item(workspace_slug, project_id, work_item_id) + "attachments/"
        await bridge.api(item(workspace_slug, project_id, work_item_id), area="work")
        data, filename, mime_type = await file_content(file_url, content_base64, filename, mime_type)
        action_id = actions.begin(call, tool="attach_work_item_file", area="work",
            summary=f"Attach {filename} to {uuid(work_item_id)}", entity_id=uuid(work_item_id))
        asset_id = None
        try:
            reserved = await bridge.api(path, area="work", access="write", method="POST",
                json={"name": filename, "type": mime_type, "size": len(data)})
            asset_id = uuid(reserved["asset_id"])
            actions.finish(action_id, status="pending", entity_id=asset_id)
            upload = reserved.get("upload_data")
            if not isinstance(upload, dict) or not isinstance(upload.get("url"), str):
                raise ToolError("Plane did not return upload_data")
            await upload_to_s3(upload, data, filename, mime_type)
            await bridge.api(path + asset_id + "/", area="work", access="write", method="PATCH", json={})
        except (ToolError, httpx.HTTPError, TimeoutError) as exc:
            # Network/5xx outcomes are uncertain; do not blindly retry a mutation.
            status = "pending" if isinstance(exc, (httpx.HTTPError, TimeoutError)) or isinstance(exc, PlaneError) and exc.status_code not in actions.REJECTED_STATUSES else "failed"
            actions.finish(action_id, status=status, entity_id=asset_id, error=exc)
            recovery = f" Reservation {asset_id}: list include_pending=true before completing or deleting it." if asset_id else " Inspect pending reservations before repeating."
            message = str(exc) if isinstance(exc, ToolError) else "Upload outcome is uncertain; do not repeat automatically."
            raise ToolError(message + recovery) from exc
        actions.finish(action_id, entity_id=asset_id)
        return {"result": {"id": asset_id, "name": filename, "mime_type": mime_type,
                           "size": len(data), "is_uploaded": True}, "action_id": action_id, "undoable": False}
