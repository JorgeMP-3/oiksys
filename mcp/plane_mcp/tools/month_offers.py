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
        """Revisa y actualiza fichas de 1–50 clones del mes, explícitos y del mismo proyecto, con un solo patch. Conserva campaign_scope íntegro del resultado de clone_month_campaign: incluye también clones de pasadas anteriores; work_item_ids selecciona un subconjunto. Se revalidan firma, ciclos, módulo y enlaces nativos al aplicar y deshacer; piezas ausentes o retiradas aparecen como huecos (hole=true), nunca se omiten. Sin confirm_token solo preview (work:read): muestra TODAS las piezas, incluidas denegadas, antes/después normalizados, CAS, derivados, legal, dudas restantes y grupos informativos de oferta inicial. fields={} solo confirma confirm_fields, que deben estar en duda en cada preview; conserva su fuente. Para editar aporta procedencia explícita como update_offer_sheet; null borra. Muestra el preview completo a la persona y, tras aprobarlo, repite los mismos argumentos, request_id y token de diez minutos. Aplicar requiere work:write y permisos nativos por pieza. CAS queda congelado: una carrera da conflict solo en esa pieza, sin renovar revisiones. Resultados applied/conflict/denied/error; applied con changed=false no escribe. Cada escritura genera su evento, nunca aprueba creatividades. Conserva request_id y token: replay devuelve lo registrado y los mismos action_id, sin reaplicar; argumentos distintos dan conflicto. Un timeout queda error/outcome_unknown: revisa list_my_changes, no crees otro request para reenviar a ciegas. Cada pieza aplicada tiene su action_id y undo_change individual, condicionado a la revisión resultante. No calcula cifras el agente. Example: fields={}, provenance={}, confirm_fields=['monthly_payment','valid_until']."""
        ids = [uuid(identity) for identity in work_item_ids]
        if len(ids) != len(set(ids)):
            raise ToolError('Supply 1–50 unique work_item_ids')
        sources_for(fields, provenance)
        if len(confirm_fields) != len(set(confirm_fields)) or set(confirm_fields) & (set(fields) | set(provenance)):
            raise ToolError('confirm_fields must be distinct and separate from edits/provenance')
        body = dict(campaign_scope=campaign_scope, work_item_ids=ids, fields=fields, provenance=provenance, confirm_fields=confirm_fields)
        return await update(bridge, project(workspace_slug, project_id) + 'month-campaign-offers/',
            uuid(request_id), body, confirm_token)
