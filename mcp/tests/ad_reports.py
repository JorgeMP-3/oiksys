"""Exercise the MCP projections independently of the HTTP adapters tested in test_anuncios_*."""
from copy import deepcopy

import pytest

from plane_mcp import anuncios
from plane_mcp.config import get_settings
from plane_mcp.tools import _anuncios_reads


@pytest.fixture
def report(monkeypatch):
    state = {"calls": [], "response": {"results": []}}
    monkeypatch.setattr(get_settings(), 'anuncios_tools', ','.join(anuncios.READS))

    async def fetch(bridge, project, *args):
        bridge.check("analysis", "read")
        state["calls"].append(args[-1] or {})
        return deepcopy(state["response"])

    for method in ("wall", "wall_readings", "wall_series", "workspace_wall", "inventory", "series",
                   "dealer_results", "heatmap"):
        monkeypatch.setattr(_anuncios_reads, method, fetch)
    return state
