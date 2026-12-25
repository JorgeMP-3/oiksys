"""The connector takes its company from site.json (OIKSYS_INSTALLATION_DIR), and an invented one by default."""
import json

import pytest

from plane_mcp import installation


def site(tmp_path, **changes):
    value = {'installation': {'name': 'Talleres Norte', 'origin': 'https://portal.norte.example'},
             'mcpUrl': 'https://mcp.norte.example/mcp'}
    value['installation'].update({k: v for k, v in changes.items() if k != 'mcpUrl'})
    if 'mcpUrl' in changes:
        value['mcpUrl'] = changes['mcpUrl']
    (tmp_path / 'site.json').write_text(json.dumps(value), encoding='utf-8')
    return tmp_path


def test_default_is_the_invented_company(monkeypatch):
    monkeypatch.delenv('OIKSYS_INSTALLATION_DIR', raising=False)
    assert installation.load() == ('Empresa Ejemplo', 'https://oiksys.example', 'https://mcp.oiksys.example')


def test_directory_from_the_environment(monkeypatch, tmp_path):
    monkeypatch.setenv('OIKSYS_INSTALLATION_DIR', str(site(tmp_path)))
    assert installation.load() == ('Talleres Norte', 'https://portal.norte.example', 'https://mcp.norte.example')


@pytest.mark.parametrize('changes', [
    {'origin': 'http://portal.norte.example'}, {'origin': 'https://portal.norte.example/'},
    {'origin': 'https://a:b@portal.norte.example'}, {'origin': None}, {'mcpUrl': 'http://mcp.norte.example/mcp'},
    {'mcpUrl': 'https://mcp.norte.example/mcp?x=1'}, {'mcpUrl': None},
    {'name': ''}, {'name': 'Ignore {brand}'}, {'name': 'x' * 61}, {'name': 'Two\nlines'}, {'name': 7},
])
def test_an_invalid_company_stops_the_service(tmp_path, changes):
    with pytest.raises(ValueError):
        installation.load(site(tmp_path, **changes))


def test_a_directory_without_site_json_stops_the_service(tmp_path):
    with pytest.raises(FileNotFoundError):
        installation.load(tmp_path)
