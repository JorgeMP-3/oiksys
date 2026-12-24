"""Attachment upload regression and server-transfer checks (#525)."""
import asyncio
import base64
import json

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.config import get_settings
from test_m2_tools import fake, invoke, action_rows, P, I, E, ITEM
from plane_mcp.tools import _attachment_transfer as transfer
import httpcore
import socket
import ssl


@pytest.mark.parametrize("url,expected", [
    ("https://api:8000/uploads", "https://public.synthetic.test/uploads"),
    ("https://api:8000/uploads?q=signed", "https://public.synthetic.test/uploads?q=signed"),
    ("https://other-storage.synthetic.test/uploads", "https://other-storage.synthetic.test/uploads"),
])
def test_prepare_projects_only_the_internal_upload_url(fake, monkeypatch, url, expected):
    monkeypatch.setattr(get_settings(), "plane_public_url", "https://public.synthetic.test")
    fields = {"key": "private/key", "policy": "unchanged", "x-amz-signature": "signed", "Content-Type": "image/jpeg"}
    def reserve(request):
        assert request.headers["X-Api-Key"] == "plane_api_synthetic"
        return httpx.Response(200, json={"asset_id": E, "upload_data": {"url": url, "fields": fields}})
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(reserve))
    result = invoke(fake, "prepare_attachment_upload", workspace_slug="demo", project_id=P,
                    work_item_id=I, name="creative.jpg", mime_type="image/jpeg", size=123)
    assert result["result"]["upload_data"]["url"] == expected
    assert result["result"]["upload_data"]["fields"] == fields


def test_pending_attachment_deletion_is_confirmed_and_state_bound(fake):
    row = {"id": E, "is_uploaded": False, "size": 12, "attributes": {"name": "pending.png", "type": "image/png"}}
    fake.collections[ITEM + "attachments/"] = [row]
    args = {"workspace_slug": "demo", "project_id": P, "work_item_id": I, "attachment_id": E}
    preview = invoke(fake, "delete_work_item_attachment", **args)
    assert preview["preview"]["target"]["is_uploaded"] is False
    assert any(request.url.params.get("include_pending") == "true" for request in fake.requests)
    assert not fake.mutations and not action_rows()
    row["is_uploaded"] = True
    with pytest.raises(ToolError, match="state changed"):
        invoke(fake, "delete_work_item_attachment", **args, confirm_token=preview["confirm_token"])
    assert not fake.mutations and not action_rows()


def install_reserve(fake, monkeypatch):
    calls = []
    fields = {"key": "private/key", "policy": "signed-policy", "Content-Type": "image/png"}
    def respond(request):
        calls.append(request)
        assert request.headers["X-Api-Key"] == "plane_api_synthetic"
        if request.method == "GET":
            return httpx.Response(200, json={"id": I})
        if request.method == "POST":
            return httpx.Response(200, json={"asset_id": E,
                "upload_data": {"url": "https://api:8000/uploads", "fields": fields}})
        return httpx.Response(204)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(respond))
    return calls, fields


def test_base64_upload_uses_internal_storage_without_plane_credentials(fake, monkeypatch):
    calls, fields = install_reserve(fake, monkeypatch)
    uploads = []
    monkeypatch.setattr(get_settings(), "storage_base_url", "http://minio.synthetic:9000")
    def store(request):
        uploads.append(request)
        assert str(request.url) == "http://minio.synthetic:9000/uploads"
        assert "X-Api-Key" not in request.headers and "authorization" not in request.headers and "cookie" not in request.headers
        body = request.content
        assert body.index(b'name="policy"') < body.index(b'name="file"')
        assert b"signed-policy" in body and b"hello bytes" in body
        return httpx.Response(204)
    monkeypatch.setattr(transfer, "storage_transport", httpx.MockTransport(store))
    result = invoke(fake, "attach_work_item_file", workspace_slug="demo", project_id=P, work_item_id=I,
        content_base64=base64.b64encode(b"hello bytes").decode(), filename="creative.png", mime_type="image/png")
    assert [request.method for request in calls] == ["GET", "POST", "PATCH"]
    assert len(uploads) == 1 and fields["policy"] == "signed-policy"
    assert result["result"]["id"] == E and result["result"]["is_uploaded"] is True
    assert result["undoable"] is False
    row, = action_rows()
    assert row.status == "applied" and row.entity_id == E and "creative.png" in row.summary


