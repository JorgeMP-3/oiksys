"""Destructive rehearsal in a disposable lab, with the official Python MCP client."""
import asyncio
import base64
import hashlib
import json
import re
import secrets
import ssl
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

MCP = "https://mcp.canales.tejado.test:18499/mcp"
TOKEN = "https://canales.tejado.test:18499/api/oauth.v2.user.access"
PAGE = "http://127.0.0.1:28499"
AUTH = PAGE + "/oauth/v2_user/authorize"
CALLBACK = "https://portal.example/canales/_key/return"
CLIENT = json.loads(Path("data/client.json").read_text())
TLS = ssl.create_default_context(cafile="data/root.crt")
SEND = "slack_send_message"
READ = "slack_read_channel"


def control(*args):
    subprocess.run(["./control", *args], check=True)


def login(client, person):
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    req = dict(response_type="code", client_id=CLIENT["client_id"], redirect_uri=CALLBACK,
               state="one + two & three", resource=MCP, scope="channels:read channels:history chat:write",
               code_challenge_method="S256", code_challenge=challenge)
    assert client.get(AUTH, params={**req, "redirect_uri": CALLBACK + "/"}).status_code == 400
    page = client.get(AUTH, params=req)
    nonce = re.search('name="nonce" value="([^"]+)"', page.text)[1]
    form = dict(nonce=nonce, person=person)
    reply = client.post(PAGE + "/consent", data=form)
    assert client.post(PAGE + "/consent", data=form).status_code == 400
    dest = reply.headers["location"]
    assert dest.startswith(CALLBACK + "?")
    query = parse_qs(urlsplit(dest).query)
    assert query["state"] == [req["state"]]
    if person == "deny":
        assert query["error"] == ["access_denied"]
        return
    code = dict(grant_type="authorization_code", code=query["code"][0], redirect_uri=CALLBACK,
                code_verifier=verifier, resource=MCP)
    assert client.post(TOKEN, data=code).status_code == 401
    code.update(CLIENT)
    data = client.post(TOKEN, data=code).json()
    assert client.post(TOKEN, data=code).status_code == 400
    assert data["user_id"] == person
    return data


def invoke(client, access, name=None, /, **args):
    request = dict(jsonrpc="2.0", id=1, method="tools/list")
    if name:
        request.update(method="tools/call", params=dict(name=name, arguments=args))
    return client.post(MCP, json=request, headers={"Authorization": "Bearer " + access})


def result(response):
    return json.loads(response.json()["result"]["content"][0]["text"])


async def official(access):
    async with httpx.AsyncClient(verify=TLS, headers={"Authorization": "Bearer " + access}) as http:
        async with streamable_http_client(MCP, http_client=http) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                assert len(tools.tools) == 7

                async def use(name, **args):
                    reply = await session.call_tool(name, arguments=args)
                    assert not reply.isError
                    return json.loads(reply.content[0].text)

                found = await use("slack_search_channels", query="lumbre")
                key = found["channels"][0]["id"]
                messages = (await use(READ, channel_id=key))["messages"]
                roots = [m for m in messages if m["reply_count"]]
                thread = await use("slack_read_thread", channel_id=key, thread_ts=roots[0]["ts"])
                assert len(thread["messages"]) == 2
                sent = await use(SEND, channel_id=key, message="El cartel estará mañana.")
                assert sent["message"]["user"] == "marta"
                assert (await use(READ, channel_id=key))["messages"][0] == sent["message"]
                print("Official MCP SDK: Marta listed, searched, read, opened a thread and posted.")


def rehearse(client):
    control("reset")
    control("register", CALLBACK)
    login(client, "deny")
    sender_grant = login(client, "marta")
    access = sender_grant["access_token"]
    asyncio.run(official(access))
    other_access = login(client, "luis")["access_token"]
    assert len(result(invoke(client, other_access, "slack_search_channels"))["channels"]) == 4
    for action, args in [(READ, {}), (SEND, dict(message="test")), ("slack_read_thread", dict(thread_ts="1")),
                         ("slack_delete_message", dict(ts="1")), ("slack_list_channel_members", {})]:
        for key in ["D01", "C04", "C05", "missing"]:
            assert result(invoke(client, other_access, action, channel_id=key, **args)) == dict(error="channel_not_found")
    assert client.get(PAGE + "/?as=luis&channel=D01").text == client.get(PAGE + "/?as=luis&channel=missing").text
    key = result(invoke(client, access, "slack_create_channel", name="General"))["channel"]["id"]
    assert result(invoke(client, other_access, READ, channel_id=key)) == dict(error="channel_not_found")
    sent = result(invoke(client, access, SEND, channel_id=key, message="x" * 4000))["message"]["ts"]
    assert result(invoke(client, access, "slack_delete_message", channel_id=key, ts=sent))["deleted"] == sent
    assert result(invoke(client, access, SEND, channel_id=key, message="x" * 4001)) == dict(error="invalid_arguments")
    control("description", READ, "Changed")
    control("schema", SEND)
    tools = {t["name"]: t for t in invoke(client, access).json()["result"]["tools"]}
    assert tools[READ]["description"] == "Changed" and "reason" in tools[SEND]["inputSchema"]["required"]
    control("rate")
    assert invoke(client, access, READ, channel_id="C01").status_code == 429
    control("normal")
    control("expire", "marta")
    assert invoke(client, access).status_code == 401
    refresh = dict(grant_type="refresh_token", refresh_token=sender_grant["refresh_token"])
    auth = (CLIENT["client_id"], CLIENT["client_secret"])
    access = client.post(TOKEN, data=refresh, auth=auth).json()["access_token"]
    assert client.post(TOKEN, data=refresh, auth=auth).status_code == 400
    control("drop")
    try:
        invoke(client, access, SEND, channel_id="C01", message="<lost reply>")
        raise AssertionError("Expected a lost response")
    except httpx.RemoteProtocolError:
        pass
    assert client.get(PAGE + "/?as=marta").text.count("&lt;lost reply&gt;") == 1
    control("slow", "2")
    with ThreadPoolExecutor(max_workers=12) as pool:
        calls = [pool.submit(invoke, client, access, READ, channel_id="C01") for _ in range(12)]
        time.sleep(.5)
        assert client.get(PAGE).status_code == 200 and not any(c.done() for c in calls)
        control("remove", "marta", "C01")
        for future in calls:
            assert result(future.result()) == dict(error="channel_not_found")
    control("normal")
    assert result(invoke(client, access, READ, channel_id="C01")) == dict(error="channel_not_found")
    assert invoke(client, other_access, READ, channel_id="C01").status_code == 200
    control("revoke", "luis")
    assert invoke(client, other_access).status_code == 401
    control("reset")
    assert invoke(client, access).status_code == 401
    login(client, "marta")
    print("Consent, rotation, membership, schema drift, 429, lost response and reset passed.")


if __name__ == "__main__":
    if sys.argv[1:] != ["--reset-disposable-lab"]:
        sys.exit("Only in a disposable copy. This replaces the registration callback and deletes messages.")
    with httpx.Client(verify=TLS) as http:
        rehearse(http)
