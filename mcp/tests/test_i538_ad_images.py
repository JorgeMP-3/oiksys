"""Images cross the native credential boundary and remain MCP image content."""
import base64
import json

import httpx
import pytest
from sqlmodel import Session

from plane_mcp import plane
from plane_mcp.db import _engine
from plane_mcp.models import AgentPolicy
from test_oauth import _register, _tokens, _rpc

PROJECT = '11111111-1111-4111-8111-111111111111'
AD = '33333333-3333-4333-8333-333333333333'
ARGS = {'workspace_slug':'synthetic','project_id':PROJECT,'ad_id':AD}
PNG = b'\x89PNG\r\n\x1a\n' + b'synthetic image'


def image_response(client,monkeypatch,*,status=200,mime='image/png',content=PNG,arguments=None,denied=False,headers=None):
    token = _tokens(client,_register(client),'person-a')['access_token']
    if denied:
        with Session(_engine) as session:
            session.merge(AgentPolicy(user_id='person-a',levels=json.dumps({'analysis':'none'})))
            session.commit()
    previous = plane.transport.handler
    calls = []
    def respond(request):
        if '/images/' in request.url.path:
            calls.append(request)
            assert request.headers['x-api-key'].startswith('plane_api_')
            assert request.url.host == 'api' and request.url.path.startswith('/api/v1/')
            return httpx.Response(status,headers={'Content-Type':mime,'Location':'https://provider.invalid/private',**(headers or {})},content=content)
        return previous(request)
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    result = _rpc(client,token,'tools/call',{'name':'get_analysis_ad_image','arguments':{**ARGS,**(arguments or {})}}).json()['result']
    return result,calls


@pytest.mark.parametrize('index', [0, 'cover'])
def test_native_plane_image_is_visible_image_content_not_a_url_or_text_blob(client,monkeypatch,index):
    result,calls = image_response(client,monkeypatch,arguments={'index':index})
    assert not result.get('isError'),result
    image, = result['content']
    assert image['type'] == 'image' and image['mimeType'] == 'image/png'
    assert base64.b64decode(image['data']) == PNG
    assert len(calls) == 1 and calls[0].url.path.endswith(f'/images/{index}/detail/')
    assert 'provider.invalid' not in json.dumps(result)


@pytest.mark.parametrize('status,mime,content', [(403,'application/json',b'{"detail":"private"}'),
    (302,'text/html',b'private redirect'),(200,'text/html',b'<html>private</html>'),
    (200,'image/png',b'<html>private</html>'),(200,'image/png',PNG + b'x'*1_000_000)], ids=['forbidden','redirect','html','invalid-signature','oversize'])
def test_denials_redirects_invalid_types_and_oversize_never_become_images(client,monkeypatch,status,mime,content):
    result,calls = image_response(client,monkeypatch,status=status,mime=mime,content=content)
    assert result['isError'] and len(calls) == 1
    assert all(block['type'] == 'text' for block in result['content'])
    assert 'provider.invalid' not in json.dumps(result) and '<html>' not in json.dumps(result)


def test_analysis_consent_is_checked_before_any_native_image_read(client,monkeypatch):
    result,calls = image_response(client,monkeypatch,denied=True)
    assert result['isError'] and calls == []


def test_http_content_encoding_is_not_applied_twice_to_the_image(client,monkeypatch):
    import gzip
    result,calls = image_response(client,monkeypatch,content=gzip.compress(PNG),headers={'Content-Encoding':'gzip'})
    assert not result.get('isError'),result
    assert base64.b64decode(result['content'][0]['data']) == PNG
    assert len(calls) == 1
