"""SDK tool text stays compact without changing structured data or schemas."""
import json
from typing import Any
from uuid import UUID

from mcp_types import CallToolResult, ImageContent, TextContent

from plane_mcp.main import mcp
from plane_mcp.mcp_server import READ
from test_oauth import _tokens, _register, _rpc


def test_fifty_ads_fit_the_text_budget_and_keep_structured_data_and_schemas(client):
    payload = {'results': [{
        'id': str(UUID(int=i + 1)), 'name': f'Anuncio {i:02d}', 'cliente': 'Cliente demo',
        'status': 'active', 'spend': 120.5, 'leads': 8, 'cpl': 15.06, 'Δcpl%': -3.2,
        'verdict': 'ok', 'ai': {'judgement': 'Mantener', 'action': 'Monitorizar'},
    } for i in range(50)], 'next_cursor': None}

    @mcp.server.tool(structured_output=True, annotations=READ)
    async def compact_json_probe() -> dict[str, Any]:
        return payload

    def catalog(access):
        return {tool['name']: tool for tool in _rpc(client, access, 'tools/list').json()['result']['tools']}

    try:
        access = _tokens(client, _register(client), 'person-a')['access_token']
        before = catalog(access)
        result = _rpc(client, access, 'tools/call', {'name': 'compact_json_probe', 'arguments': {}}).json()['result']
        text = result['content'][0]['text']
        expected = json.dumps(payload, separators=(',', ':'), ensure_ascii=False)
        print(f'TextContent: {len(text.encode("utf-8"))} bytes for 50 ads')
        assert len(expected.encode('utf-8')) < 15000
        assert len(text.encode('utf-8')) < 15000
        assert text == expected
        assert json.loads(text) == result['structuredContent'] == payload
        assert catalog(access) == before
    finally:
        mcp.server.remove_tool('compact_json_probe')


def test_compacting_preserves_plain_text_media_and_whitespace_inside_values(client):
    payload = {'name': '  España\n  demo  '}
    blocks = [TextContent(type='text', text=json.dumps(payload, indent=2)),
              TextContent(type='text', text='Keep this note.\n  And its spacing.'),
              ImageContent(type='image', data='AQ==', mime_type='image/png')]

    @mcp.server.tool(annotations=READ)
    async def compact_content_probe() -> CallToolResult:
        return CallToolResult(content=blocks, structured_content=payload)

    try:
        access = _tokens(client, _register(client), 'person-a')['access_token']
        result = _rpc(client, access, 'tools/call', {'name': 'compact_content_probe', 'arguments': {}}).json()['result']
        assert result['content'][0]['text'] == json.dumps(payload, separators=(',', ':'), ensure_ascii=False)
        assert result['structuredContent'] == payload
        assert result['content'][1:] == [block.model_dump(mode='json', by_alias=True, exclude_none=True)
                                       for block in blocks[1:]]
    finally:
        mcp.server.remove_tool('compact_content_probe')
