"""Upload a final MP4 from the Mac and review its exact immutable version."""
from typing import Annotated, Any, Literal
from pydantic import BeforeValidator, Field
from plane_mcp import confirm
from plane_mcp.mcp_server import READ, WRITE, SET
from plane_mcp.tools._common import Slug, Id, item, uuid
from plane_mcp.tools._m2 import ConfirmToken, logged
from plane_mcp.tools._attachment_transfer import project_public_upload_url

MAX_BYTES = 95_000_000
TOO_LARGE = 'El vídeo supera 95 MB: comprímelo y vuelve a subirlo'


def video_size(value):
    if type(value) is int and value > MAX_BYTES:
        raise ValueError(TOO_LARGE)
    return value


VideoSize = Annotated[int, Field(strict=True, ge=1, le=MAX_BYTES), BeforeValidator(video_size)]
Sha256 = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Revision = Annotated[str, Field(min_length=1, max_length=80)]
Reason = Annotated[str, Field(max_length=4000)]
Policy = Literal['work-item-video-source.v1']


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def get_work_item_video_source(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        video_asset_id: Id) -> dict[str, Any]:
        """Read the exact MP4/project/datos.json bundle, hashes, native offer/legal anchors, closed upload/form schemas and review permissions. Work read consent only. No bytes, download URL, write or rendering. The native attachment download remains authorized outside chat. Read this before preparing or deciding a source-aware video; declarations are structurally checked, not rendered."""
        bridge.check('work', 'read')
        return await bridge.api(item(workspace_slug, project_id, work_item_id) +
            'video-review/' + uuid(video_asset_id) + '/source/', area='work')

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_work_item_video_source_upload(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        video_asset_id: Id, kind: Literal['project', 'data'], request_id: Id,
        name: Annotated[str, Field(min_length=1, max_length=160)], size_bytes: VideoSize,
        sha256: Sha256, mime_type: Literal['application/zip', 'application/json']) -> dict[str, Any]:
        """Reserve one source companion of an unfinished MP4 owned by this person: project .zip/application/zip <=95,000,000 bytes, or datos.json/application/json <=262,144. Returns a 300s signed multipart POST for exactly one reserved object; exact size/SHA verified on submission. Transfer directly from the Mac with all signed fields, never through chat. ZIP paths/types/expansion are validated without execution or extraction. Work write; logged, idempotent request_id, no generic undo. Then submit_work_item_video_for_review with policy=work-item-video-source.v1 and both companion IDs."""
        from mcp.server.mcpserver.exceptions import ToolError
        bridge.check('work', 'write')
        if mime_type != {'project': 'application/zip', 'data': 'application/json'}[kind] or (kind == 'data' and (name != 'datos.json' or size_bytes > 262_144)):
            raise ToolError('Invalid source MIME, name or size for kind')
        result = await logged(bridge, tool='prepare_work_item_video_source_upload', area='work', method='POST',
            path=item(workspace_slug, project_id, work_item_id) + 'video-review/' + uuid(video_asset_id) +
                '/source/uploads/?policy=work-item-video-source.v1',
            payload=dict(kind=kind, request_id=uuid(request_id), name=name, size_bytes=size_bytes,
                sha256=sha256, mime_type=mime_type), full_result=True)
        result['result']['upload']['url'] = project_public_upload_url(result['result']['upload']['url'])
        return result

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_work_item_video_upload(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        request_id: Id, name: Annotated[str, Field(min_length=1, max_length=160)],
        size_bytes: VideoSize, sha256: Sha256,
        mime_type: Literal['video/mp4'] = 'video/mp4') -> dict[str, Any]:
        """Reserve an MP4 (1–95,000,000 bytes) with a signed multipart POST lasting 300s. Transfer directly from the Mac using upload.url and every upload.fields entry; bytes never cross chat. Compute SHA-256 locally. Then submit_work_item_video_for_review; to deliver editable source, reserve project and datos.json with prepare_work_item_video_source_upload and submit with policy=work-item-video-source.v1 and both source IDs. generic complete_attachment_upload cannot finalize this reservation. Same request_id and inputs renew an unfinished upload, never duplicate it. Work write consent; logged, no generic undo."""
        from mcp.server.mcpserver.exceptions import ToolError
        if size_bytes > MAX_BYTES:
            raise ToolError(TOO_LARGE)
        result = await logged(bridge, tool='prepare_work_item_video_upload', area='work', method='POST',
            path=item(workspace_slug, project_id, work_item_id) + 'video-review/uploads/',
            payload=dict(request_id=uuid(request_id), name=name, size_bytes=size_bytes, sha256=sha256,
                         mime_type=mime_type), full_result=True)
        value = result['result']
        value['upload']['url'] = project_public_upload_url(value['upload']['url'])
        return result

    @server.tool(annotations=WRITE, structured_output=True)
    async def submit_work_item_video_for_review(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        asset_id: Id, request_id: Id, expected_issue_revision: Revision,
        expected_current_video_asset_id: Id | None, reviewer_id: Id | None = None,
        confirm_token: ConfirmToken = None, policy: Policy | None = None,
        source_project_asset_id: Id | None = None, source_data_asset_id: Id | None = None) -> dict[str, Any]:
        """Preview sending the uploaded MP4 for independent review; repeat with confirm_token only after the person's confirmation. Read get_work_item(..., detail=true) for updated_at and get/list_work_item_attachments for the current video_review and version. expected_current_video_asset_id is null for the first video, otherwise the current reviewed asset. reviewer_id defaults to the project's configured reviewer, who must differ from the uploader. Plane verifies MP4, exact size/SHA-256 and freezes custody before exposing the attachment. Never approves itself or starts rendering; edits require a new upload. request_id makes server retries idempotent. Use policy=work-item-video-source.v1 with both source IDs for a source-aware review. Work write consent; logged, no generic undo."""
        bridge.check('work', 'write')
        root = item(workspace_slug, project_id, work_item_id) + 'video-review/'
        from mcp.server.mcpserver.exceptions import ToolError
        if bool(policy) != bool(source_project_asset_id and source_data_asset_id) or (not policy and (source_project_asset_id or source_data_asset_id)):
            raise ToolError('Source policy requires both project and datos.json assets')
        suffix = '?policy=' + policy if policy else ''
        current = await bridge.api(root + (uuid(asset_id) + '/' if policy else '') + suffix, area='work')
        body = dict(asset_id=uuid(asset_id), request_id=uuid(request_id),
            expected_issue_revision=expected_issue_revision, expected_current_video_asset_id=expected_current_video_asset_id)
        if reviewer_id is not None:
            body['reviewer_id'] = uuid(reviewer_id)
        if policy:
            body.update(source_project_asset_id=uuid(source_project_asset_id), source_data_asset_id=uuid(source_data_asset_id))
            assets = current.get('source', {}).get('assets', {})
            if any(assets.get(kind, {}).get('asset_id') != body[key] for kind, key in (
                    ('project', 'source_project_asset_id'), ('data', 'source_data_asset_id'))):
                raise ToolError('Read the currently prepared source assets before confirming their exact IDs and hashes')
        async def apply():
            return await logged(bridge, tool='submit_work_item_video_for_review', area='work', method='POST',
                path=root + 'submit/' + suffix, payload=body, full_result=True)
        return await bridge.structural('submit_work_item_video_for_review', {'path': root + suffix, 'body': body}, confirm_token,
            area='work', access='write', state=confirm.state_of(current), apply=apply,
            preview={'operation': 'submit_work_item_video_for_review', 'submission': body,
                     'default_reviewer': current.get('default_reviewer'), 'approval_required': True, 'undoable': False,
                     **({'video_source': current.get('source'), 'offer': current.get('form', {}).get('offer')} if policy else {})})

    @server.tool(annotations=SET, structured_output=True)
    async def decide_work_item_video_review(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        asset_id: Id, request_id: Id, expected_review_version: Annotated[int, Field(strict=True, ge=1)],
        expected_issue_revision: Revision, artifact_sha256: Sha256,
        decision: Literal['approve', 'request_changes'], reason: Reason = '',
        confirm_token: ConfirmToken = None, policy: Policy | None = None,
        source_manifest_sha256: Sha256 | None = None) -> dict[str, Any]:
        """Preview approving the exact MP4 or requesting changes. Read get_work_item_attachment's video_review first. Only its assigned reviewer, different from author and still authorized, may decide; reason is required for request_changes. Confirm the preview with confirm_token. Newer uploads invalidate older decisions; previous approvals never carry forward. State and comments in Plane record this exact file, without changing the campaign's general state or publishing. request_id reconciles identical server retries. For a bundled video use policy=work-item-video-source.v1 and its source_manifest_sha256; a legacy decision cannot bypass the bundle. Work write consent; logged, no generic undo."""
        from mcp.server.mcpserver.exceptions import ToolError
        if decision == 'request_changes' and not reason.strip():
            raise ToolError('A reason is required to request changes')
        bridge.check('work', 'write')
        if bool(policy) != bool(source_manifest_sha256):
            raise ToolError('Source policy requires source_manifest_sha256')
        path = item(workspace_slug, project_id, work_item_id) + 'video-review/' + uuid(asset_id) + '/'
        suffix = '?policy=' + policy if policy else ''
        current = await bridge.api(path + suffix, area='work')
        body = dict(request_id=uuid(request_id), expected_review_version=expected_review_version,
            expected_issue_revision=expected_issue_revision, artifact_sha256=artifact_sha256, decision=decision, reason=reason)
        if policy:
            if not (current.get('video_review') or {}).get('permissions', {}).get('can_decide'):
                raise ToolError('The native reviewer cannot decide this bundle')
            body['source_manifest_sha256'] = source_manifest_sha256
        async def apply():
            return await logged(bridge, tool='decide_work_item_video_review', area='work', method='POST',
                path=path + 'decide/' + suffix, payload=body, full_result=True)
        return await bridge.structural('decide_work_item_video_review', {'path': path + suffix, 'body': body}, confirm_token,
            area='work', access='write', state=confirm.state_of(current), apply=apply,
            preview={'operation': 'decide_work_item_video_review', 'video_review': current.get('video_review'),
                     'decision': decision, 'reason': reason, 'undoable': False,
                     **({'video_source': current.get('source')} if policy else {})})
