"""AV filtering through the personal, scoped MCP transport."""
import httpx
import pytest

from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import plane
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, action_rows, P, I, ROOT


@pytest.mark.parametrize('assignment', [I, 'me', 'other', 'unassigned'])
def test_filter_sends_all_av_conditions_without_extra_catalog_reads(fake, monkeypatch, assignment):
    work_items.register(fake.registry, fake.bridge)
    requests = []
    def respond(request):
        requests.append(request)
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        assert request.url.path == ROOT + 'work-items/filter/'
        assert request.url.params['recording_assignment'] == (fake.bridge.current_call().user_id
            if assignment == 'me' else assignment)
        assert request.url.params['platforms'] == 'instagram,youtube'
        assert request.url.params['has_sharepoint'] == 'false'
        assert request.url.params['cursor'] == '50:1:0'
        return httpx.Response(200, json={'results': [{'id': I, 'name': 'Synthetic video'}],
            'total_count': 2, 'next_page_results': True, 'next_cursor': '50:2:0'})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P,
        recording_assignment=assignment, platforms=['instagram', 'youtube'],
        has_sharepoint=False, cursor='50:1:0')
    assert len(requests) == 1 and not action_rows()
    assert result['total_count'] == 2 and result['next_cursor'] == '50:2:0'


def test_assignment_name_uses_the_scoped_member_catalog_once(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    paths = []
    def respond(request):
        paths.append(request.url.path)
        if request.url.path == ROOT + 'members/resolve/':
            return httpx.Response(200, json=[{'id': I, 'display_name': 'Synthetic member', 'role': 15}])
        assert request.url.path == ROOT + 'work-items/filter/'
        assert request.url.params['recording_assignment'] == I
        assert request.url.params['assignees'] == I
        assert 'has_sharepoint' not in request.url.params and 'platforms' not in request.url.params
        return httpx.Response(200, json={'results': [], 'total_count': 0, 'next_page_results': False})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P,
        assignee_ids=['Synthetic member'], recording_assignment='Synthetic member')
    assert paths == [ROOT + 'members/resolve/', ROOT + 'work-items/filter/']


@pytest.mark.parametrize('status', [400, 403, 404])
def test_backend_rejection_is_not_an_empty_successful_page(fake, monkeypatch, status):
    work_items.register(fake.registry, fake.bridge)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(
        lambda request: httpx.Response(status, json={'detail': 'native rejection'})))
    with pytest.raises(ToolError):
        invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, platforms=['web'])
    assert not action_rows()


def test_extra_filters_reach_server_together(fake, monkeypatch):
    from datetime import date
    work_items.register(fake.registry, fake.bridge)
    requests = []
    def respond(request):
        requests.append(request)
        return httpx.Response(200, json={'results': [], 'total_count': 0, 'next_page_results': False})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    invoke(fake, 'filter_work_items', workspace_slug='demo', project_id=P, model_name='Modelo sintético',
           video_type='Reel', publication_status='Publicado', format_value='Horizontal',
           recording_date=date(2026, 10, 30))
    params = requests[0].url.params
    assert all(params[key] == value for key, value in {
        'model_name': 'Modelo sintético', 'video_type': 'Reel', 'publication_status': 'Publicado',
        'format_value': 'Horizontal', 'recording_date': '2026-10-30'}.items())
