"""High, configurable rate limits."""
import pytest
from pydantic import ValidationError
from sqlmodel import Session

from plane_mcp import config
from plane_mcp.db import _engine, take_limit


def test_valores_por_defecto_altos(monkeypatch):
    for n in ('PLANE_MIN', 'NEXO_MIN', 'ISSUES_MIN', 'OAUTH_REGISTRO_H', 'OAUTH_AUTORIZAR_H'):
        monkeypatch.delenv('PLANE_MCP_LIMITE_' + n, raising=False)
    s = config.Settings()
    assert (s.limite_plane_min, s.limite_nexo_min, s.limite_issues_min) == (6000, 6000, 6000)
    assert (s.limite_oauth_registro_h, s.limite_oauth_autorizar_h) == (2000, 5000)


def test_la_vuelta_es_una_variable(monkeypatch):
    monkeypatch.setenv('PLANE_MCP_LIMITE_PLANE_MIN', '60')
    monkeypatch.setenv('PLANE_MCP_LIMITE_OAUTH_AUTORIZAR_H', '120')
    s = config.Settings()
    assert s.limite_plane_min == 60 and s.limite_oauth_autorizar_h == 120


@pytest.mark.parametrize('valor', ['0', '-1', 'mucho'])
def test_un_limite_invalido_no_arranca(monkeypatch, valor):
    monkeypatch.setenv('PLANE_MCP_LIMITE_NEXO_MIN', valor)
    with pytest.raises(ValidationError):
        config.Settings()


def test_con_el_valor_por_defecto_la_llamada_61_pasa(monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_010)
    with Session(_engine) as session:
        limite = config.get_settings().limite_plane_min
        resultados = [take_limit(session, 'plane-token-minute', 'token-limites', limite, 60) for _ in range(61)]
        session.commit()
    assert all(resultados)


def test_el_limite_sigue_existiendo(monkeypatch):
    monkeypatch.setattr('time.time', lambda: 1_800_000_130)
    with Session(_engine) as session:
        resultados = [take_limit(session, 'nexo-read-minute', 'conexion-limites', 3, 60) for _ in range(4)]
        session.commit()
    assert resultados == [True, True, True, False]


def _dos_conexiones(session, user_id):
    from plane_mcp.models import AgentConnection
    from plane_mcp.config import encrypt
    filas = [AgentConnection(user_id=user_id, client_id=f'cliente-{n}', client_name=f'agente {n}',
                             plane_token_id=f'token-{user_id}-{n}', plane_token_encrypted=encrypt('plane_api_sintetico'))
             for n in (1, 2)]
    session.add_all(filas)
    session.commit()
    return [f.id for f in filas]


@pytest.mark.parametrize('modulo,espacio', [('nexo', 'nexo-read-minute'), ('issues', 'issues-identity-minute')])
def test_nexo_e_incidencias_cuentan_por_persona(monkeypatch, modulo, espacio):
    """Two connections of the same person share the quota."""
    import importlib
    from types import SimpleNamespace
    mod = importlib.import_module(f'plane_mcp.{modulo}')
    perfil = mod.nexo_profile if modulo == 'nexo' else mod.issues_profile
    monkeypatch.setattr('time.time', lambda: 1_800_000_250)
    monkeypatch.setattr(config.get_settings(), f'limite_{modulo}_min', 1)
    with Session(_engine) as session:
        a, b = _dos_conexiones(session, f'persona-{modulo}')
        c = _dos_conexiones(session, f'otra-{modulo}')[0]
    accesos = {v: SimpleNamespace(client_id=perfil.CLIENT_ID, resource=perfil.resource_url(), scope=perfil.SCOPE,
                                  connection_id=v) for v in (a, b, c)}
    monkeypatch.setattr(mod.tokens, 'verify_access', lambda session, value: accesos[value])
    assert mod.access_context(a) not in (None, 'rate_limited')
    assert mod.access_context(b) == 'rate_limited'
    assert mod.access_context(c) not in (None, 'rate_limited')


def test_plane_cuenta_por_persona(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from plane_mcp import plane
    monkeypatch.setattr('time.time', lambda: 1_800_000_370)
    monkeypatch.setattr(config.get_settings(), 'limite_plane_min', 1)
    with Session(_engine) as session:
        a, b = _dos_conexiones(session, 'persona-plane')
    class Corte(Exception):
        pass

    def sin_red(*args, **kwargs):
        raise Corte
    monkeypatch.setattr(plane.httpx, 'AsyncClient', sin_red)
    with pytest.raises(Corte):
        asyncio.run(plane.call_api(SimpleNamespace(connection_id=a, user_id='persona-plane'), 'GET', '/api/v1/users/me/'))
    with pytest.raises(plane.PlaneError) as error:
        asyncio.run(plane.call_api(SimpleNamespace(connection_id=b, user_id='persona-plane'), 'GET', '/api/v1/users/me/'))
    assert error.value.status_code == 429
