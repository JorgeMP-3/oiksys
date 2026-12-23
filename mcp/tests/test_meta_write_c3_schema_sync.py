"""The backend consumes the exact C3 JSON Schema exported by locked MCP models."""
from pathlib import Path
import subprocess
import sys

import pytest

BACKEND = Path(__file__).resolve().parents[3] / "plane/overlay-api"


@pytest.mark.skipif(not BACKEND.is_dir(), reason="requires the monorepo checkout")
def test_backend_c3_schema_is_byte_for_byte_the_pydantic_export():
    exported = subprocess.check_output([sys.executable, "-m", "plane_mcp.meta_write_c3_schema", "--export"])
    assert (BACKEND / "adds/apps/api/plane/utils/analysis_meta_write_c3_schema.json").read_bytes() == exported
