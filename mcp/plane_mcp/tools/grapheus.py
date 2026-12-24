"""Grapheus tools preserve the caller's native project/item authority."""
from typing import Annotated, Any, Literal
from urllib.parse import quote

from pydantic import Field
from plane_mcp.tools._grapheus_envelopes import TracerBody, BriefingBody, BriefingCommand, ProposalBody, InspectionSubject, payload
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, WRITE, SET
from plane_mcp.tools._common import Slug, Id, Ids, Data, Limit, uuid
from plane_mcp.tools._m3 import Cursor, grapheus, compact, query, read, write, app_api
from plane_mcp.tools._grapheus_external import Candidate, Sha256
from plane_mcp.tools._m2 import ConfirmToken

Sequence = Annotated[int, Field(ge=0)]
BeforeRevision = Annotated[int | None, Field(ge=1)]
Format = Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$")]
LIBRARY_FILTERS = {"q", "tag", "kind", "client_ref", "brand_ref", "status", "diagnostics", "editability"}
CONTROL_FILTERS = {"project_id", "actor_id", "assignee_id", "status", "has_error", "q", "created_after", "created_before",
                   "campaign_phase", "legacy_phase_status", "attention_only"}


def execution_action(slug, execution_id, suffix, project_id=None, work_item_id=None):
    if bool(project_id) != bool(work_item_id):
        raise ToolError("Supply both project_id and work_item_id, or neither for workspace control")
    return grapheus(slug, project_id, work_item_id) + "executions/" + uuid(execution_id) + "/" + suffix


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def suggest_resources(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read grapheus.suggest-resources.v1: at most three suggested vehicle photos from this person's approved accessible kit in this project. Requires work:read AND grapheus:read and native member/admin piece and library access; no global Analysis permission. GET only: never queues, pays, retries inference, selects a resource or changes the briefing. Shadow returns only authorized identity, state, coverage and closed reason codes, never suggestions, rankings, probabilities or why. Visible why uses a closed code vocabulary; probability is relative, never absolute confidence. No bytes, URLs or free provider text. A suggestion only navigates/highlights the existing native picker; the person selects manually."""
        bridge.check('work', 'read')
        bridge.check('grapheus', 'read')
        from plane_mcp.tools._common import project
        path = project(workspace_slug, project_id) + 'work-items/' + uuid(work_item_id) + '/resource-suggestions/'
        return await app_api(bridge, path, area='grapheus')

    @server.tool(annotations=READ, structured_output=True)
    async def inspect_creative(workspace_slug: Slug, project_id: Id, work_item_id: Id,
                               subject: InspectionSubject) -> dict[str, Any]:
        """Read automatic suggestions for one exact native candidate, attachment or video version (grapheus.inspect-creative.v1). Requires work:read AND grapheus:read and native piece visibility; no global Analysis permission. GET only: never queues work, invokes Jev, retries inference, approves or blocks a human decision. In shadow returns only state, coverage and a closed reason inside the authorized identity envelope, with no findings. No bytes, URLs or raw ad text. Video is uninspected in v1. An empty warning list never means OK."""
        bridge.check('work', 'read')
        bridge.check('grapheus', 'read')
        from plane_mcp.tools._common import project
        path = project(workspace_slug, project_id) + 'work-items/' + uuid(work_item_id) + '/creative-inspection/'
        return await app_api(bridge, path, {k: v for k, v in payload(subject).items() if v is not None}, area='grapheus')

    @server.tool(annotations=READ, structured_output=True)
    async def get_piece_guide(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        policy: Literal['work-item-video-source.v1'] | None = None) -> dict[str, Any]:
        """Read grapheus.piece-guide.v1: deliverables, offer/legal, Pasos, candidate/review/formats/delivery, blockers and next_step {tool, arguments, por_qué, kind, requires_person_confirmation} from the closed next-step.v2 vocabulary. next_step es una sugerencia; la escritura solo tras confirmación explícita y con su preview. Read the blocker's read/video.read before acting. Write hints carry identifiers only: collect the tool's remaining required arguments and consent separately; never execute a hint as a complete call. Supports static ads and the native video itinerary: prepare MP4 and editable project/datos.json, submit the exact bundle with work-item-video-source.v1, then independent human review. MP4-only approval never completes the bundle. With policy=work-item-video-source.v1 preserves the optional grapheus.piece-guide.video-source.v1 wrapper. Web is only a persisted distribution channel (piece.platforms) of a static VN/VO ad; a video on web stays video, not an HTML site or landing. Static offers require editable SVG; expired/unknown validity blocks. Suggested level 0/1/2 never executes or approves anything. Both work:read and grapheus:read and native piece visibility apply. GET only: no writes, AI, bytes or URLs."""
        bridge.check('work', 'read')
        bridge.check('grapheus', 'read')
        return await app_api(bridge, grapheus(workspace_slug, project_id, work_item_id) + 'piece-guide/',
            **({'params': {'policy': policy}} if policy else {}), area='grapheus')

    @server.tool(annotations=READ, structured_output=True)
    async def check_grapheus_candidate(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: Candidate) -> dict[str, Any]:
        """Check an uploaded external SVG without saving a candidate or approving it. Collects independent QA failures (up to 64) with exact server geometry, element_id, line/column and pixel region (null when unmeasurable). Unsafe or missing input can block later checks; correct it and check again. Submit still stops at the first failure. Retry 503 external_master_busy after waiting. References approved kit versions only; no SVG bytes in chat. Human actor must be the authenticated person. QA is never human approval."""
        value = await app_api(bridge, grapheus(workspace_slug, project_id, work_item_id) + 'external-masters/check/',
            area='grapheus', method='POST', json=body, read_only_post=True)
        return value

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_grapheus_external_master_upload(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        request_id: Id, name: Annotated[str, Field(min_length=1, max_length=160)],
        size_bytes: Annotated[int, Field(strict=True, ge=1, le=1000000)], sha256: Sha256) -> dict[str, Any]:
        """Reserve a signed original SVG upload (at most 1 MB, 300 seconds; the server-resolved document may reach 4 MB). Transfer the file from the designer's machine using upload.url and upload.fields, then check_grapheus_candidate. Never send SVG bytes through chat. This reserves a file, not an approved master."""
        from plane_mcp.tools._m2 import logged
        from plane_mcp.tools._attachment_transfer import project_public_upload_url
        result = await logged(bridge, tool='prepare_grapheus_external_master_upload', area='grapheus', method='POST',
            path=grapheus(workspace_slug, project_id, work_item_id) + 'external-masters/uploads/',
            payload=dict(request_id=uuid(request_id), name=name, mime='image/svg+xml', size_bytes=size_bytes, sha256=sha256),
            full_result=True)
        value = result['result']
        value['upload']['url'] = project_public_upload_url(value['upload']['url'])
        return result

    @server.tool(annotations=WRITE, structured_output=True)
    async def submit_grapheus_external_master(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        body: Candidate, request_id: Id, expected_revision: Annotated[str, Field(min_length=1, max_length=100)],
        confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Preview creating an external master candidate with provenance; repeat identical arguments with confirm_token after the person's confirmation. Requires Grapheus write consent. expected_revision is the pack's issue_revision. The resulting candidate always awaits the existing human review and is never automatically approved. request_id makes Plane retries idempotent; no generic undo."""
        from plane_mcp import confirm
        bridge.check('grapheus', 'write')
        current = await app_api(bridge, grapheus(workspace_slug, project_id, work_item_id) + 'briefing/', area='grapheus')
        if current['issue_revision'] != expected_revision:
            raise ToolError('Piece changed. Read a fresh campaign pack before submitting.')
        path = grapheus(workspace_slug, project_id, work_item_id) + 'external-masters/submit/'
        payload = {**body, 'request_id': uuid(request_id), 'expected_revision': expected_revision, 'confirmed': True}
        async def apply():
            return await write(bridge, path, tool='submit_grapheus_external_master', area='grapheus', body=payload)
        return await bridge.structural('submit_grapheus_external_master', {'path': path, 'body': payload}, confirm_token,
            area='grapheus', access='write', state=confirm.state_of(current),
            preview={'operation': 'submit_grapheus_external_master', 'candidate': body,
                'approval_required': True, 'undoable': False}, apply=apply)

    @server.tool(annotations=READ, structured_output=True)
    async def download_grapheus_resource(workspace_slug: Slug, project_id: Id, version_id: Id) -> dict[str, Any]:
        """Get a signed URL for a kit resource original, valid for 120 seconds. Download directly on the designer's machine; bytes never cross the chat. Current project permission is checked both now and when downloading. Request a new URL after expiry."""
        from plane_mcp.config import get_settings
        from plane_mcp.tools._grapheus_external import download_reference
        value = await app_api(bridge, grapheus(workspace_slug, project_id) + 'resources/' + uuid(version_id) + '/download-url/', area='grapheus')
        return download_reference(value, workspace_slug, uuid(project_id), uuid(version_id), get_settings().plane_public_url)

    @server.tool(annotations=READ, structured_output=True)
    async def download_grapheus_resource_kit(workspace_slug: Slug, project_id: Id, version_id: Id) -> dict[str, Any]:
        """Download an explicitly approved kit version on the person's Mac: complete SHA-256/size/MIME manifest and Plane URLs valid for 120 seconds, never file bytes in chat. Restricted fonts remain server_only; install_local is required for local installation. grapheus:read and native project permissions apply, and token consent is checked again on redemption. Issuance and transfer are audited per person; 6 manifests/min, 120 files/min and a shared configurable 5 GB/day budget. Request a new manifest after expiry. No generation or automatic installation."""
        from plane_mcp.config import get_settings
        from plane_mcp.tools._grapheus_external import kit_download_reference
        value = await app_api(bridge, grapheus(workspace_slug, project_id) + 'resource-kits/' + uuid(version_id) + '/download-manifest/', area='grapheus')
        return kit_download_reference(value, workspace_slug, uuid(project_id), uuid(version_id), get_settings().plane_public_url)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_campaign_pack(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read briefing/state, selected dealer kit/resources/fonts, static formats/safe areas and the exact offer in one call. warnings requires review when legal is neither generado nor aportado, or checks or doubts exist. offer_ref pins the offer revision. At most 64 KiB; oversized sections have references, never shortened literals. Execute briefing_read, kit_read or each resources_read tool/arguments with detail=true to recover omitted sections. Both Grapheus and work read consent and project permission apply. No bytes or invented kit selection."""
        from plane_mcp.tools.offers import read_offer_for_pieces
        from plane_mcp.tools._grapheus_pack import with_offer
        bridge.check('grapheus', 'read')
        bridge.check('work', 'read')
        value = await app_api(bridge, grapheus(workspace_slug, project_id, work_item_id) + 'campaign-pack/', area='grapheus')
        offer = await read_offer_for_pieces(bridge, workspace_slug, project_id, work_item_id)
        return with_offer(value, offer, uuid(work_item_id), dict(workspace_slug=workspace_slug,
            project_id=uuid(project_id), work_item_id=uuid(work_item_id)))

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_latest_execution(workspace_slug: Slug, project_id: Id, work_item_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read the work item's latest legacy/HTTP execution, campaign phase, permissions and artifact receipts."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "executions/latest/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_execution(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one legacy execution's master decisions, corrections and format branches."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "executions/" + uuid(execution_id) + "/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_http_execution(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, package: bool = False, detail: bool = False) -> dict[str, Any]:
        """Read an HTTP tracer or frozen package execution with artifact metadata, never bytes."""
        kind = "http-packages/" if package else "http-tracer/"
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + kind + uuid(execution_id) + "/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_deliveries(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, detail: bool = False) -> dict[str, Any]:
        """List an HTTP execution's deliveries and their immutable package receipts."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/deliveries/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_delivery(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, package_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read one delivery's status, package and artifact metadata."""
        path = grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/deliveries/" + uuid(package_id) + "/"
        return await read(bridge, path, area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_artifact_reference(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, asset_id: Id, package_id: Id | None = None, package: bool = False) -> dict[str, Any]:
        """Resolve an authorized artifact receipt and download link. Open url in a browser signed in to Plane; download_path is the technical API-key path. Example: execution_id="<execution UUID>", asset_id="<asset UUID>", package=true for a frozen package. Returns metadata and links, never image/PDF/SVG bytes."""
        kind = "http-packages/" if package else "http-tracer/"
        if package and package_id is not None:
            raise ToolError("package_id identifies a delivery; do not combine it with package=true")
        path = grapheus(workspace_slug, project_id, work_item_id) + kind + uuid(execution_id) + "/"
        if package_id:
            path += "deliveries/" + uuid(package_id) + "/"
        value = await app_api(bridge, path, area="grapheus")
        # Delivery envelopes nest the frozen manifest; HTTP projections expose artifacts.
        def receipt(entry):
            if isinstance(entry, dict):
                if entry.get("asset_id") == uuid(asset_id):
                    return entry
                for child in entry.values():
                    found = receipt(child)
                    if found is not None:
                        return found
            elif isinstance(entry, list):
                for child in entry:
                    found = receipt(child)
                    if found is not None:
                        return found
            return None
        found = receipt(value)
        if found is None:
            raise ToolError("Artifact is not present in this authorized receipt")
        from plane_mcp.config import get_settings
        download_path = path + "artifacts/" + uuid(asset_id) + "/"
        # The API-key route is not usable by the person's browser session. Build
        # its session equivalent from the authorized scope, never a receipt URL.
        url = get_settings().plane_public_url.rstrip("/") + download_path.replace("/api/v1/", "/api/", 1)
        return compact({"artifact": found, "download_path": download_path}) | {"url": url}

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_briefing(workspace_slug: Slug, project_id: Id, work_item_id: Id, context: bool = False, before_revision: BeforeRevision = None, detail: bool = False) -> dict[str, Any]:
        """Read the current briefing, source revision and workflow phase; context=true also reads bounded context history."""
        if before_revision is not None and not context:
            raise ToolError("before_revision requires context=true")
        params = {"view": "context", **({"before_revision": before_revision} if before_revision is not None else {})} if context else None
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "briefing/", area="grapheus", params=params, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_conversation(workspace_slug: Slug, project_id: Id, work_item_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read the piece's conversation state, active turn and runner. This lookup may idempotently open its free binding."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_messages(workspace_slug: Slug, project_id: Id, work_item_id: Id, after: Sequence = 0, limit: Limit = 50, detail: bool = False) -> dict[str, Any]:
        """Read at most fifty messages after a sequence. Continue from the last returned message; truncated_fields marks shortened text."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/messages/", area="grapheus", params={"after": after, "limit": limit}, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_events(workspace_slug: Slug, project_id: Id, work_item_id: Id, after: Sequence = 0, detail: bool = False) -> dict[str, Any]:
        """Read conversation events after a sequence. If truncated, continue from the last returned event's sequence."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/events/", area="grapheus", params={"after": after}, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_context_updates(workspace_slug: Slug, project_id: Id, work_item_id: Id, revision_ids: Ids | None = None, detail: bool = False) -> dict[str, Any]:
        """Read the conversation's durable context updates, optionally selecting revision UUIDs."""
        params = {"revisions": ",".join(uuid(value) for value in revision_ids)} if revision_ids else None
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/context-updates/", area="grapheus", params=params, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_resources(workspace_slug: Slug, project_id: Id, filters: Data | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read the authorized project library. Filters: q, tag, kind, client_ref, brand_ref, status, diagnostics and editability."""
        return await read(bridge, grapheus(workspace_slug, project_id) + "resources/", area="grapheus", params=query(filters, LIBRARY_FILTERS, limit=limit, cursor=cursor), detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_resource(workspace_slug: Slug, project_id: Id, version_id: Id, detail: bool = False, tagging: bool = False, vehicle_reference: bool = False) -> dict[str, Any]:
        """Read a resource version's metadata, never its original bytes. tagging=true adds draft suggestions, evidence and CAS anchors. vehicle_reference=true adds the typed human declaration/history and K3 name suggestion, without paying, enqueueing or confirming anything. Use download_grapheus_resource for an audited URL subject to export policy. Example: version_id="<resource version UUID>", detail=true for native metadata."""
        path = grapheus(workspace_slug, project_id) + "resources/" + uuid(version_id) + "/"
        value = await app_api(bridge, path, area="grapheus")
        if vehicle_reference:
            from plane_mcp.tools._grapheus_vehicle_reference import checked
            block = await app_api(bridge, grapheus(workspace_slug, project_id) + 'vehicle-references/' + uuid(version_id) + '/', area='grapheus')
            value = {**value, 'vehicle_reference': checked(block, uuid(version_id), value.get('resource', {}).get('sha256'))}
        if tagging:
            value = {**value, 'tagging': await app_api(bridge, path + 'tagging/', area='grapheus')}
            return value  # Keep evidence, CAS anchors and uncertainty intact.
        return value if vehicle_reference else compact(value, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_resource_inspection(workspace_slug: Slug, project_id: Id, version_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read a resource's editability inspection, technical policy and provenance."""
        return await read(bridge, grapheus(workspace_slug, project_id) + "resources/" + uuid(version_id) + "/inspection/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_resource_kits(workspace_slug: Slug, project_id: Id, filters: Data | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List authorized project kits with bounded library filters and pagination."""
        return await read(bridge, grapheus(workspace_slug, project_id) + "resource-kits/", area="grapheus", params=query(filters, {"q", "client_ref", "brand_ref", "status"}, limit=limit, cursor=cursor), detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_resource_kit(workspace_slug: Slug, project_id: Id, version_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read an immutable project kit's metadata. detail=true returns all members (up to 80) with their exact literals, including when following campaign pack kit_read."""
        value = await app_api(bridge, grapheus(workspace_slug, project_id) + "resource-kits/" + uuid(version_id) + "/", area="grapheus")
        return value if detail else compact(value)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_resource_defaults(workspace_slug: Slug, project_id: Id, filters: Data | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """List the project's resource defaults and their provenance."""
        return await read(bridge, grapheus(workspace_slug, project_id) + "resource-defaults/", area="grapheus", params=query(filters, {"brand_ref"}, limit=limit, cursor=cursor), detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_resource_default(workspace_slug: Slug, project_id: Id, version_id: Id, resource_version_ids: Ids | None = None, resolve: bool = False, detail: bool = False) -> dict[str, Any]:
        """Read a default, or resolve its selection for explicit resource versions with resolve=true."""
        if resource_version_ids and not resolve:
            raise ToolError("resource_version_ids requires resolve=true")
        path = grapheus(workspace_slug, project_id) + "resource-defaults/" + uuid(version_id) + "/" + ("resolution/" if resolve else "")
        params = {"resource_version_ids": ",".join(uuid(value) for value in resource_version_ids)} if resource_version_ids else None
        return await read(bridge, path, area="grapheus", params=params, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_executions(workspace_slug: Slug, filters: Data | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False) -> dict[str, Any]:
        """Read the workspace control center; v1 shows only projects with current membership, including for workspace admins."""
        return await read(bridge, grapheus(workspace_slug) + "executions/", area="grapheus", params=query(filters, CONTROL_FILTERS, limit=limit, cursor=cursor), detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_workspace_execution(workspace_slug: Slug, execution_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read a control-center execution and its current capabilities under this person's project membership."""
        return await read(bridge, grapheus(workspace_slug) + "executions/" + uuid(execution_id) + "/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_grapheus_prompt_snapshots(workspace_slug: Slug, execution_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read sanitized prompt snapshots if Plane authorizes this reviewer. detail=true includes longer sanitized text."""
        return await read(bridge, grapheus(workspace_slug) + "executions/" + uuid(execution_id) + "/prompt-snapshots/", area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_corrections(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, detail: bool = False, policy: str | None = None) -> dict[str, Any]:
        """Read native correction anchors. Optional policy=grapheus.level1-retouch.v1 selects bounded N1, its capability and mandatory pixel region; on an N1 operation it also returns the before/after receipt. Omit policy for existing correction behavior."""
        suffix = '' if policy is None else '?policy=' + quote(policy, safe='')
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/corrections/" + suffix, area="grapheus", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_grapheus_formats(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read the current HTTP format proposals and their authorized artifact metadata."""
        return await read(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/formats/", area="grapheus", detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_grapheus_proposal(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: ProposalBody, detail: bool = False) -> dict[str, Any]:
        """Launch a legacy proposal. Required body: expected_revision (issue revision string), pipeline_version, provider, transition={"from":"Briefing","to":"Diseño"}, briefing={objective,audience,message,optional constraints}, briefing_hash (SHA-256 of sorted compact UTF-8 briefing JSON), asset_ids. library_entry_ids is required by native S3/image pipelines. Pipelines/providers: grapheus-s1.synthetic.v1 or grapheus-s3.context.synthetic.v1 use synthetic; grapheus-image.runtime.v1 uses openai. Native capability/source checks still apply. Recorded; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "prepare-proposal/", tool="prepare_grapheus_proposal", area="grapheus", body=payload(body), detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def start_grapheus_http_tracer(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: TracerBody, detail: bool = False) -> dict[str, Any]:
        """Launch the deterministic fixture tracer (not creative authoring). Body: expected_revision (full issue_revision string), fields={headline:1-36 chars, amount:1-18 chars, legal:1-100 chars}. No other fields. Example: body={"expected_revision":"2026-10-15T08:00:00.000000Z","fields":{"headline":"Offer","amount":"557 €","legal":"Terms apply"}}. Reuse the same revision/fields for an intentional replay; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/", tool="start_grapheus_http_tracer", area="grapheus", body=payload(body), detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def decide_grapheus_master(workspace_slug: Slug, execution_id: Id, body: Data, project_id: Id | None = None, work_item_id: Id | None = None, detail: bool = False) -> dict[str, Any]:
        """Decide a legacy master using workspace control by default. Supply project+work item only for the legacy item handler. HTTP proposal changes use submit_grapheus_correction, never request_changes. Independent-review and revision rules remain Plane's; this is not final package approval."""
        if body.get("decision") == "request_changes" or body.get("action") == "request_changes":
            raise ToolError("request_changes is retired. Use submit_grapheus_correction with project_id, work_item_id, execution_id and the current correction form body from GET .../http-tracer/{execution_id}/corrections/: fields for library proposals; comment_ids for saved annotations; instruction={text,region?} for supported agent proposals; or proposed_action_id with its frozen anchors. No phase was changed.")
        return await write(bridge, execution_action(workspace_slug, execution_id, "master-decision/", project_id, work_item_id), tool="decide_grapheus_master", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def correct_grapheus_master(workspace_slug: Slug, execution_id: Id, body: Data, project_id: Id | None = None, work_item_id: Id | None = None, detail: bool = False) -> dict[str, Any]:
        """Submit a versioned master correction. Default is workspace control; the optional project+item pair selects its legacy handler. Recorded; undo unavailable."""
        return await write(bridge, execution_action(workspace_slug, execution_id, "master-correction/", project_id, work_item_id), tool="correct_grapheus_master", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def retry_grapheus_format(workspace_slug: Slug, execution_id: Id, format_name: Format, body: Data, project_id: Id | None = None, work_item_id: Id | None = None, detail: bool = False) -> dict[str, Any]:
        """Retry a failed format with the UI's expected status/revision. Default is workspace control; optional project+item selects legacy. Recorded; undo unavailable."""
        suffix = "branches/" + quote(format_name, safe="") + "/retry/"
        return await write(bridge, execution_action(workspace_slug, execution_id, suffix, project_id, work_item_id), tool="retry_grapheus_format", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def submit_grapheus_correction(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, body: Data, detail: bool = False, policy: str | None = None) -> dict[str, Any]:
        """Request changes and queue their generation in one HTTP proposal correction. Read GET .../http-tracer/{execution_id}/corrections/ first; use its revision/source anchors, request_id and confirmed=true. Choose exactly one: fields for library proposals, comment_ids for saved authoring/agent annotations, or instruction={text, optional region={x,y,width,height}} for agent proposals when instruction_supported=true. Instruction text is literal, 1-4000 code points; region uses SVG pixels inside the base canvas. For bounded N1, pass policy=grapheus.level1-retouch.v1 on both reads and writes: instruction.region is mandatory, and operation_id identifies its before/after receipt. For a conversation action use proposed_action_id and its original anchors instead; never rebase it onto current revisions. Plane retains CAS, limit 2 and canonical provenance; a new candidate requires human review. Recorded; undo unavailable."""
        suffix = '' if policy is None else '?policy=' + quote(policy, safe='')
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/corrections/" + suffix, tool="submit_grapheus_correction", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def submit_grapheus_formats(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, body: Data, detail: bool = False) -> dict[str, Any]:
        """Submit requested formats under the current proposal revision, preserving the UI's policy and source checks. Recorded; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/formats/", tool="submit_grapheus_formats", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def save_grapheus_briefing(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: BriefingBody, detail: bool = False) -> dict[str, Any]:
        """Save a briefing. Required body: request_id (new UUID), expected_revision (briefing integer revision, 0 for initial save), expected_issue_revision (full issue_revision string from get_grapheus_briefing), resource_version_id (UUID or null), format, briefing_text, confirmed_fields (text map), attachment_ids (UUID list, empty allowed). offer_price_mapping binds slots to explicit data.* or calculations.derived.* sources and integer/decimals/money presentation; precio_prefijo/sufijo/unidad use {literal: text}. Read offer_price_binding.values on the returned briefing, then confirm those exact literals. The template version metadata supplies the default map; this option explicitly overrides it ({} requests manual price review). Without any map, design continues with offer_price_unverified in review and campaign pack. A nonempty map is bound to this template version; missing sources or changed prices block design. Other optional library/B1a fields are advertised in the schema. Native readiness/source checks apply. Recorded; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "briefing/", tool="save_grapheus_briefing", area="grapheus", body=payload(body), detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def command_grapheus_briefing(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: BriefingCommand, detail: bool = False) -> dict[str, Any]:
        """Issue a briefing workflow command. Required body: request_id (new UUID), expected_revision (current briefing integer revision >=1), action=ready_for_design or return_to_briefing. Example: body={"request_id":"11111111-1111-4111-8111-111111111111","expected_revision":1,"action":"ready_for_design"}. Native readiness/source checks apply; final package approval remains human-only."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "briefing/commands/", tool="command_grapheus_briefing", area="grapheus", body=payload(body), detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def send_grapheus_message(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: Data, detail: bool = False) -> dict[str, Any]:
        """Send a conversation message: idempotency_key, intent, text, optional expected_turn_id/context_revision_id. Recorded; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/messages/", tool="send_grapheus_message", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def command_grapheus_conversation(workspace_slug: Slug, project_id: Id, work_item_id: Id, body: Data, detail: bool = False) -> dict[str, Any]:
        """Run an existing conversation command using action, idempotency_key and the required turn_id. Recorded; undo unavailable."""
        return await write(bridge, grapheus(workspace_slug, project_id, work_item_id) + "conversation/commands/", tool="command_grapheus_conversation", area="grapheus", body=body, detail=detail)

    @server.tool(annotations=WRITE, structured_output=True)
    async def cancel_grapheus_delivery(workspace_slug: Slug, project_id: Id, work_item_id: Id, execution_id: Id, package_id: Id, body: Data, detail: bool = False) -> dict[str, Any]:
        """Cancel a delivery with its current revision and the UI's cancellation envelope. Native policy applies; final approval is excluded. Recorded; undo unavailable."""
        path = grapheus(workspace_slug, project_id, work_item_id) + "http-tracer/" + uuid(execution_id) + "/deliveries/" + uuid(package_id) + "/cancel/"
        return await write(bridge, path, tool="cancel_grapheus_delivery", area="grapheus", body=body, detail=detail)
