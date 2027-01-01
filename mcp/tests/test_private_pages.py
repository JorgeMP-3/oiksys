"""Private draft tools share the connector, never the caller's choice of identity."""
import asyncio
import json
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp.config import get_settings
from plane_mcp.mcp_server import PlaneMCP, instructions
from plane_mcp.oiksys_tool_policies import PAGE_TOOLS, RETIRED_TOOLS
from plane_mcp.tools import pages

pytestmark = pytest.mark.oiksys_guard


def test_installation_switch(monkeypatch):
    assert PAGE_TOOLS.isdisjoint(RETIRED_TOOLS)
    for enabled in (False, True):
        monkeypatch.setattr(get_settings(), 'page_drafts', enabled)
        start = instructions()
        assert ('list_pages' in start) is enabled
        assert len(start) < 4096
        bridge = PlaneMCP()
        offered = {tool.name: tool for tool in asyncio.run(MCPServer.list_tools(bridge.server))}
        assert PAGE_TOOLS.intersection(offered) == (PAGE_TOOLS if enabled else set())
        if enabled:
            assert not offered['write_page'].annotations.read_only_hint
            assert offered['read_page'].annotations.read_only_hint
            assert 'list_pages' in start[:600]
            assert 'printable sheet' in offered['list_pages'].description
            assert 'usePageRead("my_home")' in pages.GUIDE and 'Te esperan' in pages.GUIDE
            assert 'open tab' in offered['read_page'].description
            for tool in ('write_page', 'read_page'):
                assert 'one line with the link' in offered[tool].description
            assert 'nobody has looked' not in pages.GUIDE
            assert 'compile' not in pages.GUIDE


def test_connection_and_revision_come_from_different_places(monkeypatch):
    tools = {}
    connection = SimpleNamespace(id=uuid4().hex, agents_generation=str(uuid4()), person_id=str(uuid4()), client_name='Test')
    monkeypatch.setattr(get_settings(), 'page_drafts', True)
    monkeypatch.setattr(pages, 'connection_of', lambda bridge, area: (connection, True, False))
    pending = [200, 404, 413, 503]
    given = []

    def answer(request):
        assert request.url.path == '/internal/app-reads/v1/pages'
        given.append(json.loads(request.content))
        return httpx.Response(pending.pop(0), json={'state': 'building'})

    def add(**options):
        return lambda fn: tools.setdefault(fn.__name__, fn)

    async def run():
        async with httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(answer)) as client:
            pages.register(SimpleNamespace(tool=add), SimpleNamespace(_apps=client))
            edit = {'id': str(uuid4()), 'base': str(uuid4()), 'edits': [{'file': 'es.ts', 'find': 'A', 'replace': 'B'}]}
            assert await tools['write_page'](**edit) == {'state': 'building'}
            assert given[0]['input'] == edit
            assert given[0]['action'] == 'write'
            assert given[0]['person_id'] == connection.person_id
            for reason in ('Tu agente', 'too large', 'could not be reached'):
                with pytest.raises(ToolError, match=reason):
                    await tools['read_page'](id=edit['id'])
    asyncio.run(run())
