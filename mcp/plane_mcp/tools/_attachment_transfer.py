"""Bounded downloads and presigned multipart uploads, without Plane credentials.

SSRF checks adapted from makeplane/plane-mcp-server @ 952c7d2140 (MIT),
Copyright (c) 2025 Plane MCP Server Contributors. Multipart flow adapted from
babazulu/plane-mcp @ 9023eb9f9d (MIT), Copyright (c) 2026 babazulu.
See ../../THIRD_PARTY_NOTICES.md. Proxy environment variables are deliberately ignored.
"""
import asyncio
import base64
import binascii
import ipaddress
import mimetypes
import socket
from typing import Literal
from urllib.parse import urljoin, urlsplit, urlunsplit, unquote

import httpcore
import httpx
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.config import get_settings

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_BASE64_LENGTH = ((MAX_FILE_BYTES + 2) // 3) * 4
DOWNLOAD_SECONDS = 30
MAX_REDIRECTS = 5
# CE v1.3.1 settings.common.ATTACHMENT_MIME_TYPES, without duplicate entries.
MIME_TYPES = (
    "image/jpeg", "image/png", "image/gif", "image/svg+xml", "image/webp", "image/tiff", "image/bmp",
    "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/plain", "text/markdown", "application/rtf", "application/vnd.oasis.opendocument.spreadsheet",
    "application/vnd.oasis.opendocument.text", "application/vnd.oasis.opendocument.presentation",
    "application/vnd.oasis.opendocument.graphics", "application/vnd.visio", "image/x-portable-graymap",
    "image/x-portable-bitmap", "image/x-portable-pixmap", "application/vnd.oasis.opendocument.database",
    "audio/mpeg", "audio/wav", "audio/ogg", "audio/midi", "audio/x-midi", "audio/aac", "audio/flac", "audio/x-m4a",
    "video/mp4", "video/mpeg", "video/ogg", "video/webm", "video/quicktime", "video/x-msvideo", "video/x-ms-wmv",
    "application/zip", "application/x-rar", "application/x-rar-compressed", "application/x-tar", "application/gzip",
    "application/x-zip", "application/x-zip-compressed", "application/x-7z-compressed", "application/x-compressed",
    "application/x-compressed-tar", "application/x-compressed-tar-gz", "application/x-compressed-tar-bz2",
    "application/x-compressed-tar-zip", "application/x-compressed-tar-7z", "application/x-compressed-tar-rar",
    "model/gltf-binary", "model/gltf+json", "application/octet-stream", "font/ttf", "font/otf", "font/woff",
    "font/woff2", "text/css", "text/javascript", "application/json", "text/xml", "text/csv", "application/xml",
    "application/x-sql", "application/x-gzip",
)
Mime = Literal[MIME_TYPES]
storage_transport = None  # Test-only seam; never controlled by a tool argument.


def private_address(address):
    address = ipaddress.ip_address(address)
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped is not None:
            address = address.ipv4_mapped
        else:
            embedded = address.sixtofour
            if embedded is None and address in ipaddress.ip_network("64:ff9b::/96"):
                embedded = ipaddress.IPv4Address(int(address) & 0xFFFFFFFF)
            if embedded is not None and (not embedded.is_global or embedded.is_multicast):
                return True
    return not address.is_global or address.is_multicast or address.is_reserved or getattr(address, "is_site_local", False)


def resolve_public(hostname, port):
    try:
        results = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
        addresses = [row[4][0] for row in results]
        if not addresses or any(private_address(address) for address in addresses):
            raise ToolError("file_url resolves to a private or reserved address")
        return addresses[0]
    except (socket.gaierror, ValueError) as exc:
        raise ToolError("file_url hostname could not be safely resolved") from exc


class PublicNetworkBackend(httpcore.AsyncNetworkBackend):
    def __init__(self, delegate=None):
        self.delegate = delegate or httpcore.AnyIOBackend()

    async def connect_tcp(self, host, port, timeout=None, local_address=None, socket_options=None):
        # Connect to the validated IP, never look up the original hostname again.
        # HTTPcore retains the original Host header and TLS server_hostname.
        address = await asyncio.to_thread(resolve_public, host, port)
        return await self.delegate.connect_tcp(address, port, timeout=timeout,
            local_address=local_address, socket_options=socket_options)

    async def connect_unix_socket(self, *args, **kwargs):
        raise ToolError("file_url cannot use a local socket")


def safe_source_url(value):
    try:
        if any(ord(char) < 32 for char in value):
            raise ValueError()
        parsed = urlsplit(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username is not None or parsed.password is not None:
            raise ValueError()
        if parsed.fragment or "%" in parsed.hostname or not 0 < (parsed.port or 80) <= 65535:
            raise ValueError()
        return str(httpx.URL(value))
    except (ValueError, httpx.InvalidURL) as exc:
        raise ToolError("file_url must be an HTTP(S) URL without credentials, fragment or local scope") from exc


async def fetch_validated_get(url):
    try:
        async with asyncio.timeout(DOWNLOAD_SECONDS):
            # Direct sockets only: no proxy environment, cookies, auth or retries.
            async with httpcore.AsyncConnectionPool(network_backend=PublicNetworkBackend(),
                    max_connections=1, max_keepalive_connections=0, retries=0) as pool:
                for _ in range(MAX_REDIRECTS + 1):
                    url = safe_source_url(url)
                    async with pool.stream("GET", url, headers={"Accept-Encoding": "identity"},
                            extensions={"timeout": {"connect": 5, "read": 5, "write": 5, "pool": 5}}) as response:
                        headers = httpx.Headers(response.headers)
                        if 300 <= response.status < 400:
                            location = headers.get("location")
                            if not location:
                                raise ToolError("File download redirect has no Location")
                            url = urljoin(url, location)
                            continue
                        if response.status != 200:
                            raise ToolError(f"File download failed (HTTP {response.status})")
                        declared = headers.get("content-length", "")
                        if declared.isdigit() and int(declared) > MAX_FILE_BYTES:
                            raise ToolError("File exceeds the 5 MiB upload limit")
                        data = bytearray()
                        async for chunk in response.aiter_stream():
                            if len(data) + len(chunk) > MAX_FILE_BYTES:
                                raise ToolError("File exceeds the 5 MiB upload limit")
                            data.extend(chunk)
                        return bytes(data), headers.get("content-type", "").split(";")[0].lower()
                raise ToolError("File download exceeded five redirects")
    except (TimeoutError, httpcore.NetworkError, httpcore.TimeoutException, httpcore.ProtocolError) as exc:
        raise ToolError("File download timed out or failed; no attachment was reserved") from exc


async def file_content(file_url, content_base64, filename, mime_type):
    if (file_url is None) == (content_base64 is None):
        raise ToolError("Supply exactly one of file_url or content_base64")
    if content_base64 is not None and not filename:
        raise ToolError("filename is required with content_base64")
    filename = filename or unquote(urlsplit(file_url).path.rsplit("/", 1)[-1]) or "attachment"
    if not filename or len(filename) > 255 or any(ord(char) < 32 or char in "/\\" for char in filename) or filename in (".", ".."):
        raise ToolError("filename must be a simple name of at most 255 characters")
    if mime_type is not None and mime_type not in MIME_TYPES:
        raise ToolError("mime_type must be one of the supported attachment MIME types")
    if file_url is not None:
        data, detected = await fetch_validated_get(file_url)
    else:
        try:
            if len(content_base64) > MAX_BASE64_LENGTH:
                raise ToolError("File exceeds the 5 MiB upload limit")
            data = base64.b64decode(content_base64, validate=True)
            detected = ""
        except (ValueError, binascii.Error) as exc:
            raise ToolError("content_base64 must be valid base64 without a data URL prefix") from exc
    if not data or len(data) > MAX_FILE_BYTES:
        raise ToolError("File must contain 1 byte to 5 MiB")
    mime_type = mime_type or (detected if detected in MIME_TYPES else None) or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    if mime_type not in MIME_TYPES:
        raise ToolError("Supply a supported mime_type for this filename")
    return data, filename, mime_type


def project_public_upload_url(url):
    settings = get_settings()
    parsed, internal, public = map(urlsplit, (url, settings.plane_base_url, settings.plane_public_url))
    if parsed.netloc.lower() != internal.netloc.lower():
        return url
    return urlunsplit(parsed._replace(scheme=public.scheme, netloc=public.netloc))


async def upload_to_s3(upload_data, data, filename, mime_type):
    settings = get_settings()
    parsed = urlsplit(upload_data["url"])
    allowed = {urlsplit(value).netloc.lower() for value in
               (settings.plane_base_url, settings.plane_public_url, settings.storage_base_url)}
    if parsed.scheme not in ("http", "https") or parsed.username is not None or parsed.fragment or parsed.netloc.lower() not in allowed:
        raise ToolError("Plane returned an unconfigured storage origin; configure STORAGE_BASE_URL")
    internal = urlsplit(settings.storage_base_url)
    url = urlunsplit(parsed._replace(scheme=internal.scheme, netloc=internal.netloc))
    fields = upload_data.get("fields")
    if not isinstance(fields, dict) or not fields or "file" in fields or not all(isinstance(key, str) and isinstance(value, str) for key, value in fields.items()):
        raise ToolError("Plane returned invalid signed upload fields")
    # Policy fields must precede the file. This client never receives X-Api-Key.
    async with asyncio.timeout(60):
        async with httpx.AsyncClient(transport=storage_transport, trust_env=False, follow_redirects=False,
                timeout=httpx.Timeout(15, connect=5)) as client:
            response = await client.post(url, data=fields, files={"file": (filename, data, mime_type)})
    if response.status_code not in (200, 201, 204):
        raise ToolError(f"Storage refused the upload (HTTP {response.status_code})")
