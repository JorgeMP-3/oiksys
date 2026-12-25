"""Proposal plans are simulations. The tool names are part of the MCP contract."""
from typing import Any

from mcp_types import ToolAnnotations
from plane_mcp.mcp_server import READ
from plane_mcp.tools import _anuncios_writes as to_anuncios
from plane_mcp.tools._common import Id, Slug

PREVIEW = ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=True)


def register(server, bridge):
    @server.tool(structured_output=True, annotations=PREVIEW)
    async def apply_analysis_proposal(workspace_slug: Slug, project_id: Id, proposal_id: Id) -> dict[str, Any]:
        """Calculate a shadow plan for a proposal in Anuncios. Show the diff, safety checks and notice. Nothing is written to Meta. There is nothing to confirm. Never report that the proposal was applied. Requires edit permission."""
        return await to_anuncios.apply_proposal(bridge, project_id, proposal_id)

    @server.tool(structured_output=True, annotations=READ)
    async def get_analysis_meta_write_preview(workspace_slug: Slug, project_id: Id, preview_id: Id) -> dict[str, Any]:
        """Read a shadow plan by the preview_id from apply_analysis_proposal. Requires edit permission in Anuncios. This plan never changes Meta and cannot be confirmed."""
        return await to_anuncios.shadow_plan_by_id(bridge, project_id, preview_id)
