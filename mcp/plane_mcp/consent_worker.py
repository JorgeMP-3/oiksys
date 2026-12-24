"""Retry durable consent delivery only when the independent flag is enabled."""
import asyncio
import logging
from pathlib import Path
import time

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
import httpx
from sqlmodel import Session

from plane_mcp import consent_outbox, plane_credentials
from plane_mcp.config import get_settings
from plane_mcp.db import _engine

LOG = logging.getLogger(__name__)


def _signing_key(path):
    key = serialization.load_pem_private_key(Path(path).read_bytes(), password=None)
    if not isinstance(key, rsa.RSAPrivateKey) or key.key_size < 2048:
        raise ValueError('invalid consent signing key')
    return key


async def run(stop, *, interval=30):
    settings = get_settings()
    if not settings.connect_outbox_enabled:
        return
    async def revoke(connection_id):
        try:
            await plane_credentials.revoke(settings.connect_workspace, connection_id=connection_id)
            return True  # revoke() validates Plane's exact successful envelope.
        except plane_credentials.CredentialUnavailable:
            return False
    headers = {'Authorization': 'Bearer ' + settings.oiksys_bff_token}
    async with httpx.AsyncClient(base_url=settings.oiksys_bff_url, headers=headers,
                                 trust_env=False, follow_redirects=False, timeout=10) as http:
        while not stop.is_set():
            try:
                # Key loss must not prevent either terminal revocation path.
                try:
                    key = _signing_key(settings.connect_receipt_signing_key_file)
                except (OSError, ValueError, TypeError):
                    key = None
                await consent_outbox.retry_pending(lambda: Session(_engine), http, key,
                    settings.connect_receipt_kid, int(time.time()), revoke)
            except Exception:
                # Do not expose an upstream response, JWT, identity or token.
                LOG.warning('consent_outbox_retry_unavailable')
            try:
                await asyncio.wait_for(stop.wait(), interval)
            except asyncio.TimeoutError:
                pass
