"""An index generated from a fixed commit of the previous repository."""
import hashlib
import re
from pathlib import Path

import pytest

from plane_mcp.oiksys_tool_policies import CAPABILITIES, POLICIES, DISABLED_TOOLS, DYNAMIC_TOOLS


pytestmark = pytest.mark.oiksys_guard


def test_declaraciones_estan_en_catalogo():
    source = (Path(__file__).parent / 'fixtures/catalogo/indice.md').read_bytes()
    assert hashlib.sha256(source).hexdigest() == '82b81b14fdc018f13a685d7f01e1d6ccfb61544d07735329f6236999123fc6f4'
    keys = {f'{name}@{version}' for name, version in re.findall(
        r'^\| ([a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*) \| ([1-9][0-9]*) \|', source.decode(), re.M)}
    assert CAPABILITIES.keys() == set(POLICIES) | DISABLED_TOOLS | DYNAMIC_TOOLS
    assert CAPABILITIES['get_analysis_totals'] and CAPABILITIES['create_analysis_comment']
    assert all(isinstance(ids, tuple) and len(ids) == len(set(ids)) and set(ids) <= keys
               for ids in CAPABILITIES.values())


def test_herramientas_crm_declaran_sus_rutas():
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
    assert all(not CAPABILITIES[name] for name in (
        'get_crm_mapping', 'preview_crm_mapping', 'update_crm_mapping',
        'preview_crm_import', 'apply_crm_import',
    ))
