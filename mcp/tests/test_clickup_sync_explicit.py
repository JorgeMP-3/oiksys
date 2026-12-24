from types import SimpleNamespace

from plane_mcp.clickup_core import sync


def test_explicit_dry_run_accepts_closed_campaign_without_writes_or_cursor(monkeypatch):
    saved = []
    checkpoint = SimpleNamespace(data={'cursor_ms': 123}, save=lambda: saved.append(True))
    runner = sync.Sync(None, checkpoint, team_id='synthetic', space_ids=['s'], now=lambda: 456)
    preview = {'root_task_id': 'closed', 'project_id': 'p', 'project_name': 'Client',
               'would_create': {'pieces': 1}}
    records = [{'task': {'id': 'closed', 'status': {'type': 'closed'}}}]
    monkeypatch.setattr(sync, 'prepare', lambda *args, **kwargs:
                        (None, [], records, preview, {'existing': {}}))
    runner.select(['closed'])
    report = runner.apply(SimpleNamespace(apply=False))
    assert report['roots'][0]['action'] == 'created'
    assert report['por_cliente']['Client']['would_create']['pieces'] == 1
    assert checkpoint.data['cursor_ms'] == 123
    assert saved == []


def test_explicit_load_defers_without_timer_retry_and_preserves_cursor(monkeypatch):
    checkpoint = SimpleNamespace(data={'cursor_ms': 123}, save=lambda: None)
    called = []
    runner = sync.Sync(None, checkpoint, team_id='synthetic', space_ids=['s'], max_roots=1, now=lambda: 456)
    monkeypatch.setattr(runner, 'campaign', lambda key, *args, **kwargs:
                        called.append((key, kwargs['closed_ok'])))
    runner.select(['one', 'two'])
    report = runner.apply(SimpleNamespace(apply=True))
    assert called == [('one', True)]
    assert report['pending_task_ids'] == ['two']
    assert checkpoint.data['retry'] == {}
    assert checkpoint.data['cursor_ms'] == 123

    again = sync.Sync(None, checkpoint, team_id='synthetic', space_ids=['s'], now=lambda: 789)
    monkeypatch.setattr(again, 'campaign', lambda key, *args, **kwargs:
                        called.append((key, kwargs['closed_ok'])))
    again.select(['one', 'two'])
    assert again.apply(SimpleNamespace(apply=True))['pending_task_ids'] == []
    assert called[-2:] == [('one', True), ('two', True)]
    assert checkpoint.data['cursor_ms'] == 123
