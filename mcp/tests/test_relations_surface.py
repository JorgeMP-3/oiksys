"""Relations retain related IDs and always speak from the caller's perspective."""
import httpx
import json
import pytest
from sqlmodel import Session, select
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy
from plane_mcp.tools import work_items
from test_m2_tools import fake, invoke, P, I, E, ITEM, action_rows


def test_grouped_relations_retain_related_ids_and_use_an_explicit_cursor(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    requests = []
    def respond(request):
        requests.append(request)
        assert request.url.path == ITEM + 'relations/manage/'
        return httpx.Response(200, json={'blocking': [{'issue_id': E, 'project_id': P}],
                                       'relates_to': [{'issue_id': I, 'project_id': P}]})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    first = invoke(fake, 'list_relations', workspace_slug='demo', project_id=P, work_item_id=I, limit=1)
    assert first['results']['blocking'] == [{'issue_id': E, 'project_id': P}]
    assert first['total_count'] == 2 and first['next_cursor'] == 'offset:1'
    second = invoke(fake, 'list_relations', workspace_slug='demo', project_id=P,
                    work_item_id=I, limit=1, cursor=first['next_cursor'])
    assert second['results']['relates_to'] == [{'issue_id': I, 'project_id': P}]
    assert second['next_cursor'] is None and len(requests) == 2


def test_add_relation_reads_the_name_then_posts_in_the_callers_direction(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    requests = []
    def respond(request):
        requests.append(request)
        if request.method == 'GET' and request.url.path == ITEM:
            return httpx.Response(200, json={'id': I, 'name': 'Source item'})
        assert request.method == 'POST' and request.url.path == ITEM + 'relations/manage/'
        assert json.loads(request.content) == {'relation_type': 'blocking', 'issues': [E]}
        return httpx.Response(201, json=[{'issue_id': E, 'project_id': P, 'relation_type': 'blocking'}])
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(fake, 'add_relation', workspace_slug='demo', project_id=P,
                    work_item_id=I, relation_type='blocking', work_item_ids=[E])
    assert len(requests) == 2 and result['result'][0]['relation_type'] == 'blocking'
    assert result['undoable'] is False and action_rows()[0].entity_id == I


def test_unlink_is_logged_after_preview_and_delete_consent(fake, monkeypatch):
    work_items.register(fake.registry, fake.bridge)
    with Session(_engine) as session:
        policy = session.exec(select(AgentPolicy)).one()
        policy.allow_delete = True
        session.add(policy)
        session.commit()
    requests = []
    def respond(request):
        requests.append(request)
        if request.method == 'GET' and request.url.path == ITEM:
            return httpx.Response(200, json={'id': I, 'name': 'Source item'})
        if request.method == 'GET':
            return httpx.Response(200, json={'blocking': [{'issue_id': E, 'project_id': P}]})
        assert request.method == 'DELETE' and request.url.path == ITEM + 'relations/manage/'
        assert json.loads(request.content) == {'related_issue': E, 'relation_type': 'blocking'}
        return httpx.Response(204)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = dict(workspace_slug='demo', project_id=P, work_item_id=I, related_work_item_id=E, relation_type='blocking')
    preview = invoke(fake, 'remove_relation', **args)
    assert not action_rows()
    result = invoke(fake, 'remove_relation', **args, confirm_token=preview['confirm_token'])
    assert len(requests) == 5 and result['undoable'] is False
    row, = action_rows()
    assert row.status == 'applied' and row.entity_id == I and row.undo_kind is None


@pytest.mark.parametrize('cursor', ['50:1:0', 'offset:-1', 'offset:²'])
def test_relation_cursor_validation_has_an_english_error(fake, monkeypatch, cursor):
    work_items.register(fake.registry, fake.bridge)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(lambda request: httpx.Response(200, json={})))
    with pytest.raises(ToolError, match='Invalid relation cursor'):
        invoke(fake, 'list_relations', workspace_slug='demo', project_id=P, work_item_id=I, cursor=cursor)
