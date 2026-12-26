"""What the container receives when somebody follows the guide.

The settings the guide names once stayed in .env: Compose only passes the ones compose.yaml names. So these tests read
what Compose itself makes of the file. deploy/render.sh writes it, and mcp/test.sh runs that first.
"""
import json
import os
from pathlib import Path

import pytest

from plane_mcp import crm_providers
from plane_mcp.config import Settings

RENDERED = os.environ.get('MCP_COMPOSE_RENDERED')
pytestmark = pytest.mark.skipif(not RENDERED, reason='mcp/test.sh renders deploy/compose.yaml for this test')

SECRETS = '/run/secrets/plane-mcp/'
# Compose decides these by itself: from an address in .env, or with a fixed name in the directory of the secrets.
BY_COMPOSE = {
    'PLANE_MCP_PUBLIC_BASE_URL': 'https://mcp.example.com',
    'PLANE_MCP_PLANE_BASE_URL': 'http://api:8000',
    'PLANE_MCP_PLANE_PUBLIC_URL': 'https://plane.example.com',
    'PLANE_MCP_ENCRYPTION_KEY_FILE': SECRETS + 'encryption-key',
    'PLANE_MCP_SERVICE_SECRET_FILE': SECRETS + 'service-secret',
    'FORWARDED_ALLOW_IPS': '172.30.0.1',
}
OPTIONAL = {'PLANE_MCP_CLICKUP_AUDIOVISUAL_MAPPING_FILE', 'PLANE_MCP_NEXO_CLIENT_SECRET_FILE', 'ANUNCIOS_TOOLS',
            'PLANE_MCP_OIKSYS_CRM_TOKEN_FILE', 'PLANE_MCP_OIKSYS_CRM_PROVIDERS', 'PLANE_MCP_EVENTOS_ENABLED',
            'OIKSYS_MCP_CAPACIDADES', 'PLANE_MCP_AGENTS_V2_ENABLED'}


def service(env):
    return json.loads((Path(RENDERED) / f'{env}.json').read_text())['services']['plane-mcp']


def guide():
    """The settings render.sh found in the guide."""
    lines = (Path(RENDERED) / 'all.env').read_text().splitlines()
    return {name for name, value in (line.split('=', 1) for line in lines) if value == 'value of ' + name}


def test_every_setting_the_guide_names_reaches_the_container():
    names, received = guide(), service('all')['environment']
    assert names >= OPTIONAL | set(BY_COMPOSE)  # the search in the guide works
    assert {name: received.get(name) for name in names} == {
        name: BY_COMPOSE.get(name, 'value of ' + name) for name in names}


def test_the_lines_the_guide_gives_for_the_env_file_arrive_as_they_are():
    received = service('examples')['environment']
    assert received['PLANE_MCP_CLICKUP_AUDIOVISUAL_MAPPING_FILE'] == SECRETS + 'clickup.json'
    assert received['PLANE_MCP_OIKSYS_CRM_TOKEN_FILE'] == SECRETS + 'crm-token'
    assert set(crm_providers.parse(received['PLANE_MCP_OIKSYS_CRM_PROVIDERS'])) == {'crm-north', 'crm-south'}


def test_the_guide_only_names_settings_the_connector_reads():
    known = {field.validation_alias or 'PLANE_MCP_' + name.upper() for name, field in Settings.model_fields.items()
             if not field.validation_alias or isinstance(field.validation_alias, str)}
    assert guide() - known == {'FORWARDED_ALLOW_IPS'}  # this one is uvicorn's


def test_with_only_the_addresses_it_starts_with_every_optional_part_off(monkeypatch):
    received = {name: value for name, value in service('few')['environment'].items() if value is not None}
    for name in guide():
        monkeypatch.delenv(name, raising=False)
    for name, value in received.items():
        monkeypatch.setenv(name, value)
    for name in ('PLANE_MCP_ENCRYPTION_KEY_FILE', 'PLANE_MCP_SERVICE_SECRET_FILE'):  # not in this machine
        monkeypatch.delenv(name)
    monkeypatch.setenv('PLANE_MCP_ENCRYPTION_KEY', 'A' * 43 + '=')
    monkeypatch.setenv('PLANE_MCP_SERVICE_SECRET', 's' * 32)
    settings = Settings()
    assert not (settings.clickup_audiovisual_mapping_file or settings.anuncios_tools or settings.oiksys_crm_token_file
                or settings.crm_providers or settings.events_enabled or settings.agents_v2_enabled or settings.capability_tools != '0')


def test_the_secrets_are_files_of_a_read_only_directory_and_never_values():
    rendered = service('all')
    mounted = {volume['target']: volume for volume in rendered['volumes']}
    assert mounted['/run/secrets/plane-mcp']['source'] == '/etc/oiksys/plane-mcp'
    assert mounted['/run/secrets/plane-mcp']['read_only'] is True
    values = {'PLANE_MCP_' + name.upper() for name, field in Settings.model_fields.items() if not field.repr}
    assert 'PLANE_MCP_ISSUES_CLIENT_SECRET' in values
    assert not values & set(rendered['environment'])
