"""Designer tools cross OAuth/MCP and the native Plane HTTP boundary."""
import json
import time
import uuid
import pytest

from test_m3_tools import native, BASE, ITEM, AD  # noqa: F401
from test_m2_tools import fake  # noqa: F401
from test_oauth import _call, _register, _tokens, _rpc

ITEM_BASE = {**BASE, 'work_item_id': ITEM}
PACK = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/issues/{ITEM}/grapheus/campaign-pack/"
OFFER = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/work-items/{ITEM}/offer/"


def sheet():
    return {'schema_version': 'offer-sheet.v1', 'data': {'monthly_payment': '252.10'}, 'provenance': {},
            'offer_type': 'vn', 'calculations': {'derived': {}}, 'revision': 1}


def native_legal(text=None):
    return {'template_id': 'native-template' if text else None, 'revision': 1 if text else 0,
            'offer_revision': 1,
            'headline': 'Línea literal del backend' if text else None, 'legal': text,
            'missing': [], 'unmet': [], 'checks': []}


@pytest.mark.parametrize('mismatch', [False, True])
def test_provided_legal_pack_and_both_reads_preserve_exact_literal_and_same_revision(client, native, mismatch):
    text = '  TAE: 10,85 %. CO₂ Škoda ‑ condiciones “literales”.  '
    checks = [{'code': 'provided_legal_mismatch', 'field': 'tae_pct', 'declared': '9.95',
               'calculated': '10.85', 'against': 'calculated'}] if mismatch else []
    native['routes'][('GET', PACK)] = {'schema_version': 'grapheus-campaign-pack.v1'}
    native['routes'][('GET', OFFER)] = {**sheet(), 'revision': 7, 'data': {'provided_legal': text},
        'provenance': {'provided_legal': {'source': 'attachment', 'status': 'confirmed'}},
        'calculations': {'derived': {}, 'checks': checks}}
    native['routes'][('GET', OFFER + 'legal/')] = {**native_legal(text), 'offer_revision': 7,
        'legal_source': 'provided', 'provided': text, 'generated': native_legal('Generado aparte.'), 'checks': checks}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
    assert result['offer']['legal'] == result['offer']['provided'] == text
    assert result['offer']['legal_source'] == 'provided'
    assert result['offer']['legal_status'] == ('descuadre' if mismatch else 'aportado')
    assert result['offer']['revision'] == result['offer_ref']['revision'] == 7
    assert result['offer'] == _call(client, token, 'get_offer_sheet', ITEM_BASE)
    legal = _call(client, token, 'get_offer_legal', ITEM_BASE)
    assert legal['legal'] == text and legal['offer_revision'] == 7
    assert legal['legal_status'] == result['offer']['legal_status']
    assert bool(result['warnings']) is mismatch


@pytest.mark.parametrize('legal_text', [None, 'Legal literal del backend, emisiones CO₂.'])
def test_pack_reuses_offer_read_and_preserves_literal_legal_and_absence(client, native, legal_text):
    native['routes'][('GET', PACK)] = {'schema_version': 'grapheus-campaign-pack.v1',
        'briefing': {'value': {'briefing': None}}, 'kit': {'value': None},
        'resources': {'value': []}, 'formats': {'value': []}}
    native['routes'][('GET', OFFER)] = sheet()
    native['routes'][('GET', OFFER + 'legal/')] = native_legal(legal_text)
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
    assert result['schema_version'] == 'grapheus-campaign-pack.v1'
    offer = result['offer']
    assert offer['fields']['monthly_payment']['display'] == '252,10 €/mes'
    assert offer['legal'] == legal_text
    assert offer['legal_status'] == ('generado' if legal_text else 'sin_plantilla')
    assert offer['headline'] == native_legal(legal_text)['headline']
    assert offer == _call(client, token, 'get_offer_sheet', ITEM_BASE)
    assert result['offer_ref'] == {'work_item_id': ITEM, 'revision': 1, 'schema_version': 'offer-sheet.v1'}
    assert result['warnings'] == ([] if legal_text else [{'code': 'offer_requires_review',
        'legal_status': 'sin_plantilla', 'has_checks': False, 'has_doubts': False}])
    assert result['kit']['value'] is None
    assert all(request.method == 'GET' for request in native['calls'])
    assert len(json.dumps(result, ensure_ascii=False).encode()) <= 65536


