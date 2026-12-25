"""Capability identifiers and versions extracted from the pinned OpenAPI index."""
import hashlib
from pathlib import Path

import pytest

from plane_mcp.oiksys_tool_policies import CAPABILITIES, POLICIES, DYNAMIC_TOOLS


pytestmark = pytest.mark.oiksys_guard


def test_declarations_are_in_the_catalog():
    # Extract only ID@version from each row of the pinned index (SHA-256
    # 82b81b14fdc018f13a685d7f01e1d6ccfb61544d07735329f6236999123fc6f4).
    source = (Path(__file__).parent / 'fixtures/capability-ids.txt').read_bytes()
    assert hashlib.sha256(source).hexdigest() == '8ec3c60189449f773430ef5da8900033905f9ffc38e28a972661fbffb3d4b108'
    keys = set(source.decode().splitlines())
    assert CAPABILITIES.keys() == set(POLICIES) | DYNAMIC_TOOLS
    assert CAPABILITIES['get_analysis_totals'] and CAPABILITIES['create_analysis_comment']
    assert all(isinstance(ids, tuple) and len(ids) == len(set(ids)) and set(ids) <= keys
               for ids in CAPABILITIES.values())


def test_crm_tools_declare_their_routes():
    assert {name: CAPABILITIES[name] for name in (
        'list_crm_service_sources', 'preview_crm_source_mapping', 'apply_crm_source_mapping',
        'preview_crm_capture', 'apply_crm_capture',
    )} == {
        'list_crm_service_sources': ('crm.get-servicio-v1-sources@1',),
        'preview_crm_source_mapping': ('crm.post-servicio-v1-sources-mapping-preview@1',),
        'apply_crm_source_mapping': ('crm.post-servicio-v1-sources-mapping-apply@1',),
        'preview_crm_capture': ('crm.post-servicio-v1-imports-preview@1',),
        'apply_crm_capture': ('crm.get-servicio-v1-sources@1', 'crm.post-servicio-v1-imports-apply@1'),
    }
