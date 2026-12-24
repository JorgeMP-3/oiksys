"""Audiovisual piece metadata through the shared, permission-scoped Plane API."""
from typing import Annotated, Any, Literal
from datetime import date
from uuid import UUID

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, ConfigDict, Field

from plane_mcp.mcp_server import READ, SET
from plane_mcp.tools._common import Slug, Id, item, uuid
from plane_mcp.tools._m2 import logged


VideoType = Literal['', 'Reel', 'Story', 'Walkaround', 'Oferta', 'Spot', 'Branding', 'Testimonio', 'Evento', 'Corporativo', 'Posventa']
PublicationStatus = Literal['', 'No publicado', 'Publicado', 'Programado', 'Pausado', 'Obsoleto']
VideoFormat = Literal['1080x1920', '1080x1350', '1080x1080', '1920x1080', '2000x821', 'Horizontal', 'Vertical', 'Cuadrado']


Platform = Literal['instagram', 'facebook', 'tiktok', 'youtube', 'web', 'meta_ads',
    'google_ads', 'whatsapp', 'dealer_screen']


class MemberAssignment(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['member']
    member_id: UUID


class OtherAssignment(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['other']


Assignment = Annotated[MemberAssignment | OtherAssignment, Field(discriminator='kind')]


class AudiovisualChanges(BaseModel):
    model_config = ConfigDict(extra='forbid')
    recording_assignment: Assignment | None = None
    platforms: list[Platform] = Field(default_factory=list, max_length=9)
    sharepoint_url: Annotated[str, Field(strict=True, max_length=2048)] = ''
    model_name: Annotated[str, Field(strict=True, max_length=255)] = ''
    recording_location: Annotated[str, Field(strict=True, max_length=1024)] = ''
    video_type: VideoType = ''
    publication_status: PublicationStatus = ''
    formats: list[VideoFormat] = Field(default_factory=list, max_length=8)
    recording_date: date | None = None


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def get_work_item_audiovisual(workspace_slug: Slug, project_id: Id,
            work_item_id: Id) -> dict[str, Any]:
        """Read recording_assignment, platforms, sharepoint_url, model_name, recording_location, video_type, publication_status, formats and recording_date for a visible piece. Assignment is null, {kind:'member',member_id:UUID}, or {kind:'other'}. Uses the same native permissions as the audiovisual fields in Plane's detail and quick view. A missing backend route is an error, not empty metadata. Example: get_work_item_audiovisual(..., work_item_id='uuid')."""
        return await bridge.api(item(workspace_slug, project_id, work_item_id) + 'audiovisual/', area='work')

    @server.tool(structured_output=True, annotations=SET)
    async def set_work_item_audiovisual(workspace_slug: Slug, project_id: Id,
            work_item_id: Id, changes: AudiovisualChanges) -> dict[str, Any]:
        """Partially update audiovisual fields including model_name, recording_location, video_type, publication_status, formats and recording_date (ISO date or null). Omitted fields stay unchanged; recording_assignment:null clears assignment, platforms:[] clears platforms, and sharepoint_url:'' clears the link. Assignment is {kind:'member',member_id:UUID} or {kind:'other'}; Plane checks active non-guest project/workspace membership. Platforms use the listed stable codes and must be unique. The link must be HTTP(S) without credentials. Requires work write consent and the same native edit rights as Plane; archived pieces/projects and child work items are read-only. No change to Pasos, type, order type or description. Logged with undoable=false. Example: changes={platforms:['instagram','youtube']}."""
        values = changes.model_dump(mode='json', exclude_unset=True)
        if not values:
            raise ToolError('Supply at least one audiovisual field to change')
        return await logged(bridge, tool='set_work_item_audiovisual', area='work', method='PATCH',
            path=item(workspace_slug, project_id, work_item_id) + 'audiovisual/', payload=values,
            entity_id=uuid(work_item_id), full_result=True,
            summary='Update audiovisual production fields: ' + ', '.join(sorted(values)))
