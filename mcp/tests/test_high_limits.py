"""High, configurable rate limits."""
import pytest
from pydantic import ValidationError
from sqlmodel import Session

from plane_mcp import config
from plane_mcp.db import _engine, take_limit


def test_high_defaults(monkeypatch):
    for n in ('PLANE_MIN', 'NEXO_MIN', 'ISSUES_MIN', 'OAUTH_REGISTRO_H', 'OAUTH_AUTORIZAR_H'):
        monkeypatch.delenv('PLANE_MCP_LIMITE_' + n, raising=False)
    s = config.Settings()
    assert (s.limite_plane_min, s.limite_nexo_min, s.limite_issues_min) == (6000, 6000, 6000)
    assert (s.limite_oauth_registro_h, s.limite_oauth_autorizar_h) == (2000, 5000)


def test_one_setting_restores_previous_limit(monkeypatch):
    monkeypatch.setenv('PLANE_MCP_LIMITE_PLANE_MIN', '60')
    monkeypatch.setenv('PLANE_MCP_LIMITE_OAUTH_AUTORIZAR_H', '120')
    s = config.Settings()
    assert s.limite_plane_min == 60 and s.limite_oauth_autorizar_h == 120


@pytest.mark.parametrize('value', ['0', '-1', 'many'])
def test_invalid_limit_prevents_startup(monkeypatch, value):
    monkeypatch.setenv('PLANE_MCP_LIMITE_NEXO_MIN', value)
    with pytest.raises(ValidationError):
        config.Settings()


def test_default_allows_call_61(monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_010)
    with Session(_engine) as session:
        limit = config.get_settings().limite_plane_min
        results = [take_limit(session, 'plane-token-minute', 'token-limits', limit, 60) for _ in range(61)]
        session.commit()
    assert all(results)


def test_limit_still_applies(monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_130)
    with Session(_engine) as session:
        results = [take_limit(session, 'nexo-read-minute', 'connection-limits', 3, 60) for _ in range(4)]
        session.commit()
    assert results == [True, True, True, False]


def _two_connections(session, user_id):
    from plane_mcp.models import AgentConnection
    from plane_mcp.config import encrypt
    rows = [AgentConnection(user_id=user_id, client_id=f'client-{n}', client_name=f'agent {n}',
                             plane_token_id=f'token-{user_id}-{n}', plane_token_encrypted=encrypt('synthetic_plane_api'))
             for n in (1, 2)]
    session.add_all(rows)
    session.commit()
    return [f.id for f in rows]


@pytest.mark.parametrize('module', ['nexo', 'issues'])
def test_nexo_and_issues_count_per_person(monkeypatch, module):
    """Two connections of the same person share the quota."""
    import importlib
    from types import SimpleNamespace
    mod = importlib.import_module(f'plane_mcp.{module}')
    profile = mod.nexo_profile if module == 'nexo' else mod.issues_profile
    monkeypatch.setattr('time.time', lambda: 1_800_000_250)
    monkeypatch.setattr(config.get_settings(), f'limite_{module}_min', 1)
    with Session(_engine) as session:
        a, b = _two_connections(session, f'person-{module}')
        c = _two_connections(session, f'other-{module}')[0]
    grants = {v: SimpleNamespace(client_id=profile.CLIENT_ID, resource=profile.resource_url(), scope=profile.SCOPE,
                                  connection_id=v) for v in (a, b, c)}
    monkeypatch.setattr(mod.tokens, 'verify_access', lambda session, value: grants[value])
    assert mod.access_context(a) not in (None, 'rate_limited')
    assert mod.access_context(b) == 'rate_limited'
    assert mod.access_context(c) not in (None, 'rate_limited')


def test_plane_counts_per_person(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from plane_mcp import plane
    monkeypatch.setattr('time.time', lambda: 1_800_000_370)
    monkeypatch.setattr(config.get_settings(), 'limite_plane_min', 1)
    with Session(_engine) as session:
        a, b = _two_connections(session, 'person-plane')
    class NetworkAttempt(Exception):
        pass

    def block_network(*args, **kwargs):
        raise NetworkAttempt
    monkeypatch.setattr(plane.httpx, 'AsyncClient', block_network)
    with pytest.raises(NetworkAttempt):
        asyncio.run(plane.call_api(SimpleNamespace(connection_id=a, user_id='person-plane'), 'GET', '/api/v1/users/me/'))
    with pytest.raises(plane.PlaneError) as error:
        asyncio.run(plane.call_api(SimpleNamespace(connection_id=b, user_id='person-plane'), 'GET', '/api/v1/users/me/'))
    assert error.value.status_code == 429
