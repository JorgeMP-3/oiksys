"""Visible product name: Plane's GET /api/oiksys/marca/, kept 30 s; OikSys when Plane cannot say."""
import time

import httpx

from plane_mcp import plane
from plane_mcp.config import get_settings

VALUES = ('OikSys', 'Nexo')
DEFAULT = 'OikSys'
TTL = 30  # The portal BFF keeps it another TTL: a change reaches it within a minute.
_cached = (DEFAULT, float('-inf'))


def cached_name():
    """The last name read, without waiting for Plane: DEFAULT before the first read."""
    return _cached[0]


async def product_name():
    """The name Plane gives, read at most once every TTL seconds. A failed read also lasts TTL, as DEFAULT."""
    global _cached
    value, read_at = _cached
    now = time.monotonic()
    if now - read_at < TTL:
        return value
    value = DEFAULT
    try:
        async with httpx.AsyncClient(base_url=get_settings().plane_base_url, transport=plane.transport,
                                     timeout=3, trust_env=False, follow_redirects=False) as client:
            response = await client.get('/api/oiksys/marca/')
        given = response.json().get('nombre') if response.status_code == 200 else None
        if given in VALUES:
            value = given
    except (httpx.HTTPError, ValueError, AttributeError):
        pass
    _cached = (value, now)
    return value


def reset():
    """Forget the cached name. Tests only."""
    global _cached
    _cached = (DEFAULT, float('-inf'))
