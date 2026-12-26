"""Order-type tools use the permission-scoped piece API and action records."""
import json
import httpx
from plane_mcp import plane
from plane_mcp.tools import piece
from test_m2_tools import fake, invoke, action_rows, P, I, ITEM


def test_read_set_and_clear_order_type_share_the_piece_endpoint(fake, monkeypatch):
    piece.register(fake.registry, fake.bridge)
    current = {'order_type': ''}
    def respond(request):
        assert request.url.path == ITEM + 'piece/'
        if request.method == 'PATCH':
            current.update(json.loads(request.content))
        return httpx.Response(200, json=current)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    args = dict(workspace_slug='demo', project_id=P, work_item_id=I)
    assert invoke(fake, 'get_work_item_order_type', **args) == {'order_type': ''}
    assert invoke(fake, 'set_work_item_order_type', **args, order_type='modify_elements')['result'] == {'order_type': 'modify_elements'}
    assert invoke(fake, 'set_work_item_order_type', **args, order_type='')['result'] == {'order_type': ''}
    assert len(action_rows()) == 2
    assert all(row.status == 'applied' and row.undo_kind is None for row in action_rows())
