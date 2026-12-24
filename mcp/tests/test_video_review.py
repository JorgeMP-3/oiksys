"""Real MCP consent/confirmation/action plumbing for exact MP4 review."""
from uuid import uuid4
import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import plane
from plane_mcp.tools import video_review
from plane_mcp.config import get_settings
from test_m2_tools import fake, invoke, action_rows, P, I, E, ITEM

BASE = dict(workspace_slug='demo', project_id=P, work_item_id=I)


@pytest.fixture
def video(fake):
    video_review.register(fake.registry, fake.bridge)
    fake.records[ITEM + 'video-review/'] = {'issue_revision': 'one', 'current_video_asset_id': None,
                                         'default_reviewer': {'id': E, 'name': 'Reviewer'}}
    fake.records[ITEM + f'video-review/{E}/'] = {'video_review': {'asset_id': E, 'review_version': 1,
        'issue_revision': 'one', 'sha256': 'a'*64, 'permissions': {'can_decide': True}}}
    return fake


def test_upload_preserves_signed_fields_projects_host_and_records_action(video, monkeypatch):
    monkeypatch.setattr(get_settings(), 'plane_public_url', 'https://public.synthetic.test')
    fields = {'key': 'private/staging', 'policy': 'synthetic-policy', 'Content-Type': 'video/mp4'}
    def respond(request):
        assert request.headers['X-Api-Key'] == 'plane_api_synthetic'
        import json
        data = json.loads(request.content)
        assert data['size_bytes'] == 50_000_000 and data['mime_type'] == 'video/mp4'
        return httpx.Response(200, json={'asset_id': E, 'upload': {'url': 'https://api:8000/uploads', 'fields': fields}})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(video, 'prepare_work_item_video_upload', **BASE, request_id=str(uuid4()),
                    name='final.mp4', size_bytes=50_000_000, sha256='a'*64)
    assert result['result']['upload']['fields'] == fields
    assert result['result']['upload']['url'] == 'https://public.synthetic.test/uploads'
    assert action_rows()[0].tool == 'prepare_work_item_video_upload'


@pytest.mark.parametrize('tool,args,path', [
    ('submit_work_item_video_for_review', dict(asset_id=E, request_id=str(uuid4()), expected_issue_revision='one',
        expected_current_video_asset_id=None), ITEM + 'video-review/submit/'),
    ('decide_work_item_video_review', dict(asset_id=E, request_id=str(uuid4()), expected_review_version=1,
        expected_issue_revision='one', artifact_sha256='a'*64, decision='approve'), ITEM + f'video-review/{E}/decide/'),
])
def test_writes_require_confirmation_bind_state_and_record_native_payload(video, tool, args, path):
    preview = invoke(video, tool, **BASE, **args)
    assert preview['status'] == 'preview' and not video.mutations and not action_rows()
    result = invoke(video, tool, **BASE, **args, confirm_token=preview['confirm_token'])
    assert len(video.mutations) == 1 and video.mutations[0][:2] == ('POST', path)
    assert result['undoable'] is False and action_rows()[0].tool == tool


def test_newer_review_invalidates_confirmation_without_mutation(video):
    args = dict(asset_id=E, request_id=str(uuid4()), expected_review_version=1,
        expected_issue_revision='one', artifact_sha256='a'*64, decision='approve')
    preview = invoke(video, 'decide_work_item_video_review', **BASE, **args)
    video.records[ITEM + f'video-review/{E}/']['video_review']['review_version'] = 2
    with pytest.raises(ToolError, match='state changed'):
        invoke(video, 'decide_work_item_video_review', **BASE, **args, confirm_token=preview['confirm_token'])
    assert not video.mutations and not action_rows()


def test_changes_require_reason_before_preview(video):
    with pytest.raises(ToolError, match='reason'):
        invoke(video, 'decide_work_item_video_review', **BASE, asset_id=E, request_id=str(uuid4()),
            expected_review_version=1, expected_issue_revision='one', artifact_sha256='a'*64,
            decision='request_changes', reason='  ')
    assert not video.mutations


def test_attachment_compact_read_retains_the_review(video):
    review = {'asset_id': E, 'status': 'pending_review', 'sha256': 'a'*64, 'review_version': 1}
    video.collections[ITEM + 'attachments/'] = [{'id': E, 'attributes': {'name': 'final.mp4', 'type': 'video/mp4'},
        'video_review': review, 'is_uploaded': True}]
    assert invoke(video, 'get_work_item_attachment', **BASE, attachment_id=E)['video_review'] == review


def test_95_mb_plus_one_has_clear_error_and_never_reserves(video):
    with pytest.raises(ToolError, match='El vídeo supera 95 MB: comprímelo y vuelve a subirlo'):
        invoke(video, 'prepare_work_item_video_upload', **BASE, request_id=str(uuid4()),
               name='final.mp4', size_bytes=95_000_001, sha256='a'*64)
    assert not video.mutations and not action_rows()
    from pydantic import TypeAdapter, ValidationError
    with pytest.raises(ValidationError, match='El vídeo supera 95 MB'):
        TypeAdapter(video_review.VideoSize).validate_python(95_000_001)
    assert TypeAdapter(video_review.VideoSize).validate_python(95_000_000) == 95_000_000


from test_m3_tools import native
from test_oauth import _register, _tokens, _rpc


def test_mcp_rpc_advertises_95_mb_and_reports_compression_message(client, native):
    token = _tokens(client, _register(client), 'person-a')['access_token']
    catalog = _rpc(client, token, 'tools/list', {}).json()['result']['tools']
    tool = next(tool for tool in catalog if tool['name'] == 'prepare_work_item_video_upload')
    assert tool['inputSchema']['properties']['size_bytes']['maximum'] == 95_000_000
    result = _rpc(client, token, 'tools/call', {'name': 'prepare_work_item_video_upload',
        'arguments': {**BASE, 'request_id': str(uuid4()), 'name':'final.mp4',
                      'size_bytes':95_000_001, 'sha256':'a'*64}}).json()['result']
    assert result['isError']
    assert 'El vídeo supera 95 MB: comprímelo y vuelve a subirlo' in result['content'][0]['text']
    assert not any(r.method == 'POST' and 'video-review/uploads' in r.url.path for r in native['calls'])
