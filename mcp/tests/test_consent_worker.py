"""Synthetic worker lifecycle; no external service or real credentials."""
import asyncio

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from pydantic import ValidationError

from plane_mcp.config import Settings, get_settings
from plane_mcp import consent_worker


def test_worker_flag_defaults_off_and_requires_all_dependencies():
    assert Settings().connect_outbox_enabled is False
    with pytest.raises(ValidationError):
        Settings(connect_outbox_enabled=True)


def test_closed_worker_does_not_read_signing_key(monkeypatch):
    monkeypatch.setattr(get_settings(), 'connect_outbox_enabled', False)
    monkeypatch.setattr(consent_worker, '_signing_key', lambda _: pytest.fail('closed worker read a key'))
    asyncio.run(consent_worker.run(asyncio.Event()))


def test_worker_delivers_only_after_validated_plane_revoke(monkeypatch, tmp_path):
    settings = get_settings()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    path = tmp_path / 'synthetic.pem'
    path.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                      serialization.NoEncryption()))
    monkeypatch.setattr(settings, 'connect_outbox_enabled', True)
    monkeypatch.setattr(settings, 'connect_receipt_signing_key_file', str(path))
    monkeypatch.setattr(settings, 'connect_receipt_kid', 'synthetic')
    monkeypatch.setattr(settings, 'connect_workspace', 'synthetic')
    monkeypatch.setattr(settings, 'oiksys_bff_url', 'http://bff.invalid')
    monkeypatch.setattr(settings, 'oiksys_bff_token', 'synthetic-service-token')
    calls = []
    class FakeClient:
        def __init__(self, **kwargs):
            assert kwargs['trust_env'] is False and kwargs['follow_redirects'] is False
        async def __aenter__(self): return self
        async def __aexit__(self, *_): pass
    async def revoked(workspace, *, connection_id):
        calls.append((workspace, connection_id))
    async def retry(_factory, _http, _key, kid, _now, revoke):
        assert kid == 'synthetic'
        assert await revoke('synthetic-connection') is True
        stop.set()
    monkeypatch.setattr(consent_worker.httpx, 'AsyncClient', FakeClient)
    monkeypatch.setattr(consent_worker.plane_credentials, 'revoke', revoked)
    monkeypatch.setattr(consent_worker.consent_outbox, 'retry_pending', retry)
    stop = asyncio.Event()
    asyncio.run(consent_worker.run(stop, interval=0.01))
    assert calls == [('synthetic', 'synthetic-connection')]
