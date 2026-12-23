"""«What has changed since <date> in my clients»: the notices of Eventos, filtered by permisos.v1."""
from datetime import datetime, timezone
from typing import Annotated, Any

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field
from sqlmodel import Session
from starlette.concurrency import run_in_threadpool

from plane_mcp import eventos, permissions
from plane_mcp.config import get_settings
from plane_mcp.mcp_server import READ

Since = Annotated[str, Field(strict=True, max_length=40,
                             pattern=r'^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2}))?$')]
ClientId = Annotated[str, Field(strict=True, pattern=r'^cl_[0-9a-hjkmnp-tv-z]{26}$')]
Limit = Annotated[int, Field(strict=True, ge=1, le=200)]
Cursor = Annotated[str, Field(strict=True, max_length=80)]


def _desde(valor):
    try:
        momento = datetime.fromisoformat(valor.replace('Z', '+00:00'))
    except ValueError:
        raise ToolError('since must be an ISO date or date-time') from None
    return momento if momento.tzinfo else momento.replace(tzinfo=timezone.utc)


def register(server, bridge):
    if not get_settings().eventos_enabled:
        return  # off: the tool does not exist

    @server.tool(structured_output=True, annotations=READ)
    async def list_client_changes(since: Since, client_id: ClientId | None = None, limit: Limit = 50,
                                  cursor: Cursor | None = None) -> dict[str, Any]:
        """What changed in my clients since a date: review decisions (approved or changes requested), state and assignee changes in Plane, new ads and published metrics in Anuncios, and updated CRM results. Read-only, newest first, at most the last 7 days (an older since is moved to 7 days ago and returned as desde). Only clients the person can read in each app are shown, re-checked on every call. Each change is a short notice without content: read the detail with leer_con.herramienta and its arguments (add workspace_slug), which checks permission again; leer_con is null when the client has no linked Plane project. When next_cursor is set, pass it as cursor to keep reading: an empty page with a cursor does not mean nothing changed. Example: since="2026-11-04"."""
        scope = eventos.alcance.get()
        if scope is None:
            raise ToolError('Permission denied')
        call, photo, registry = scope
        desde = _desde(since)

        def read():
            from plane_mcp.db import _engine
            with Session(_engine) as session:
                effective = permissions.effective_permissions(session, call.user_id, call.connection_id)
                niveles = {**effective.levels, **effective.extra}
                try:
                    return eventos.cambios(session, desde=desde, cliente=client_id, limite=limit, cursor=cursor,
                                           photo=photo, registry=registry, niveles=niveles,
                                           person_connection=bool(call.person_id))
                except ValueError:
                    raise ToolError('Invalid or expired cursor') from None
        return await run_in_threadpool(read)