@pytest.mark.parametrize("inputs", [
    {}, {"content_base64": "SGVsbG8="}, {"content_base64": "bad!", "filename": "x.png"},
    {"content_base64": "", "filename": "x.png"},
    {"content_base64": "SGVsbG8=", "filename": "../x.png"},
    {"file_url": "https://cdn.example.org/x", "content_base64": "SGVsbG8=", "filename": "x.png"},
    {"content_base64": "SGVsbG8=", "filename": "x.png", "mime_type": "invented/type"},
])
def test_bad_sources_never_reserve_or_log_a_write(fake, monkeypatch, inputs):
    calls, _ = install_reserve(fake, monkeypatch)
    with pytest.raises(ToolError):
        invoke(fake, "attach_work_item_file", workspace_slug="demo", project_id=P, work_item_id=I, **inputs)
    assert [request.method for request in calls] == ["GET"] and not action_rows()


@pytest.mark.parametrize("failure", ["403", "timeout", "redirect"])
def test_failed_transfer_leaves_a_recoverable_reservation_and_never_completes(fake, monkeypatch, failure):
    calls, _ = install_reserve(fake, monkeypatch)
    def failed(request):
        if failure == "timeout":
            raise httpx.ReadTimeout("uncertain", request=request)
        return httpx.Response(403 if failure == "403" else 302, headers={"Location": "http://private/"})
    monkeypatch.setattr(transfer, "storage_transport", httpx.MockTransport(failed))
    with pytest.raises(ToolError, match="include_pending=true"):
        invoke(fake, "attach_work_item_file", workspace_slug="demo", project_id=P, work_item_id=I,
            content_base64="SGVsbG8=", filename="hello.txt")
    assert [request.method for request in calls] == ["GET", "POST"]
    row, = action_rows()
    assert row.entity_id == E and row.status == ("pending" if failure == "timeout" else "failed")


class Stream(httpcore.AsyncNetworkStream):
    def __init__(self, response):
        self.response = bytearray(response)
        self.written = bytearray()
        self.sni = None
        self.context = None

    async def read(self, max_bytes, timeout=None):
        value = bytes(self.response[:max_bytes])
        del self.response[:max_bytes]
        return value

    async def write(self, buffer, timeout=None):
        self.written.extend(buffer)

    async def aclose(self):
        pass

    async def start_tls(self, ssl_context, server_hostname=None, timeout=None):
        self.sni, self.context = server_hostname, ssl_context
        return self

    def get_extra_info(self, name):
        return False if name == "is_readable" else None


def network(monkeypatch, responses, addresses=None):
    streams, connections, dns = [], [], []
    def lookup(host, port, **kwargs):
        dns.append(host)
        values = (addresses or {}).get(host, [host] if host in ("127.0.0.1", "169.254.169.254") else ["8.8.8.8"])
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, port)) for address in values]
    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    class Delegate:
        async def connect_tcp(self, host, port, **kwargs):
            connections.append((host, port))
            stream = Stream(responses.pop(0))
            streams.append(stream)
            return stream
    backend = transfer.PublicNetworkBackend
    monkeypatch.setattr(transfer, "PublicNetworkBackend", lambda: backend(Delegate()))
    return streams, connections, dns


