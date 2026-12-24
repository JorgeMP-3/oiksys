"""C3 resources cross the public MCP boundary as native IDs, never bytes or URLs."""
import json
import uuid

from test_oauth import _tokens, _register, _call, _rpc


def test_image_preview_uses_only_a_native_file_asset_reference(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    account, resource = str(uuid.uuid4()), str(uuid.uuid4())
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": account, "action": "create_ad_image", "target": {"kind": "account", "id": account},
        "parameters": {"resources": [{"file_asset_id": resource}]}}
    _call(client, access, "preview_analysis_meta_write", arguments)
    sent = [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
    assert len(sent) == 1
    assert json.loads(sent[0].content) == {key: value for key, value in arguments.items()
        if key not in {"workspace_slug", "project_id"}}
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        **arguments, "parameters": {"resources": [{"file_asset_id": resource, "url": "https://outside.invalid/a.png"}]}}})
    assert denied.json()["result"]["isError"] is True
    assert len([request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]) == 1


def test_delivery_schema_does_not_open_the_generic_mcp_action(client, simulated_plane):
    from plane_mcp.meta_write_c3_schema import DeliveryAd
    access = _tokens(client, _register(client), "person-a")["access_token"]
    account = str(uuid.uuid4())
    parameters = dict(resource={"file_asset_id": str(uuid.uuid4())}, name="Approved delivery",
        adset_id="123", page_id="456", message="Confirmed legal", headline="Confirmed headline",
        link="https://example.test/offer", call_to_action_type="LEARN_MORE", format_spec={"width": 1080, "height": 1080})
    assert DeliveryAd.model_validate(parameters).model_dump() == parameters
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        "workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": account, "action": "create_ad_from_delivery", "target": {"kind": "account", "id": account},
        "parameters": parameters}})
    assert denied.json()["result"]["isError"] is True
    assert not [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]


def test_video_preview_keeps_a_native_resource_and_a_bounded_name(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    account, resource = str(uuid.uuid4()), str(uuid.uuid4())
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": account, "action": "create_ad_video", "target": {"kind": "account", "id": account},
        "parameters": {"resource": {"file_asset_id": resource}, "name": "Synthetic video"}}
    _call(client, access, "preview_analysis_meta_write", arguments)
    sent = [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
    assert len(sent) == 1 and json.loads(sent[0].content)["parameters"] == arguments["parameters"]
    denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
        **arguments, "parameters": arguments["parameters"] | {"upload_url": "https://outside.invalid/movie.mp4"}}})
    assert denied.json()["result"]["isError"] is True
    assert len([request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]) == 1


def test_boost_preview_references_an_existing_post_and_keeps_the_new_ad_paused(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": "boost_post", "target": {"kind": "adset", "id": "123"},
        "parameters": {"post_id": "456_789", "name": "Synthetic boost"}}
    _call(client, access, "preview_analysis_meta_write", arguments)
    sent = [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
    assert len(sent) == 1 and json.loads(sent[0].content)["parameters"] == arguments["parameters"] | {"status": "PAUSED"}
    for extra in ({"status": "ACTIVE"}, {"call_to_action": "SHOP_NOW"}):
        denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
            **arguments, "parameters": arguments["parameters"] | extra}})
        assert denied.json()["result"]["isError"] is True
    assert len([request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]) == 1


def test_welcome_preview_targets_one_ad_and_accepts_only_plain_message_text(client, simulated_plane):
    access = _tokens(client, _register(client), "person-a")["access_token"]
    arguments = {"workspace_slug": "demo", "project_id": str(uuid.uuid4()), "request_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()), "action": "set_page_welcome_message", "target": {"kind": "ad", "id": str(uuid.uuid4())},
        "parameters": {"welcome_message": "Hola, ¿en qué podemos ayudarte?"}}
    _call(client, access, "preview_analysis_meta_write", arguments)
    sent = [request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]
    assert len(sent) == 1 and json.loads(sent[0].content)["target"] == arguments["target"]
    for data in ({"welcome_message_spec": {"text": "free object"}}, {"welcome_message": "<b>Hello</b>"}):
        denied = _rpc(client, access, "tools/call", {"name": "preview_analysis_meta_write", "arguments": {
            **arguments, "parameters": data}})
        assert denied.json()["result"]["isError"] is True
    assert len([request for request in simulated_plane["requests"] if "/analysis/meta/" in request.url.path]) == 1
