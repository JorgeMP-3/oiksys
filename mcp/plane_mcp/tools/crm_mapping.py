"""A1 CRM mappings through the same personal use cases as Analysis settings."""
from typing import Any

from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Id, Slug, uuid
from plane_mcp.tools._m3 import analysis
from plane_mcp.tools._crm_mapping import activate, native, unavailable
from plane_mcp.tools._crm_mapping_schema import Confirmation, CrmMappingRules, Reason, Revision


def root(slug, project_id):
    return analysis(slug, project_id) + 'crm/'


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def get_crm_mapping(workspace_slug: Slug, project_id: Id,
            source_id: Id | None = None) -> dict[str, Any]:
        """Read the native base/effective CRM mapping, revision and crm_edit capability. Omit source_id to discover readable sources. Requires Analysis read consent and current project view permission. CRM records/credentials are never read by this tool. A disabled backend flag or hidden resource returns unavailable. Example: source_id='<source UUID>'."""
        path = root(workspace_slug, project_id) + 'sources/'
        if source_id is not None:
            path += uuid(source_id) + '/mapping/'
        value = await native(bridge, path)
        if value is None:
            return unavailable()
        # Session CSRF metadata is not part of a personal API-key tool response.
        return {key: row for key, row in value.items() if key != 'csrf_token'}

    # Analysis signs the preview without persisting it; the guard still requires crm:editar.
    @server.tool(structured_output=True, annotations=READ)
    async def preview_crm_mapping(workspace_slug: Slug, project_id: Id, source_id: Id,
            request_id: Id, expected_revision: Revision, reason: Reason,
            rules: CrmMappingRules) -> dict[str, Any]:
        """Preview interpretation rules without activating them or modifying the CRM. Requires Analysis write consent and the person's explicit crm_edit grant, even for admins. Rules use the native closed venta/cita/informe/fuente grammar; read get_crm_mapping first and preserve every untouched section of that complete snapshot. informe.modelos defines explicit aliases; fuente.nombre is a public dealership display name, never lead data. Conflicting aliases keep the normalized raw model. No aliases or source labels are inferred. Returns the full impact and a five-minute confirm_token. Show the impact and obtain the person's approval before update_crm_mapping with identical inputs. Reuse request_id on retry. Example: reason='mapping_review', rules={'venta':{'estados':['Vendido']}}."""
        body = {'request_id': uuid(request_id), 'expected_revision': expected_revision,
            'reason': reason, 'rules': rules.model_dump(mode='json', exclude_unset=True)}
        value = await native(bridge, root(workspace_slug, project_id) + 'sources/' + uuid(source_id) + '/mapping/preview/',
            method='POST', body=body, access='write')
        return unavailable() if value is None else value

    @server.tool(structured_output=True, annotations=SET)
    async def update_crm_mapping(workspace_slug: Slug, project_id: Id, source_id: Id,
            request_id: Id, expected_revision: Revision, reason: Reason,
            rules: CrmMappingRules, confirm_token: Confirmation) -> dict[str, Any]:
        """Activate exactly the CRM interpretation preview approved by the person. Supply the same request_id, expected_revision, reason and rules, plus its native confirm_token; never invent a token. The backend rechecks crm_edit, identity, scope and generations; conflicts require a fresh preview. Reuse identical inputs/UUID/token after a transport retry. No CRM write occurs. Logged in list_my_changes; undo_change first previews an append-only native undo and requires confirmation. Example: reason='mapping_review', confirm_token='<preview token>'."""
        body = {'request_id': uuid(request_id), 'expected_revision': expected_revision,
            'reason': reason, 'rules': rules.model_dump(mode='json', exclude_unset=True),
            'confirm_token': confirm_token}
        return await activate(bridge, root(workspace_slug, project_id), uuid(source_id), body)