@pytest.mark.parametrize('changes', [1, 2])
def test_pack_inherits_the_offer_retry_and_never_returns_a_mixed_pair(client, native, monkeypatch, changes):
    import httpx
    from plane_mcp import plane
    native['routes'][('GET', PACK)] = {'schema_version': 'grapheus-campaign-pack.v1'}
    native['routes'][('GET', OFFER)] = {**sheet(), 'data': {'model': 'T-Roc'}}
    native['routes'][('GET', OFFER + 'legal/')] = native_legal('Legal del T-Roc.')
    original = plane.transport.handler
    legal_reads = 0
    def respond(request):
        nonlocal legal_reads
        if request.url.path == OFFER + 'legal/':
            legal_reads += 1
            if legal_reads <= changes:
                revision = legal_reads + 1
                native['routes'][('GET', OFFER)] = {**sheet(), 'revision': revision, 'data': {'model': 'Golf'}}
                native['routes'][('GET', OFFER + 'legal/')] = {**native_legal('Legal del Golf.'), 'offer_revision': revision}
        return original(request)
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    token = _tokens(client, _register(client), 'person-a')['access_token']
    if changes == 1:
        result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
        assert result['offer']['data']['model'] == 'Golf'
        assert result['offer']['legal'] == 'Legal del Golf.'
        assert result['offer']['revision'] == result['offer_ref']['revision'] == 2
    else:
        result = _rpc(client, token, 'tools/call', {'name': 'get_grapheus_campaign_pack', 'arguments': ITEM_BASE}).json()['result']
        assert result['isError'] and 'offer_changed_during_read' in json.dumps(result)
        assert 'Legal del Golf.' not in json.dumps(result)
    assert legal_reads == 2


@pytest.mark.parametrize('status', [403, 404])
def test_pack_denied_by_plane_never_reads_offer(client, native, status):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    native['status'] = status
    result = _rpc(client, token, 'tools/call', {'name': 'get_grapheus_campaign_pack', 'arguments': ITEM_BASE}).json()['result']
    assert result['isError']
    assert [r.url.path for r in native['calls']] == [PACK]
    assert 'must not be disclosed' not in json.dumps(result)


def test_oversized_offer_becomes_reference_without_shortening_literals(client, native):
    native['routes'][('GET', PACK)] = {'schema_version': 'grapheus-campaign-pack.v1'}
    native['routes'][('GET', OFFER)] = {**sheet(), 'data': {'model': 'é' * 16000}}
    native['routes'][('GET', OFFER + 'legal/')] = native_legal()
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
    assert result['offer'] is None
    assert result['offer_read']['tool'] == 'get_offer_sheet'
    assert result['offer_ref']['revision'] == 1
    assert len(json.dumps(result, ensure_ascii=False).encode()) < 65536


def test_pack_80_plus_piece_selection_keeps_all_reads_within_total_budget(client, native):
    from plane_mcp.tools._grapheus_pack import with_offer
    from plane_mcp.tools._grapheus_external import Candidate
    from pydantic import TypeAdapter, ValidationError
    arguments = {**ITEM_BASE, 'workspace_slug': 'w' * 100}
    base = f"/api/v1/workspaces/{arguments['workspace_slug']}/projects/{BASE['project_id']}/"
    versions = [str(uuid.uuid4()) for _ in range(100)]
    pack = {'schema_version': 'grapheus-campaign-pack.v1',
        'briefing': {'value': {'briefing_text': 'x' * 11000},
            'reference': base + f'issues/{ITEM}/grapheus/briefing/'},
        'kit': {'value': None, 'omitted': 'size_limit', 'reference': base + f'grapheus/resource-kits/{AD}/'},
        'resources': {'value': None, 'omitted': 'size_limit', 'reference': [
            {'version_id': version, 'path': base + f'grapheus/resources/{version}/'} for version in versions]}}
    offer = {'revision': 1, 'schema_version': 'offer-sheet.v1', 'legal_status': 'generado', 'legal': 'é' * 5000}
    result = with_offer(pack, offer, ITEM, arguments)
    assert len(json.dumps(result, ensure_ascii=False).encode()) <= 65536
    assert [ref['arguments']['version_id'] for ref in result['resources_read']] == versions
    assert result['kit_read']['arguments']['version_id'] == AD
    assert result['briefing']['value'] is None
    assert result['briefing_read']['arguments'] == {**arguments, 'detail': True}
    assert result['offer'] is None or result['offer']['legal'] == offer['legal']
    if result['offer'] is None:
        assert result['offer_read']['tool'] == 'get_offer_sheet'
    with pytest.raises(ValidationError):
        TypeAdapter(Candidate).validate_python({**candidate(), 'resource_version_ids': versions[:21]})


