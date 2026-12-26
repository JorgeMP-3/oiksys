"""Review one patch for explicit month clones; keep frozen CAS and individual undo."""
from typing import Annotated, Any, Literal
from typing_extensions import TypedDict
from pydantic import ConfigDict, Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import WRITE
from plane_mcp.tools._common import Slug, Id, Ids, project, uuid
from plane_mcp.tools._m2 import ConfirmToken
from plane_mcp.tools.offers import OfferFields, Provenance, sources_for
from plane_mcp.tools._month_offers import update


class ScopePiece(TypedDict):
    __pydantic_config__ = ConfigDict(extra='forbid')
    work_item_id: Id
    external_id: Annotated[str, Field(min_length=44, max_length=44)]


class CampaignScope(TypedDict):
    __pydantic_config__ = ConfigDict(extra='forbid')
    schema_version: Literal['month-campaign-scope.v1']
    project_id: Id
    source_cycle_id: Id
    source_month: Annotated[str, Field(pattern=r'^\d{4}-(0[1-9]|1[0-2])$')]
    target_cycle_id: Id
    target_month: Annotated[str, Field(pattern=r'^\d{4}-(0[1-9]|1[0-2])$')]
    module_id: Id | None
    pieces: Annotated[list[ScopePiece], Field(min_length=1, max_length=500)]
    signature: Annotated[str, Field(min_length=1, max_length=128)]


def register(server, bridge):
    @server.tool(structured_output=True, annotations=WRITE)
    async def update_month_campaign_offers(workspace_slug: Slug, project_id: Id, request_id: Id,
            campaign_scope: CampaignScope, work_item_ids: Ids, fields: OfferFields, provenance: Provenance,
            confirm_fields: Annotated[list[Annotated[str, Field(min_length=1, max_length=64)]], Field(max_length=50)],
            confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Review and update the offer sheets of 1–50 clones of the month, named one by one and of the same project, with a single patch. Keep campaign_scope whole as clone_month_campaign returned it: it also includes clones of earlier runs; work_item_ids picks a subset. The signature, cycles, module and native links are validated again when applying and undoing; pieces that are missing or withdrawn appear as holes (hole=true) and are never left out. Without confirm_token it is only a preview (work:read): show ALL the pieces, including the denied ones, with normalized before/after, CAS, derived figures, legal, remaining doubts and the informative groups of the initial offer. fields={} only confirms confirm_fields, which must be in doubt in every preview; it keeps their source. To edit, give an explicit provenance as in update_offer_sheet; null deletes. Show the whole preview to the person and, once they approve it, repeat the same arguments, request_id and ten-minute token. Applying requires work:write and the native permissions for each piece. The CAS is frozen: a race gives conflict only in that piece, without renewing revisions. Results are applied/conflict/denied/error; applied with changed=false writes nothing. Each write creates its own event and never approves creatives. Keep request_id and token: a replay returns what was recorded and the same action_id values, without applying again; different arguments give a conflict. A timeout stays as error/outcome_unknown: check list_my_changes and do not create another request to send it again blindly. Each applied piece has its own action_id and undo_change, which depends on the resulting revision. The agent does not calculate figures. Example: fields={}, provenance={}, confirm_fields=['monthly_payment','valid_until']."""
        ids = [uuid(identity) for identity in work_item_ids]
        if len(ids) != len(set(ids)):
            raise ToolError('Supply 1–50 unique work_item_ids')
        sources_for(fields, provenance)
        if len(confirm_fields) != len(set(confirm_fields)) or set(confirm_fields) & (set(fields) | set(provenance)):
            raise ToolError('confirm_fields must be distinct and separate from edits/provenance')
        body = dict(campaign_scope=campaign_scope, work_item_ids=ids, fields=fields, provenance=provenance, confirm_fields=confirm_fields)
        return await update(bridge, project(workspace_slug, project_id) + 'month-campaign-offers/',
            uuid(request_id), body, confirm_token)
