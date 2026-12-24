"""The backend must consume the exact schema exported by the locked MCP models."""
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND_SCHEMA = (Path(__file__).resolve().parent.parent.parent.parent
    / "plane/overlay-api/adds/apps/api/plane/utils/analysis_meta_write_c2_schema.json")


@pytest.mark.skipif(not BACKEND_SCHEMA.is_file(), reason="requires the monorepo checkout, including the backend JSON")
def test_backend_schema_is_byte_for_byte_the_pydantic_export():
    exported = subprocess.check_output([sys.executable, "-m", "plane_mcp.meta_write_c2_schema", "--export"])
    assert BACKEND_SCHEMA.read_bytes() == exported
