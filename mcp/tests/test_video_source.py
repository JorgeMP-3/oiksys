from uuid import uuid4
import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp import plane
from test_video_review import video, BASE
from test_m2_tools import fake, invoke, action_rows, E, ITEM

POLICY = 'work-item-video-source.v1'


def test_source_read_is_free_and_preserves_receipt(video):
    path = ITEM + f'video-review/{E}/source/'
    receipt = {'schema_version': POLICY, 'source': {'source_manifest_sha256': 'c'*64}}
    video.records[path] = receipt
    assert invoke(video, 'get_work_item_video_source', **BASE, video_asset_id=E) == receipt
    assert not video.mutations and not action_rows()


@pytest.mark.parametrize('kind,mime,size', [('project', 'application/json', 10),
    ('data', 'application/zip', 10), ('data', 'application/json', 262145)])
def test_prepare_rejects_wrong_kind_mime_or_size_without_io(video, kind, mime, size):
    with pytest.raises(ToolError):
        invoke(video, 'prepare_work_item_video_source_upload', **BASE, video_asset_id=E,
            kind=kind, mime_type=mime, size_bytes=size, request_id=str(uuid4()),
            name='datos.json', sha256='a'*64)
    assert not video.requests and not action_rows()


def test_source_signed_upload_preserves_one_object_fields(video, monkeypatch):
    fields = {'key': 'one-private-object', 'policy': 'signed', 'Content-Type': 'application/zip'}
    def respond(request):
        assert request.url.params['policy'] == POLICY and request.method == 'POST'
        return httpx.Response(200, json={'schema_version': POLICY, 'asset_id': E,
            'upload': {'url': 'https://storage.synthetic.test/post', 'fields': fields, 'expires_in': 300}})
    monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
    result = invoke(video, 'prepare_work_item_video_source_upload', **BASE, video_asset_id=E, kind='project',
        mime_type='application/zip', size_bytes=50_000_000, request_id=str(uuid4()), name='proyecto.zip', sha256='a'*64)
    assert result['result']['upload']['fields'] == fields and result['result']['upload']['expires_in'] == 300
    assert len(action_rows()) == 1


def test_source_submit_confirmation_binds_the_three_identifiers_anchors_and_policy(video):
    project, data = str(uuid4()), str(uuid4())
    current = video.records[ITEM + f'video-review/{E}/']
    current.update(source={'assets': {'project': {'asset_id': project}, 'data': {'asset_id': data}}},
        form={'offer': {'revision': 2}})
    args = dict(asset_id=E, request_id=str(uuid4()), expected_issue_revision='one',
        expected_current_video_asset_id=None, policy=POLICY, source_project_asset_id=project, source_data_asset_id=data)
    preview = invoke(video, 'submit_work_item_video_for_review', **BASE, **args)
    assert not video.mutations and preview['preview']['offer']['revision'] == 2
    current['form']['offer']['revision'] = 3
    with pytest.raises(ToolError, match='state changed'):
        invoke(video, 'submit_work_item_video_for_review', **BASE, **args, confirm_token=preview['confirm_token'])
    assert not video.mutations
    preview = invoke(video, 'submit_work_item_video_for_review', **BASE, **args)
    invoke(video, 'submit_work_item_video_for_review', **BASE, **args, confirm_token=preview['confirm_token'])
    request = video.requests[-1]
    assert request.url.params['policy'] == POLICY
    assert video.mutations[-1][2]['source_data_asset_id'] == data


def test_missing_source_member_cannot_fall_back_to_normal_submission(video):
    with pytest.raises(ToolError):
        invoke(video, 'submit_work_item_video_for_review', **BASE, asset_id=E, request_id=str(uuid4()),
            expected_issue_revision='one', expected_current_video_asset_id=None, policy=POLICY, source_project_asset_id=str(uuid4()))
    assert not video.requests


def test_submission_preview_cannot_show_different_prepared_assets(video):
    project, data = str(uuid4()), str(uuid4())
    video.records[ITEM + f'video-review/{E}/']['source'] = {'assets': {
        'project': {'asset_id': str(uuid4()), 'sha256': 'b'*64}, 'data': {'asset_id': data, 'sha256': 'c'*64}}}
    with pytest.raises(ToolError, match='currently prepared source assets'):
        invoke(video, 'submit_work_item_video_for_review', **BASE, asset_id=E, request_id=str(uuid4()),
            expected_issue_revision='one', expected_current_video_asset_id=None, policy=POLICY,
            source_project_asset_id=project, source_data_asset_id=data)
    assert not video.mutations and not action_rows()


def test_source_decision_binds_manifest_and_requires_native_permission(video):
    current = video.records[ITEM + f'video-review/{E}/']
    current['source'] = {'source_manifest_sha256': 'c'*64}
    args = dict(asset_id=E, request_id=str(uuid4()), expected_review_version=1, expected_issue_revision='one',
        artifact_sha256='a'*64, decision='approve', policy=POLICY, source_manifest_sha256='c'*64)
    preview = invoke(video, 'decide_work_item_video_review', **BASE, **args)
    assert preview['preview']['video_source']['source_manifest_sha256'] == 'c'*64
    current['video_review']['permissions']['can_decide'] = False
    with pytest.raises(ToolError):
        invoke(video, 'decide_work_item_video_review', **BASE, **args, confirm_token=preview['confirm_token'])
    assert not video.mutations