@pytest.mark.parametrize('expired', [False, True])
def test_download_returns_complete_signed_url_and_rejects_expiry(client, native, expired):
    base = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/grapheus/resources/{AD}/"
    signed_path = f"/api/workspaces/synthetic/projects/{BASE['project_id']}/grapheus/resources/{AD}/download/?token=" + 'x' * 900
    native['routes'][('GET', base + 'download-url/')] = {
        'schema_version': 'grapheus-resource-download.v1', 'version_id': AD,
        'download_path': signed_path, 'expires_at': int(time.time()) + (-1 if expired else 119),
        'expires_in': 120, 'sha256': 'a' * 64, 'bytes': 1234, 'mime': 'font/otf'}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args = {**BASE, 'version_id': AD}
    if expired:
        result = _rpc(client, token, 'tools/call', {'name': 'download_grapheus_resource', 'arguments': args}).json()['result']
        assert result['isError']
        assert 'x' * 900 not in json.dumps(result)
    else:
        result = _call(client, token, 'download_grapheus_resource', args)
        assert result['url'] == 'http://localhost:3000' + signed_path
        assert set(result) == {'url', 'schema_version', 'version_id', 'expires_at', 'expires_in', 'sha256', 'bytes', 'mime'}


def candidate():
    return {'source_asset_id': AD, 'source_sha256': 'a' * 64, 'kit_version_id': AD,
        'resource_version_ids': [AD], 'format_key': '1080x1080',
        'provenance': {'human_actor_id': AD, 'agent': 'chatgpt', 'tool': 'Illustrator'}}


@pytest.mark.parametrize("finding_count", [1, 2, 64])
def test_check_returns_failure_coordinates_without_recording_or_submitting(client, native, finding_count):
    from plane_mcp.models import AgentAction
    from plane_mcp.db import _engine
    from sqlmodel import Session, select
    path = PACK.replace('campaign-pack/', 'external-masters/check/')
    qa = {'schema_version': 'external-master.v1', 'status': 'failed', 'source_sha256': 'a' * 64,
        'approval_required': True, 'findings': [{'code': 'outside_safe_area', 'element_id': 'legal',
            'line': 7, 'column': 3, 'region': {'x': 0, 'y': 0, 'width': 100, 'height': 30}}]}
    qa['findings'] = [{**qa['findings'][0], 'element_id': f'field-{i}', 'line': i + 1}
                      for i in range(finding_count)]
    native['routes'][('POST', path)] = qa
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'check_grapheus_candidate', {**ITEM_BASE, 'body': candidate()})
    assert result == qa
    assert native['calls'][-1].url.path == path
    with Session(_engine) as session:
        assert not session.exec(select(AgentAction)).all()


