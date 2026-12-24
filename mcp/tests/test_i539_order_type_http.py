"""Exercise order-type tools through MCP and real Django/PostgreSQL HTTP."""
import os
import pytest
from test_m2_real_plane import real_plane

pytestmark = pytest.mark.skipif(os.environ.get('PLANE_MCP_REAL_PLANE') != '1', reason='owned Plane HTTP harness required')


def test_order_type_is_persisted_and_new_duplicates_are_clones(real_plane):
    fixture, call = real_plane.fixture, real_plane.call
    args = {key: fixture[key] for key in ('workspace_slug', 'project_id')}
    source = call('create_work_item_with_subitems', **args, fields={'name': 'VO Order type HTTP'},
                  subitems=['Meta', 'Web'])['result']['id']
    target = {**args, 'work_item_id': source}
    assert call('get_work_item_order_type', **target) == {'order_type': ''}
    for value in ('new_campaign', 'modify_elements', 'modify_price', 'clone', ''):
        saved = call('set_work_item_order_type', **target, order_type=value)
        assert saved['result'] == {'order_type': value} and saved['undoable'] is False
        assert call('get_work_item_order_type', **target) == {'order_type': value}
    call('set_work_item_order_type', **target, order_type='modify_elements')
    steps = call('list_work_item_steps', **target)['results']
    copied = call('duplicate_work_item', **target)
    clone = {**args, 'work_item_id': copied['result']['id']}
    assert call('get_work_item_order_type', **clone) == {'order_type': 'clone'}
    assert call('get_work_item_order_type', **target) == {'order_type': 'modify_elements'}
    assert call('list_work_item_steps', **target)['results'] == steps
