import asyncio
from contextvars import ContextVar
from types import SimpleNamespace

import pytest
from mcp.server.mcpserver.exceptions import ToolError
from sqlmodel import Session, select

from plane_mcp.config import get_settings
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import ToolAudit


def test_slow_report_timeout_keeps_slot_and_audits(monkeypatch):
    async def scenario():
        settings = get_settings()
        monkeypatch.setattr(settings, 'anuncios_tools', 'get_analysis_crm_gap_alert,get_analysis_dealer_results')
        monkeypatch.setattr(settings, 'analysis_pesada_timeout_s', 0.05)
        monkeypatch.setattr(settings, 'analysis_pesada_concurrencia', 1)
        person = ContextVar('test_person', default='person-a')
        started, release, finished = asyncio.Event(), asyncio.Event(), asyncio.Event()
        bridge = PlaneMCP()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(person.get(), 1, 'synthetic', 'synthetic'))
        async def authorize(call, name, arguments):
            return SimpleNamespace(user_id=call.user_id), True
        monkeypatch.setattr(bridge, 'authorize', authorize)

        from plane_mcp import anuncios

        async def slow_request(*args, **kwargs):
            started.set()
            await release.wait()
            finished.set()
            return {'status': 'clear'}

        monkeypatch.setattr(anuncios, 'get', slow_request)
        args = {'workspace_slug': 'demo', 'project_id': '44444444-4444-4444-8444-444444444444',
                'from_date': '2026-10-14', 'to_date': '2026-10-20'}
        with pytest.raises(ToolError, match='timed out.*Retry'):
            await bridge.server.call_tool('get_analysis_crm_gap_alert', args)
        assert started.is_set() and not finished.is_set()
        with pytest.raises(ToolError, match='busy.*Retry'):
            await bridge.server.call_tool('get_analysis_dealer_results', args)
        person.set('person-b')
        with pytest.raises(ToolError, match='busy.*Retry'):
            await bridge.server.call_tool('get_analysis_dealer_results', args)
        release.set()
        await finished.wait()
        await asyncio.sleep(0)
        with Session(__import__('plane_mcp.db', fromlist=['_engine'])._engine) as session:
            results = [row.result for row in session.exec(select(ToolAudit).order_by(ToolAudit.created_at)).all()]
        assert results == ['heavy_timeout', 'heavy_busy', 'heavy_busy']
    asyncio.run(scenario())


def test_per_person_limit_and_light_tools_unaffected(monkeypatch):
    async def scenario():
        settings = get_settings()
        monkeypatch.setattr(settings, 'anuncios_tools', 'get_analysis_crm_gap_alert,get_analysis_dealer_results')
        monkeypatch.setattr(settings, 'analysis_pesada_timeout_s', 1)
        monkeypatch.setattr(settings, 'analysis_pesada_concurrencia', 2)
        person = ContextVar('test_person', default='a')
        started, release = asyncio.Event(), asyncio.Event()
        bridge = PlaneMCP()
        monkeypatch.setattr(bridge, 'current_call', lambda: AgentCall(person.get(), 1, 'synthetic', 'synthetic'))
        async def authorize(call, name, arguments):
            return SimpleNamespace(user_id=call.user_id), True
        monkeypatch.setattr(bridge, 'authorize', authorize)
        async def execute(name, args, context):
            if name.startswith('get_analysis_'):
                started.set()
                await release.wait()
            return 'ok'
        monkeypatch.setattr(bridge.server, '_call_authorized', execute)
        first = asyncio.create_task(bridge.server.call_tool('get_analysis_dealer_results', {}))
        await started.wait()
        with pytest.raises(ToolError, match='busy'):
            await bridge.server.call_tool('get_analysis_crm_gap_alert', {})
        assert await bridge.server.call_tool('get_work_item', {}) == 'ok'
        person.set('b')
        second = asyncio.create_task(bridge.server.call_tool('get_analysis_crm_gap_alert', {}))
        await asyncio.sleep(0.01)
        person.set('c')
        with pytest.raises(ToolError, match='busy'):
            await bridge.server.call_tool('get_analysis_dealer_results', {})
        release.set()
        assert await first == await second == 'ok'
        assert await bridge.server.call_tool('get_analysis_dealer_results', {}) == 'ok'
    asyncio.run(scenario())
