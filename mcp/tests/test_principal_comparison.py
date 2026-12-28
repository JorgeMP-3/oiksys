import json
import sqlite3
from types import SimpleNamespace

import httpx
import pytest

from plane_mcp import principal_comparison as command

PLANE = '11111111-1111-4111-8111-111111111111'
PERSON = '22222222-2222-4222-8222-222222222222'
GEN = '33333333-3333-4333-8333-333333333333'
SECRET = 'synthetic-secret-never-print'
OTHER = '44444444-4444-4444-8444-444444444444'


def exercise_cli(tmp_path, monkeypatch, capsys, *, rows=(PLANE,), target=None, failure=None, mismatch=False, unresolved_user=None):
    db = tmp_path / 'state.sqlite3'
    with sqlite3.connect(db) as conn:
        conn.execute('CREATE TABLE agentconnection (user_id TEXT)')
        conn.executemany('INSERT INTO agentconnection VALUES (?)', [(row,) for row in rows])
    before = db.read_bytes()
    monkeypatch.setattr(command, 'get_settings', lambda: SimpleNamespace(
        database_url='sqlite:///' + str(db), oiksys_bff_url='http://test', oiksys_bff_token=SECRET))

    def handler(request):
        if '/plane/' in request.url.path:
            if unresolved_user and request.url.path.endswith(unresolved_user):
                return httpx.Response(404)
            if target == 'bridge':
                return httpx.Response(404 if failure == '404' else 503)
            return httpx.Response(200, json={'schema_version': 'oiksys.plane-persona.v1', 'user_id': PERSON, 'generation': GEN})
        endpoint = 'reader' if '/identity/' in request.url.path else 'permissions'
        if endpoint == target:
            if failure == 'timeout':
                raise httpx.ReadTimeout('sensitive url and fixture identity ' + PERSON, request=request)
            if failure == 'unavailable':
                raise httpx.ConnectError('sensitive fixture', request=request)
            if failure == 'scope_forbidden':
                return httpx.Response(403, json={'error': {'code': 'scope_forbidden', 'message': SECRET}})
            if failure == 'proxy_403':
                return httpx.Response(403, text='<html>proxy ' + SECRET + '</html>')
            if failure == 'malformed':
                return httpx.Response(200, text='not-json ' + SECRET)
            if failure == 'inactive':
                return httpx.Response(200, json={'schema_version': 'oiksys.mcp-person.v1', 'user_id': PERSON, 'status': 'inactive'})
            if failure == 'bad_contract':
                return httpx.Response(200, json={'schema_version': 'wrong'})
            if failure == 'other_403':
                return httpx.Response(403, json={'error': {'code': 'other'}})
            return httpx.Response({'401': 401, '404': 404, '5xx': 503}[failure])
        if endpoint == 'reader':
            return httpx.Response(200, json={'schema_version': 'oiksys.mcp-person.v1', 'user_id': PERSON,
                'status': 'active', 'member_type': 'team', 'display_name': 'Synthetic', 'agents_generation': GEN,
                'plane': {'linked': True, 'plane_user_id': PERSON if mismatch else PLANE, 'generation': GEN}})
        return httpx.Response(200, headers={'etag': '"fixture"'}, json={'schema_version': 'oiksys.permisos.v1',
            'user_id': PERSON, 'member_type': 'team', 'permisos': {}, 'role': 'team'})

    client_class = httpx.AsyncClient
    monkeypatch.setattr(command.httpx, 'AsyncClient', lambda **kwargs: client_class(
        **kwargs, transport=httpx.MockTransport(handler)))
    rc = command.main()
    captured = capsys.readouterr()
    counts = json.loads(captured.out)
    assert not captured.err
    assert all(value not in captured.out for value in (SECRET, PLANE, PERSON, GEN, OTHER, 'http://test'))
    assert db.read_bytes() == before
    return rc, counts


def test_cli_pass_requires_complete_match(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys)
    assert rc == 0
    assert (counts['total'], counts['compared'], counts['match'], counts['nothing_compared']) == (1, 1, 1, 0)
    assert counts['reader_error'] == 0


@pytest.mark.parametrize('rows', [(), ('person:' + PERSON,)])
def test_cli_empty_or_only_person_fails(tmp_path, monkeypatch, capsys, rows):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, rows=rows)
    assert rc != 0 and counts['nothing_compared'] == 1 and counts['compared'] == 0


@pytest.mark.parametrize('invalid', ['invalid', '', None, 'PERSON:' + PERSON])
def test_cli_invalid_legacy_fails(tmp_path, monkeypatch, capsys, invalid):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, rows=(invalid,))
    assert rc != 0 and counts['invalid_legacy_subject'] == 1


def test_cli_unresolved_bridge_fails_even_with_a_match(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, rows=(PLANE, OTHER), unresolved_user=OTHER)
    assert rc != 0 and counts['legacy_unresolved'] == 1 and counts['match'] == 1


def test_cli_invalid_legacy_fails_even_with_a_match(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, rows=(PLANE, 'invalid'))
    assert rc != 0 and counts['invalid_legacy_subject'] == 1 and counts['match'] == 1


def test_cli_bridge_error_fails(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, target='bridge', failure='5xx')
    assert rc != 0 and counts['reader_error'] == 1 and counts['internal_error'] == 1


def test_cli_mismatch_fails(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, mismatch=True)
    assert rc != 0 and counts['mismatch_link'] == 1 and counts['compared'] == 1


@pytest.mark.parametrize('target', ['reader', 'permissions'])
@pytest.mark.parametrize('failure', command.REASONS)
def test_cli_reader_reasons(tmp_path, monkeypatch, capsys, target, failure):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, target=target, failure=failure)
    assert rc != 0 and counts['reader_error'] == 1 and counts[target + '_' + failure] == 1
    assert counts['inactive'] == 0
    assert sum(counts[target + '_' + reason] for reason in command.REASONS) == 1



@pytest.mark.parametrize('target', ['reader', 'permissions'])
def test_cli_rejected_valid_json_is_malformed(tmp_path, monkeypatch, capsys, target):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, target=target, failure='bad_contract')
    assert rc != 0 and counts[target + '_malformed'] == 1


@pytest.mark.parametrize('target', ['reader', 'permissions'])
def test_cli_non_scope_json_403_is_proxy_403(tmp_path, monkeypatch, capsys, target):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, target=target, failure='other_403')
    assert rc != 0 and counts[target + '_proxy_403'] == 1


def test_cli_explicit_inactive_fails_closed(tmp_path, monkeypatch, capsys):
    rc, counts = exercise_cli(tmp_path, monkeypatch, capsys, target='reader', failure='inactive')
    assert rc != 0 and counts['inactive'] == 1 and counts['reader_404'] == 0


def test_cli_internal_error_fails_without_disclosing_details(monkeypatch, capsys):
    monkeypatch.setattr(command, 'get_settings', lambda: (_ for _ in ()).throw(ValueError(SECRET)))
    assert command.main() != 0
    output = capsys.readouterr()
    assert json.loads(output.out)['internal_error'] == 1
    assert SECRET not in output.out and not output.err
