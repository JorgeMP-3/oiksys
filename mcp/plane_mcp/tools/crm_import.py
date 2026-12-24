"""Manual CRM captures with the person's native Analysis authority."""
from plane_mcp import permissions
from datetime import datetime
from typing import Any
from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Id, Slug, uuid
from plane_mcp.tools._crm_mapping_schema import Confirmation
from plane_mcp.tools._crm_import_schema import Source, Coverage, Mapping, Rows, Attribution, Flag, body
from plane_mcp.tools._crm_import import apply_import
from plane_mcp.tools._m3 import analysis


def register(server, bridge):
    # Analysis signs the preview without persisting it; the guard still requires crm:editar.
    @server.tool(structured_output=True, annotations=READ)
    async def preview_crm_import(workspace_slug: Slug, project_id: Id, request_id: Id,
            source: Source, observed_at: datetime, coverage: Coverage, mapping: Mapping, rows: Rows,
            attribution_index: Attribution | None = None, capture_complete: Flag = False) -> dict[str, Any]:
        """Validate and count a manual CRM capture without writing. Requires analysis write consent and explicit native crm_edit. rows are ordered worker RAW_FIELDS only, no names/contact details; 0..1000 rows and <=1 MiB. Native privacy findings return counts without a usable token: mask locally and preview again. capture_complete defaults false; every fragment of a split capture MUST remain false. Only a whole cohort captured in this single import may set true. Show the full native impact, coverage and source_has_worker warning to the person; a newer worker capture can supersede it. Obtain approval before apply_crm_import with identical arguments and the five-minute confirm_token. request_id is a stable UUID also used as external_batch_id; reuse it on retry. Example: source={'provider':'walcu','external_source_id':'manual-demo','timezone_name':'Europe/Madrid'}."""
        value = body(uuid(request_id), source, observed_at, coverage, mapping, rows, attribution_index, capture_complete)
        return await bridge.api(analysis(workspace_slug, project_id) + 'crm/imports/preview/',
            area=permissions.crm_area(), access='write', method='POST', json=value)

    @server.tool(structured_output=True, annotations=SET)
    async def apply_crm_import(workspace_slug: Slug, project_id: Id, request_id: Id,
            source: Source, observed_at: datetime, coverage: Coverage, mapping: Mapping, rows: Rows,
            confirm_token: Confirmation, attribution_index: Attribution | None = None,
            capture_complete: Flag = False) -> dict[str, Any]:
        """Publish exactly the person's approved manual CRM preview. Repeat all preview arguments and its confirm_token; never invent a token. Native publication rechecks consent, crm_edit, identity, credential, payload, impact and generations. Keeps data_origin=crm with mcp_manual provenance, dedupes robust external lead IDs and preserves newer observations. A lost/uncertain response requires explicit retry with the SAME UUID, rows and token; it returns the same action_id after native reconciliation. No automatic POST retries. Undo_change(action_id) previews withdrawal; obtain approval then repeat with its undo token. Undo conflicts after a later worker capture/edit or unavailable retained history; it never overwrites those changes. Example: confirm_token='<approved native preview token>'."""
        value = body(uuid(request_id), source, observed_at, coverage, mapping, rows, attribution_index, capture_complete)
        return await apply_import(bridge, analysis(workspace_slug, project_id) + 'crm/imports/',
            uuid(project_id), {**value, 'confirm_token': confirm_token})