def test_submit_requires_bound_one_use_confirmation_and_records_action(client, native):
    native['routes'][('GET', PACK.replace('campaign-pack/', 'briefing/'))] = {'issue_revision': 'rev-1'}
    path = PACK.replace('campaign-pack/', 'external-masters/submit/')
    native['routes'][('POST', path)] = {'schema_version': 'grapheus-http.v1', 'execution_id': AD, 'status': 'pending'}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args = {**ITEM_BASE, 'body': candidate(), 'request_id': AD, 'expected_revision': 'rev-1'}
    preview = _call(client, token, 'submit_grapheus_external_master', args)
    assert preview['status'] == 'preview'
    assert not any(r.method == 'POST' for r in native['calls'])
    result = _call(client, token, 'submit_grapheus_external_master', {**args, 'confirm_token': preview['confirm_token']})
    assert result['result']['status'] == 'pending' and result['undoable'] is False
    assert result['action_id']
    assert json.loads(native['calls'][-1].content) == {**candidate(), 'request_id': AD, 'expected_revision': 'rev-1', 'confirmed': True}
    assert native['calls'][-1].url.path == path
    replay = _rpc(client, token, 'tools/call', {'name': 'submit_grapheus_external_master',
        'arguments': {**args, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert replay['isError']


@pytest.mark.parametrize('tool,extra,levels,allowed', [
    ('get_grapheus_campaign_pack', {}, {'work': 'none', 'grapheus': 'read'}, False),
    ('get_grapheus_campaign_pack', {}, {'work': 'read', 'grapheus': 'none'}, False),
    ('download_grapheus_resource', {'version_id': AD}, {'grapheus': 'none'}, False),
    ('check_grapheus_candidate', {'body': candidate()}, {'grapheus': 'read'}, True),
    ('submit_grapheus_external_master', {'body': candidate(), 'request_id': AD, 'expected_revision': 'rev'}, {'grapheus': 'read'}, False),
    ('prepare_grapheus_external_master_upload', {'request_id': AD, 'name': 'master.svg', 'size_bytes': 30, 'sha256': 'a' * 64}, {'grapheus': 'read'}, False),
])
def test_designer_tools_obey_live_consent_before_plane_io(client, native, tool, extra, levels, allowed):
    from sqlmodel import Session, select
    from plane_mcp.models import AgentConnection
    from plane_mcp.db import _engine
    token = _tokens(client, _register(client), 'person-a')['access_token']
    with Session(_engine) as session:
        connection = session.exec(select(AgentConnection)).one()
        connection.levels = json.dumps(levels)
        session.add(connection)
        session.commit()
    args = {**ITEM_BASE, **extra}
    if tool == 'download_grapheus_resource':
        args.pop('work_item_id')
    result = _rpc(client, token, 'tools/call', {'name': tool, 'arguments': args}).json()['result']
    assert bool(result.get('isError')) is not allowed
    assert bool(native['calls']) is allowed


@pytest.mark.parametrize('change', ['candidate', 'revision'])
def test_submit_confirmation_rejects_changed_arguments_or_piece(client, native, change):
    briefing_path = PACK.replace('campaign-pack/', 'briefing/')
    native['routes'][('GET', briefing_path)] = {'issue_revision': 'rev-1'}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    args = {**ITEM_BASE, 'body': candidate(), 'request_id': AD, 'expected_revision': 'rev-1'}
    preview = _call(client, token, 'submit_grapheus_external_master', args)
    if change == 'candidate':
        args['body']['source_sha256'] = 'b' * 64
    else:
        native['routes'][('GET', briefing_path)] = {'issue_revision': 'rev-2'}
    result = _rpc(client, token, 'tools/call', {'name': 'submit_grapheus_external_master',
        'arguments': {**args, 'confirm_token': preview['confirm_token']}}).json()['result']
    assert result['isError']
    assert not any(r.method == 'POST' for r in native['calls'])


def test_direct_upload_returns_complete_signed_fields_without_file_bytes(client, native):
    path = PACK.replace('campaign-pack/', 'external-masters/uploads/')
    upload = {'url': 'http://api:8000/uploads/', 'fields': {'policy': 'p' * 1800, 'signature': 's' * 800}, 'expires_in': 300}
    native['routes'][('POST', path)] = {'schema_version': 'external-master-upload.v1',
        'source_asset_id': AD, 'upload': upload, 'max_size_bytes': 1000000}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'prepare_grapheus_external_master_upload', {**ITEM_BASE,
        'request_id': AD, 'name': 'master.svg', 'size_bytes': 30, 'sha256': 'a' * 64})
    assert result['result']['upload'] == {**upload, 'url': 'http://localhost:3000/uploads/'}
    assert json.loads(native['calls'][-1].content)['mime'] == 'image/svg+xml'
    assert result['action_id'] and result['undoable'] is False


def test_read_only_post_cannot_submit_or_upload(fake):
    import asyncio
    from mcp.server.mcpserver.exceptions import ToolError
    base = PACK.replace('campaign-pack/', 'external-masters/')
    for suffix, method, area in [('submit/', 'POST', 'grapheus'), ('uploads/', 'POST', 'grapheus'),
                                 ('check/', 'PATCH', 'grapheus'), ('check/', 'POST', 'work')]:
        with pytest.raises(ToolError, match='limited'):
            asyncio.run(fake.bridge.api(base + suffix, method=method, area=area, read_only_post=True))
    assert fake.requests == []
    with pytest.raises(ToolError, match='limited'):
        asyncio.run(fake.bridge.api(base.replace('/issues/', '/work-items/') + 'check/',
            method='POST', area='grapheus', read_only_post=True))


def test_candidate_provenance_tool_enum_matches_h1_and_rejects_free_text(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    tool = next(row for row in _rpc(client, token, 'tools/list').json()['result']['tools']
        if row['name'] == 'check_grapheus_candidate')
    schema = tool['inputSchema']
    provenance = schema['$defs']['Provenance']
    assert set(provenance['properties']['tool']['enum']) == {'Illustrator', 'Figma', 'Canva', 'svg', 'Inkscape', 'Affinity'}
    body = candidate()
    body['provenance']['tool'] = 'unspecified editor'
    result = _rpc(client, token, 'tools/call', {'name': 'check_grapheus_candidate',
        'arguments': {**ITEM_BASE, 'body': body}}).json()['result']
    assert result['isError']
    assert native['calls'] == []


@pytest.mark.parametrize('operation', ['check', 'uploads', 'submit'])
def test_external_master_http_paths_match_h1_native_declarations(client, native, operation):
    import ast
    import os
    from pathlib import Path
    source = Path(os.environ.get('PLANE_GRAPHEUS_ROUTES',
        str(Path(__file__).resolve().parent.parent.parent.parent / 'plane/overlay-api/adds/apps/api/plane/api/urls/grapheus.py')))
    if not source.is_file():
        pytest.skip('Native Grapheus routes require the repository or PLANE_GRAPHEUS_ROUTES')
    tree = ast.parse(source.read_text())
    route = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'route')
    default = route.args.kw_defaults[next(i for i, arg in enumerate(route.args.kwonlyargs) if arg.arg == 'prefix')]
    assert isinstance(default, ast.Name) and default.id == 'item'
    prefix = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign)
        and any(isinstance(target, ast.Name) and target.id == 'item' for target in node.targets))
    suffix = f'external-masters/{operation}/'
    declaration = next((node for node in ast.walk(tree) if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name) and node.func.id == 'route' and node.args
        and isinstance(node.args[0], ast.Constant) and node.args[0].value == suffix), None)
    if declaration is None:
        pytest.skip('H1 external-master endpoints are not integrated into this snapshot yet')
    assert not any(keyword.arg == 'prefix' for keyword in declaration.keywords)
    expected = '/api/v1/' + prefix.replace('<str:slug>', 'synthetic').replace('<uuid:project_id>', BASE['project_id']).replace('<uuid:issue_id>', ITEM) + suffix
    native['routes'][('GET', PACK.replace('campaign-pack/', 'briefing/'))] = {'issue_revision': 'rev-1'}
    native['routes'][('POST', expected)] = {'upload': {'url': 'http://api:8000/upload/', 'fields': {'policy': 'signed'}}}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    if operation == 'check':
        _call(client, token, 'check_grapheus_candidate', {**ITEM_BASE, 'body': candidate()})
    elif operation == 'uploads':
        _call(client, token, 'prepare_grapheus_external_master_upload', {**ITEM_BASE,
            'request_id': AD, 'name': 'master.svg', 'size_bytes': 30, 'sha256': 'a' * 64})
    else:
        args = {**ITEM_BASE, 'body': candidate(), 'request_id': AD, 'expected_revision': 'rev-1'}
        preview = _call(client, token, 'submit_grapheus_external_master', args)
        _call(client, token, 'submit_grapheus_external_master', {**args, 'confirm_token': preview['confirm_token']})
    assert native['calls'][-1].method == 'POST'
    assert native['calls'][-1].url.path == expected