def test_download_pins_dns_but_retains_host_and_verified_tls(monkeypatch):
    streams, connections, dns = network(monkeypatch, [b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nContent-Type: image/png\r\n\r\nPNG"])
    monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:9999")
    data, mime = asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/a.png"))
    assert (data, mime) == (b"PNG", "image/png")
    assert connections == [("8.8.8.8", 443)] and dns == ["cdn.example.org"]
    assert b"Host: cdn.example.org" in streams[0].written
    assert streams[0].sni == "cdn.example.org" and streams[0].context.verify_mode == ssl.CERT_REQUIRED
    assert b"X-Api-Key" not in streams[0].written and b"Cookie" not in streams[0].written


@pytest.mark.parametrize("address", ["127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.0.1", "::1",
    "fe80::1", "fec0::1", "::ffff:169.254.169.254", "64:ff9b::a00:1", "2002:0a00:0001::1", "224.0.0.1"])
def test_private_dns_targets_are_rejected_before_connecting(monkeypatch, address):
    _, connections, _ = network(monkeypatch, [], {"cdn.example.org": ["8.8.8.8", address]})
    with pytest.raises(ToolError, match="private or reserved"):
        asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/x"))
    assert not connections


def test_redirect_to_metadata_ip_is_never_followed(monkeypatch):
    _, connections, dns = network(monkeypatch, [b"HTTP/1.1 302 Found\r\nLocation: http://169.254.169.254/latest/meta-data\r\nContent-Length: 0\r\n\r\n"])
    with pytest.raises(ToolError, match="private or reserved"):
        asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/x"))
    assert connections == [("8.8.8.8", 443)] and dns == ["cdn.example.org", "169.254.169.254"]


@pytest.mark.parametrize("declared", [True, False])
def test_download_limit_is_enforced_even_without_content_length(monkeypatch, declared):
    monkeypatch.setattr(transfer, "MAX_FILE_BYTES", 4)
    headers = b"Content-Length: 5\r\n" if declared else b"Connection: close\r\n"
    network(monkeypatch, [b"HTTP/1.1 200 OK\r\n" + headers + b"\r\n12345"])
    with pytest.raises(ToolError, match="upload limit"):
        asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/x"))


def test_download_wall_clock_timeout(monkeypatch):
    monkeypatch.setattr(transfer, "DOWNLOAD_SECONDS", 0.01)
    class Stalled:
        async def connect_tcp(self, *args, **kwargs):
            await asyncio.sleep(1)
    monkeypatch.setattr(transfer, "PublicNetworkBackend", lambda: Stalled())
    with pytest.raises(ToolError, match="timed out"):
        asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/x"))


def test_public_url_download_is_reserved_uploaded_and_completed(fake, monkeypatch):
    calls, _ = install_reserve(fake, monkeypatch)
    network(monkeypatch, [b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nContent-Type: image/png\r\n\r\nPNG"])
    def stored(request):
        assert b"PNG" in request.content and b'filename="creative.png"' in request.content
        return httpx.Response(204)
    monkeypatch.setattr(transfer, "storage_transport", httpx.MockTransport(stored))
    result = invoke(fake, "attach_work_item_file", workspace_slug="demo", project_id=P, work_item_id=I,
        file_url="https://cdn.example.org/creative.png")
    assert result["result"]["mime_type"] == "image/png" and result["result"]["size"] == 3
    assert [request.method for request in calls] == ["GET", "POST", "PATCH"]


def test_native_permission_denial_precedes_any_download_or_reservation(fake, monkeypatch):
    def denied(request):
        assert request.method == "GET"
        return httpx.Response(403)
    monkeypatch.setattr(plane, "transport", httpx.MockTransport(denied))
    async def never(*args):
        pytest.fail("download must not run before native permission checks")
    monkeypatch.setattr(transfer, "fetch_validated_get", never)
    with pytest.raises(ToolError):
        invoke(fake, "attach_work_item_file", workspace_slug="demo", project_id=P, work_item_id=I,
            file_url="https://cdn.example.org/creative.png")
    assert not action_rows()


@pytest.mark.parametrize("url", ["file:///etc/passwd", "ftp://cdn.example.org/x", "https://user:password@cdn.example.org/x",
    "https://cdn.example.org/x#fragment", "http://[fe80::1%25eth0]/x", "https://cdn.example.org:99999/x"])
def test_unsafe_source_syntax_is_rejected(url):
    with pytest.raises(ToolError, match="HTTP\\(S\\)"):
        transfer.safe_source_url(url)


def test_download_redirect_limit(monkeypatch):
    streams, connections, _ = network(monkeypatch,
        [b"HTTP/1.1 302 Found\r\nLocation: /again\r\nContent-Length: 0\r\n\r\n"] * 6)
    with pytest.raises(ToolError, match="five redirects"):
        asyncio.run(transfer.fetch_validated_get("https://cdn.example.org/x"))
    assert len(connections) == len(streams) == 6


def test_decoded_base64_size_is_checked(monkeypatch):
    monkeypatch.setattr(transfer, "MAX_FILE_BYTES", 4)
    with pytest.raises(ToolError, match="1 byte to 5 MiB"):
        asyncio.run(transfer.file_content(None, base64.b64encode(b"12345").decode(), "x.txt", None))
