"""Owned Django + actual MinIO: signed uploads and MCP lifecycle over HTTP."""
import base64
import hashlib
import os

import httpx
import pytest

from test_m2_real_plane import real_plane
from plane_mcp.config import get_settings

pytestmark = pytest.mark.skipif(os.environ.get("PLANE_MCP_ATTACHMENT_HTTP") != "1",
    reason="owned Plane HTTP and real MinIO required")


def arguments(real_plane):
    return {**{key: real_plane.fixture[key] for key in ("workspace_slug", "project_id")},
            "work_item_id": real_plane.fixture["attachment_work_item_id"]}


def stored(asset_id, content, mime):
    with httpx.Client(base_url=get_settings().plane_base_url) as native:
        response = native.get(f"/__m2_storage/{asset_id}")
    assert response.status_code == 200, response.text
    assert response.json() == {"size": len(content), "sha256": hashlib.sha256(content).hexdigest(), "mime_type": mime}


def test_base64_transfer_stores_bytes_in_real_minio_and_completes(real_plane):
    args = arguments(real_plane)
    content = b"Synthetic MinIO attachment through MCP\x00\xff"
    result = real_plane.call("attach_work_item_file", **args, filename="proof.bin",
        mime_type="application/octet-stream", content_base64=base64.b64encode(content).decode())
    asset_id = result["result"]["id"]
    assert result["undoable"] is False and result["result"]["is_uploaded"] is True
    stored(asset_id, content, "application/octet-stream")
    row = real_plane.call("get_work_item_attachment", **args, attachment_id=asset_id)
    assert row["is_uploaded"] is True and row["size"] == len(content)


def test_api_8000_public_url_keeps_minio_signature_and_pending_lifecycle(real_plane):
    args = arguments(real_plane)
    content = b"Signed multipart policy accepted by real MinIO"
    reserved = real_plane.call("prepare_attachment_upload", **args, name="public.txt", mime_type="text/plain", size=len(content))
    upload, asset_id = reserved["result"]["upload_data"], reserved["result"]["asset_id"]
    assert upload["url"] == get_settings().plane_public_url + "/uploads"
    assert upload["fields"]["policy"] and upload["fields"]["x-amz-signature"]
    assert asset_id not in {row["id"] for row in real_plane.call("list_work_item_attachments", **args)["results"]}
    pending = real_plane.call("list_work_item_attachments", **args, include_pending=True)["results"]
    assert next(row for row in pending if row["id"] == asset_id)["is_uploaded"] is False
    assert real_plane.call("get_work_item_attachment", **args, attachment_id=asset_id)["is_uploaded"] is False
    # Changing a signed field fails against MinIO; the unchanged native policy works.
    with httpx.Client(trust_env=False) as client:
        bad = {**upload["fields"], "key": "tampered/key.txt"}
        assert client.post(upload["url"], data=bad, files={"file": ("public.txt", content, "text/plain")}).status_code == 403
        response = client.post(upload["url"], data=upload["fields"], files={"file": ("public.txt", content, "text/plain")})
        assert response.status_code in (200, 201, 204), response.text
    real_plane.call("complete_attachment_upload", **args, attachment_id=asset_id)
    stored(asset_id, content, "text/plain")
    assert real_plane.call("get_work_item_attachment", **args, attachment_id=asset_id)["is_uploaded"] is True


def test_orphaned_pending_reservation_requires_confirmed_deletion(real_plane):
    args = arguments(real_plane)
    reserved = real_plane.call("prepare_attachment_upload", **args, name="orphan.txt", mime_type="text/plain", size=12)
    asset_id = reserved["result"]["asset_id"]
    preview = real_plane.call("delete_work_item_attachment", **args, attachment_id=asset_id)
    assert preview["preview"]["target"]["is_uploaded"] is False
    assert real_plane.call("get_work_item_attachment", **args, attachment_id=asset_id)["is_uploaded"] is False
    real_plane.call("delete_work_item_attachment", **args, attachment_id=asset_id, confirm_token=preview["confirm_token"])
    assert asset_id not in {row["id"] for row in real_plane.call("list_work_item_attachments", **args, include_pending=True)["results"]}


def test_private_source_is_rejected_without_reserving_over_real_http(real_plane):
    args = arguments(real_plane)
    before = real_plane.call("list_work_item_attachments", **args, include_pending=True)
    denied = real_plane.call("attach_work_item_file", **args, file_url="http://169.254.169.254/latest/meta-data", expect_error=True)
    assert "private or reserved" in str(denied)
    assert real_plane.call("list_work_item_attachments", **args, include_pending=True) == before