@pytest.mark.parametrize('member_count', [74, 80])
def test_omitted_sections_name_executable_full_read_tools(client, native, member_count):
    versions = [str(uuid.uuid4()) for _ in range(member_count)]
    project_base = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/grapheus/"
    briefing_path = f"/api/v1/workspaces/synthetic/projects/{BASE['project_id']}/issues/{ITEM}/grapheus/briefing/"
    kit_path = project_base + f'resource-kits/{AD}/'
    resource_paths = [project_base + f'resources/{version}/' for version in versions]
    pack = {'schema_version': 'grapheus-campaign-pack.v1',
        'briefing': {'value': None, 'omitted': 'size_limit', 'reference': briefing_path},
        'kit': {'value': None, 'omitted': 'size_limit', 'reference': kit_path},
        'resources': {'value': None, 'omitted': 'size_limit', 'reference': [
            {'version_id': version, 'path': path} for version, path in zip(versions, resource_paths)]}}
    native['routes'][('GET', PACK)] = pack
    native['routes'][('GET', OFFER)] = sheet()
    native['routes'][('GET', OFFER + 'legal/')] = native_legal()
    marker = 'é' * 700
    native['routes'][('GET', briefing_path)] = {'briefing': {'briefing_text': marker}}
    members = [{'version_id': version, 'title': 'é' * 160} for version in versions]
    native['routes'][('GET', kit_path)] = {'kit': {'title': marker, 'version_id': AD, 'members': members}}
    for version, path in zip(versions, resource_paths):
        native['routes'][('GET', path)] = {'resource': {'title': marker, 'version_id': version}}
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
    assert result['briefing_read'] == {'tool': 'get_grapheus_briefing', 'arguments': {**ITEM_BASE, 'detail': True}}
    assert result['kit_read'] == {'tool': 'get_grapheus_resource_kit', 'arguments': {**BASE, 'version_id': AD, 'detail': True}}
    assert result['resources_read'] == [{'tool': 'get_grapheus_resource', 'arguments': {**BASE,
        'version_id': version, 'detail': True}} for version in versions]
    full_kit = _call(client, token, result['kit_read']['tool'], result['kit_read']['arguments'])
    assert full_kit['kit']['members'] == members
    for key in ('briefing', 'kit', 'resources'):
        assert result[key] == pack[key]
    for reference, key, field in [(result['briefing_read'], 'briefing', 'briefing_text'),
            (result['kit_read'], 'kit', 'title'),
            *((reference, 'resource', 'title') for reference in
              (result['resources_read'][0], result['resources_read'][-1]))]:
        full = _call(client, token, reference['tool'], reference['arguments'])
        assert full[key][field] == marker
    assert all(request.method == 'GET' for request in native['calls'])
    assert len(json.dumps(result, ensure_ascii=False).encode()) <= 65536

@pytest.mark.parametrize('legal_text', [None, 'Legal literal CO₂.'])
def test_pack_keeps_native_price_warning_when_it_adds_offer_diagnostics(client, native, legal_text):
    native['routes'][('GET', PACK)] = {'schema_version': 'grapheus-campaign-pack.v1',
        'warnings': ['offer_price_unverified']}
    native['routes'][('GET', OFFER)] = sheet()
    native['routes'][('GET', OFFER + 'legal/')] = native_legal(legal_text)
    token = _tokens(client, _register(client), 'person-a')['access_token']
    result = _call(client, token, 'get_grapheus_campaign_pack', ITEM_BASE)
    assert {'code': 'offer_price_unverified'} in result['warnings']
    assert any(w['code'] == 'offer_requires_review' for w in result['warnings']) == (legal_text is None)
