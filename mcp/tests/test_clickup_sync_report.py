from types import SimpleNamespace

import pytest
from plane_mcp.clickup_core import sync


@pytest.mark.parametrize('apply', [False, True])
def test_client_name_is_only_in_dry_run_report(monkeypatch, apply):
    checkpoint = SimpleNamespace(data={}, save=lambda: None)
    runner = sync.Sync(None, checkpoint, team_id='synthetic', space_ids=['space'])
    preview = {'root_task_id': 'task', 'project_id': 'project', 'project_name': 'Cliente'}
    records = [{'task': {'id': 'task'}}]
    snapshot = {'existing': {'task': {'archived_at': '2026-01-01'}}}
    monkeypatch.setattr(sync, 'prepare', lambda *args, **kwargs: (None, [], records, preview, snapshot))
    runner.campaign('task', SimpleNamespace(apply=apply), set(), None, None, None)
    report = runner.finish(apply)
    if apply:
        assert 'por_cliente' not in report
        assert 'project_name' not in report['roots'][0]
    else:
        assert report['roots'][0]['project_name'] == 'Cliente'
        assert report['por_cliente']['Cliente']['campaigns'] == 1
        assert report['por_cliente']['Cliente']['actions'] == {'destination_archived': 1}
