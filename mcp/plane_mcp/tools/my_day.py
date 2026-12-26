"""«Mi día»: the person's Nexo readers in one read-only call, each under its own consent area."""
from typing import Any

from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.config import get_settings
from plane_mcp.mcp_server import READ
from plane_mcp.plane import PlaneError
from plane_mcp.tools._common import Slug, workspace

# Closed reader codes travel in the 4xx body; 403 and 5xx keep only their status.
REASONS = {403: 'forbidden', 404: 'not_found', 409: 'read_conflict', 503: 'section_unavailable'}


def unavailable(reason):
    return {'state': 'unavailable', 'reason': reason}


def absolute(value, base):
    # Readers return links relative to native Plane; an agent needs the public origin.
    if isinstance(value, dict):
        return {key: base + child if key == 'href' and isinstance(child, str) and child.startswith('/')
                else absolute(child, base) for key, child in value.items()}
    if isinstance(value, list):
        return [absolute(child, base) for child in value]
    return value


async def section(bridge, slug, name, area):
    try:
        return await bridge.api(workspace(slug) + 'nexo/' + name + '/', area=area)
    except PlaneError as exc:
        if exc.status_code in (401, 429):
            raise  # reconnect or retry later applies to the whole call
        return unavailable(exc.code or REASONS.get(exc.status_code, 'section_unavailable'))
    except ToolError:
        return unavailable('consent')  # the person did not allow agents to read this area


def alert_list(paid, name):
    if name not in paid:
        return paid  # the whole read is unavailable
    rows = paid[name]
    # A reader's own unavailable object (no projects with ads) passes through unchanged.
    return rows if isinstance(rows, dict) else {'generated_at': paid['generated_at'], 'items': rows,
                                                'has_more': paid['next_cursor'][name] is not None}


def register(server, bridge):
    @server.tool(name='mi_dia', structured_output=True, annotations=READ)
    async def my_day(workspace_slug: Slug) -> dict[str, Any]:
        """Read the connected person's day and alerts, filtered by project permissions and native consent. Sections unavailable due to consent or service failures remain unavailable. Totals and continuation metadata are omitted because they may include projects outside the permitted scope. Read-only; no changes are made. Example: workspace_slug='demo'."""
        bridge.current_call()  # a missing connection is a reconnection, not three unavailable blocks
        base = get_settings().plane_public_url.rstrip('/')
        today = await section(bridge, workspace_slug, 'hoy', 'work')
        paid = await section(bridge, workspace_slug, 'paid', 'analysis')
        reception = await section(bridge, workspace_slug, 'recepcion', 'work')
        if 'today' in today:
            today = today['today']
        # Only the two alert lists are projected; ready_to_publish and stats stay in Nexo.
        alerts = {name: alert_list(paid, name) for name in ('alerts', 'offer_alerts')}
        return absolute({'workspace_slug': workspace_slug, 'today': today, 'paid_alerts': alerts['alerts'],
                         'offer_alerts': alerts['offer_alerts'], 'reception': reception}, base)
