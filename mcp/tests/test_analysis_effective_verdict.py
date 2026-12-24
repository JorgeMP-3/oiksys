"""Native verdict authority survives OAuth/MCP compaction without another read."""
import pytest

from test_oauth import _register, _tokens, _call
from test_m3_tools import native, BASE, PROJECT
from test_m3_analysis_compact import wall_page
from plane_mcp.tools._analysis_review import public_readings


@pytest.mark.parametrize('tool,view', [('get_analysis_wall', None), ('get_analysis_wall_readings', None),
    ('get_analysis_workspace_wall', 'wall'), ('get_analysis_workspace_wall', 'readings')])
@pytest.mark.parametrize('detail', [False, True])
def test_wall_exposes_effective_class_and_provenance_without_relabeling_algorithm(client, native, tool, view, detail):
    page = wall_page()
    page['results'] = page['results'][:1]
    row = page['results'][0]
    algorithm = {'class': 'burning', 'cause': {'code': 'no_leads'}, 'trend': None, 'rule_version': 'algorithm.v1'}
    effective = dict(algorithm, **{'class': 'good', 'cause': None, 'rule_version': 'jev.v1',
        'source': 'jev', 'confidence': '0.610', 'jev_confidence': '0.610', 'run_id': 'run-1',
        'read_at': '2026-10-19T06:02:00Z', 'at': '2026-10-19T08:30:00Z',
        'age_seconds': 0, 'fallback_reason': None, 'algorithm_signal': algorithm})
    row['verdict'], row['effective_verdict'] = algorithm, effective
    expected = public_readings(effective)
    row['metrics'][0]['verdict'] = algorithm
    row['metrics'][0]['attention'] = {'at_stake': '123.00', 'reference': '20.00', 'quiet': False}
    workspace = tool == 'get_analysis_workspace_wall'
    prefix = '' if workspace else f'projects/{PROJECT}/'
    suffix = 'readings/' if view == 'readings' or tool == 'get_analysis_wall_readings' else ''
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/{prefix}analysis/user/wall/{suffix}')] = page
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args = {'workspace_slug': 'synthetic', 'project_ids': page['project_ids'], 'view': view} if workspace else BASE
    result = _call(client, token, tool, {**args, **({'detail': True} if detail else {'fields': ['verdict', 'attention']})})
    ad = result['results'][0]
    assert ad['verdict'] == (expected if detail else 'good')
    assert ad['effective_verdict'] == expected
    assert 'algorithm_verdict' not in ad
    if detail:
        assert ad['metrics'][0]['verdict'] == expected
        assert 'algorithm_verdict' not in ad['metrics'][0]
    else:
        assert ad['attention']['verdict'] == expected
        assert 'algorithm_verdict' not in ad['attention']
        assert ad['attention']['reason'].startswith('Jev: good')
    assert len(native['calls']) == 1


@pytest.mark.parametrize('detail', [False, True])
def test_ad_series_context_uses_effective_verdict_and_preserves_algorithm_benchmark(client, native, detail):
    algorithm = {'class': 'burning', 'cause': {'code': 'no_leads'}, 'benchmark': {'value': '20.00'}}
    effective = {'class': 'bad', 'source': 'jev', 'confidence': '0.610', 'read_at': '2026-10-19T06:02:00Z',
        'run_id': 'run-1', 'at': '2026-10-19T08:30:00Z', 'fallback_reason': None, 'algorithm_signal': algorithm}
    ad_id = '00000000-0000-0000-0000-000000000001'
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/ads/{ad_id}/series/')] = {
        'groups': [{'context': algorithm, 'effective_verdict': effective, 'series': []}]}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_analysis_series', {**BASE, 'ad_id': ad_id,
        'filters': {'period': 'last_7_days', 'include_context': '1'}, 'detail':detail})
    group = result['groups'][0]
    assert group['context' if detail else 'analysis_context'] == group['effective_verdict'] == public_readings(effective)
    assert 'algorithm_verdict' not in group
    assert len(native['calls']) == 1


@pytest.mark.parametrize('reason', ['low_confidence','stale_run','budget_exhausted'])
def test_algorithm_fallback_preserves_examined_jev_confidence_and_reason(client, native, reason):
    algorithm = {'class':'worsening', 'cause':None, 'trend':'worsening', 'rule_version':'algorithm.v1'}
    effective = {**algorithm, 'source':'algorithm', 'confidence':None, 'jev_confidence':'0.549',
        'run_id':'run-1', 'read_at':'2026-10-19T06:02:00Z', 'fallback_reason':reason, 'algorithm_signal':None}
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/')] = {
        'results':[{'id':'ad', 'verdict':algorithm, 'effective_verdict':effective}]}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    ad = _call(client, token, 'get_analysis_wall', {**BASE, 'fields':['verdict']})['results'][0]
    assert ad == {'id':'ad', 'verdict':'unknown', 'effective_verdict':public_readings(effective)}
    assert len(native['calls']) == 1


@pytest.mark.parametrize('detail', [False, True])
def test_absent_projection_never_exposes_the_retired_verdict(client, native, detail):
    page = {'schema':'analysis.wall.v1', 'results':[{'id':'ad', 'verdict':{'class':'burning'}}]}
    native['routes'][('GET', f'/api/v1/workspaces/synthetic/projects/{PROJECT}/analysis/user/wall/')] = page
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_analysis_wall', {**BASE,
        **({'detail':True} if detail else {'fields':['verdict']})})
    assert result == (public_readings(page) if detail else {'schema':'analysis.wall.v1', 'results':[{'id':'ad','verdict':'unknown'}]})


def test_retired_optional_fields_are_nullable_without_mutating_the_backend_payload():
    value = {"source": "jev", "class": "good", "fallback_reason": "legacy", "algorithm_signal": {"class": "bad"}}
    projected = public_readings({"ad": {"effective_verdict": value}, "groups": [{"effective_verdict": value}]})
    for reading in [projected["ad"]["effective_verdict"], projected["groups"][0]["effective_verdict"]]:
        assert reading == {**value, "fallback_reason": None, "algorithm_signal": None}
    assert value["algorithm_signal"] == {"class": "bad"}
    assert public_readings({"source": "jev", "class": "good"}) == {"source": "jev", "class": "good"}
