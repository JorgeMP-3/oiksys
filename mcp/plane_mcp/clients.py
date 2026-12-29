"""OAuth clients: dynamic registration (DCR, RFC 7591) and metadata documents (CIMD).

All clients are public: they authenticate with PKCE, without a secret. Claude.ai and ChatGPT prefer CIMD (their
client_id is an https URL with their metadata) and use DCR if the server does not announce it. Claude Code and Codex
redirect to an ephemeral loopback port, so in those cases the port is ignored when comparing.
"""

import asyncio
import ipaddress
import json
import logging
import re
import socket
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import anyio
import httpx
from sqlmodel import Session
from starlette.concurrency import run_in_threadpool

from plane_mcp import oauth_storage
from plane_mcp.db import _engine
from plane_mcp.models import OAuthClient
from plane_mcp.pages import REQUEST_TOO_LARGE

logger = logging.getLogger(__name__)

LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "[::1]", "::1"}
MAX_REDIRECT_URIS = 10
MAX_URI_LENGTH = 2048
MAX_NAME_LENGTH = 100
CIMD_MAX_BYTES = 64 * 1024
CIMD_REFRESH = timedelta(days=1)


class ClientError(Exception):
    """The client or its redirect is not valid: the error cannot be redirected."""


class UnknownClient(ClientError):
    """The program needs to register again before the person can connect it."""


class ClientBusy(ClientError):
    """Downloads or DNS at the limit: an immediate refusal that is not remembered as a failure."""


def plain_host(host: str | None) -> bool:
    """A host written as browsers look it up. They end it at a backslash, decode ``%2e`` and turn other alphabets into
    ``xn--…``, so with any of those the consent page would show one host and the person would go to another."""
    return bool(host) and re.fullmatch(r"[A-Za-z0-9._-]+|[0-9A-Fa-f:.]+", host) is not None


def is_loopback_uri(uri: str) -> bool:
    parts = urlsplit(uri)
    return parts.scheme == "http" and (parts.hostname or "") in LOOPBACK_HOSTS


def valid_redirect_uri(uri: str) -> bool:
    if not isinstance(uri, str) or not uri or len(uri) > MAX_URI_LENGTH:
        return False
    try:
        parts = urlsplit(uri)
        parts.port  # noqa: B018 — validates the port; raises ValueError if it is not a number
    except ValueError:
        return False
    if '#' in uri or parts.username is not None or parts.password is not None or not plain_host(parts.hostname):
        return False
    return parts.scheme == "https" or is_loopback_uri(uri)


def redirect_matches(requested: str, registered: list[str]) -> bool:
    if not valid_redirect_uri(requested):
        return False
    if requested in registered:
        return True
    if not is_loopback_uri(requested):
        return False
    # RFC 8252 §7.3: on loopback the client chooses the port in each session.
    req = urlsplit(requested)
    for candidate in registered:
        if not valid_redirect_uri(candidate) or not is_loopback_uri(candidate):
            continue
        reg = urlsplit(candidate)
        if (req.hostname, req.path, req.query) == (reg.hostname, reg.path, reg.query):
            return True
    return False


def client_redirect_uris(client: OAuthClient) -> list[str]:
    return json.loads(client.redirect_uris)


def clean_name(value: object, fallback: str) -> str:
    """The name the client says it has, without control or format characters (bidi U+202E and the like) that could
    disguise it on the consent screen."""
    if isinstance(value, str):
        visible = "".join(ch for ch in value if unicodedata.category(ch) not in ("Cc", "Cf"))
        visible = " ".join(visible.split())
        if visible:
            return visible[:MAX_NAME_LENGTH]
    return fallback


# Brands only a client whose host belongs to that brand may show: the host of the CIMD document or, with DCR, the host
# of the redirect, which is where the code goes.
RESERVED_BRANDS = {
    "claude": ("claude.ai", "claude.com", "anthropic.com"),
    "anthropic": ("claude.ai", "claude.com", "anthropic.com"),
    "chatgpt": ("chatgpt.com", "openai.com"),
    "openai": ("chatgpt.com", "openai.com"),
    "codex": ("chatgpt.com", "openai.com"),
}


@dataclass(frozen=True)
class ClientIdentity:
    name: str
    host: str  # who it really is: the CIMD host or, with DCR, the redirect's
    verified: bool  # CIMD: backed by its domain; DCR: anyone registered it


def _within(host: str, domains: tuple[str, ...]) -> bool:
    return any(host == domain or host.endswith("." + domain) for domain in domains)


def client_identity(client: OAuthClient, redirect_uri: str, *, warned: bool = False) -> ClientIdentity:
    """`warned`: whoever shows the name also says, next to it, that nobody has verified it (the consent page of the
    connector). Then a program of this device keeps the one it gives itself."""
    verified = client.kind in ("cimd", "first_party")
    host = (urlsplit(client.client_id if client.kind == 'cimd' else redirect_uri).hostname or "").lower()
    name = client.client_name
    if warned and client.kind == 'dcr' and is_loopback_uri(redirect_uri):
        # Claude Code and Codex come this way. The access never leaves the device, and it is how the person knows them.
        return ClientIdentity(name, host, verified)
    folded = name.casefold()
    for brand, domains in RESERVED_BRANDS.items():
        if brand in folded and not _within(host, domains):
            name = f"Aplicación de {host}"
            break
    return ClientIdentity(name, host, verified)


def _metadata(client_id: str, name: str, uris: list[str]) -> str:
    redirects = json.dumps(uris, ensure_ascii=False, separators=(",", ":"))
    # Count bytes after JSON escaping. A limit on characters alone is not a storage bound.
    if sum(len(part.encode()) for part in (client_id, name, redirects)) > oauth_storage.CLIENT_BYTES:
        raise ValueError(REQUEST_TOO_LARGE)
    return redirects


def register_client(session: Session, client_id: str, body: dict) -> OAuthClient:
    """DCR. Returns the client it creates or raises ``ValueError`` with the reason."""
    uris = body.get("redirect_uris")
    if not isinstance(uris, list) or not uris or len(uris) > MAX_REDIRECT_URIS:
        raise ValueError("redirect_uris debe ser una lista de 1 a 10 URIs")
    if not all(valid_redirect_uri(uri) for uri in uris):
        raise ValueError("Cada redirect_uri debe ser https o http en loopback, sin fragmento")
    grant_types = body.get("grant_types") or ["authorization_code"]
    if not isinstance(grant_types, list) or not set(grant_types) <= {"authorization_code", "refresh_token"}:
        raise ValueError("Solo se admiten authorization_code y refresh_token")
    name = clean_name(body.get("client_name"), "Agente")
    redirects = _metadata(client_id, name, uris)
    oauth_storage.admit_client(session, client_id)
    client = OAuthClient(client_id=client_id, kind="dcr", client_name=name, redirect_uris=redirects)
    session.add(client)
    return client


def is_cimd_client_id(client_id: str) -> bool:
    return client_id.startswith("https://")


def _valid_cimd_url(url: str) -> bool:
    if len(url) > MAX_URI_LENGTH:
        return False
    try:
        parts = urlsplit(url)
        parts.port
    except ValueError:
        return False
    return (parts.scheme == "https" and plain_host(parts.hostname) and parts.path not in ("", "/")
            and not parts.fragment and not parts.username and not parts.password)



class _Slots:
    """A counter of places that fails at once instead of waiting (it works across loops and threads)."""

    def __init__(self, size: int):
        self.size, self.used, self._lock = size, 0, threading.Lock()

    def take(self) -> bool:
        with self._lock:
            if self.used >= self.size:
                return False
            self.used += 1
            return True

    def give(self) -> None:
        with self._lock:
            self.used -= 1


# Downloading a CIMD document is the only thing that makes the server call a URL chosen by an unauthenticated caller.
# Limits so that a slow or malicious server cannot hang this one: a total deadline (DNS + connection + headers + body),
# few downloads at a time, and failures remembered for a while.
CIMD_DEADLINE_SECONDS = 5.0
_fetch_slots = _Slots(4)
# getaddrinfo cannot be cancelled: it runs in its own threads, never in those of the routes. If all four are stuck on
# slow DNS, it refuses without waiting.
_dns_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="cimd-dns")
_dns_slots = _Slots(4)
CIMD_FAILURE_TTL_SECONDS = 300
_recent_failures: dict[str, float] = {}
_MAX_REMEMBERED_FAILURES = 1024
# A single message for the outside: the different reasons would work as an oracle about the network.
CIMD_FAILED = "No se ha podido verificar la aplicación que intenta conectarse."


def _remember_failure(url: str) -> None:
    if len(_recent_failures) >= _MAX_REMEMBERED_FAILURES:
        _recent_failures.pop(next(iter(_recent_failures)))
    _recent_failures[url] = time.monotonic() + CIMD_FAILURE_TTL_SECONDS


def _failed_recently(url: str) -> bool:
    expiry = _recent_failures.get(url)
    if expiry is None:
        return False
    if expiry < time.monotonic():
        _recent_failures.pop(url, None)
        return False
    return True


def _getaddrinfo(host: str, port: int) -> list:
    return socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)


async def _resolve_public(host: str, port: int) -> str:
    """The first IP of ``host``, if all of them are public; otherwise ``ClientError``."""
    if not _dns_slots.take():
        raise ClientBusy("DNS ocupado")
    future = _dns_pool.submit(_getaddrinfo, host, port)
    future.add_done_callback(lambda _f: _dns_slots.give())
    try:
        infos = await asyncio.wrap_future(future)
    except (OSError, UnicodeError) as exc:
        raise ClientError("No se resuelve el host") from exc
    addresses = [ipaddress.ip_address(info[4][0]) for info in infos]
    if not addresses or not all(address.is_global for address in addresses):
        raise ClientError("El host no es público")
    return str(addresses[0])


async def _download(scheme: str, ip: str, port: int, host: str, target: str) -> bytes:
    """GET to the IP already validated, with the real name in ``Host`` and in SNI: there is no second resolution that
    could point elsewhere, and the certificate is checked against the host of the client_id."""
    literal = f"[{ip}]" if ":" in ip else ip
    default_port = 443 if scheme == "https" else 80
    host_header = host if port == default_port else f"{host}:{port}"
    async with httpx.AsyncClient(trust_env=False, follow_redirects=False,
                                 timeout=CIMD_DEADLINE_SECONDS) as http:
        request = http.build_request("GET", f"{scheme}://{literal}:{port}{target}",
                                     headers={"Host": host_header, "Accept": "application/json"},
                                     extensions={"sni_hostname": host})
        response = await http.send(request, stream=True)
        try:
            if response.status_code != 200:
                raise ClientError(f"HTTP {response.status_code}")
            body = b""
            async for chunk in response.aiter_bytes():
                body += chunk
                if len(body) > CIMD_MAX_BYTES:
                    raise ClientError("Documento demasiado grande")
            return body
        finally:
            await response.aclose()


async def _fetch(url: str) -> dict:
    parts = urlsplit(url)
    host, port = parts.hostname or "", parts.port or 443
    target = parts.path + (f"?{parts.query}" if parts.query else "")
    try:
        # A clock deadline for everything: whatever does not finish in time is cancelled, even if the server sends the
        # headers or the body one byte at a time.
        with anyio.fail_after(CIMD_DEADLINE_SECONDS):
            ip = await _resolve_public(host, port)
            body = await _download("https", ip, port, host, target)
    except TimeoutError as exc:
        raise ClientError("Tiempo agotado") from exc
    except httpx.HTTPError as exc:
        raise ClientError("Fallo HTTP") from exc
    try:
        document = json.loads(body)
    except ValueError as exc:
        raise ClientError("No es JSON") from exc
    if not isinstance(document, dict):
        raise ClientError("No es un objeto JSON")
    return document


async def fetch_metadata_document(url: str) -> dict:
    """Download the CIMD document with every limit. The tests replace it."""
    if not _fetch_slots.take():
        raise ClientBusy("Demasiadas descargas a la vez")
    try:
        return await _fetch(url)
    finally:
        _fetch_slots.give()


def cached_client(session: Session, client_id: str, *, cimd_enabled: bool) -> OAuthClient | None:
    """The client, if it is known and up to date; ``None`` if its CIMD has to be downloaded."""
    if not client_id or len(client_id) > MAX_URI_LENGTH:
        raise ClientError("Falta el client_id")
    if is_cimd_client_id(client_id):
        if not cimd_enabled:
            raise ClientError("Este servidor no admite client_id por URL")
        if not _valid_cimd_url(client_id):
            raise ClientError(CIMD_FAILED)
        cached = session.get(OAuthClient, client_id)
        if cached is not None and cached.fetched_at is not None:
            fetched = cached.fetched_at if cached.fetched_at.tzinfo else cached.fetched_at.replace(tzinfo=timezone.utc)
            if datetime.now(timezone.utc) - fetched < CIMD_REFRESH:
                return cached
        return None
    client = session.get(OAuthClient, client_id)
    if client is None or client.kind != "dcr":
        raise UnknownClient
    return client


def store_cimd_client(session: Session, client_id: str, document: dict) -> OAuthClient:
    if document.get("client_id") != client_id:
        raise ClientError("El documento no corresponde a su client_id")
    uris = document.get("redirect_uris")
    if (not isinstance(uris, list) or not uris or len(uris) > MAX_REDIRECT_URIS
            or not all(valid_redirect_uri(uri) for uri in uris)):
        raise ClientError("redirect_uris no válidas")
    name = clean_name(document.get("client_name"), urlsplit(client_id).hostname or "Agente")
    try:
        redirects = _metadata(client_id, name, uris)
    except ValueError as exc:
        raise ClientError(CIMD_FAILED) from exc
    client = oauth_storage.admit_client(session, client_id) or OAuthClient(
        client_id=client_id, kind="cimd", client_name="", redirect_uris="[]")
    client.client_name = name
    client.redirect_uris = redirects
    client.fetched_at = datetime.now(timezone.utc)
    session.add(client)
    session.commit()
    session.refresh(client)
    return client


async def resolve_client(client_id: str, *, cimd_enabled: bool) -> OAuthClient:
    """The OAuth client of an authorization request, downloading its CIMD if needed.

    The database is used in the threadpool and the download runs in the event loop, so a slow download does not hold any
    of the routes' threads.
    """
    from plane_mcp.first_party import profile
    pinned = profile(client_id)
    if pinned is not None:
        fixed = pinned.client()
        if fixed is None:
            raise ClientError('First-party client is not configured')
        return fixed

    def lookup() -> OAuthClient | None:
        with Session(_engine) as session:
            return cached_client(session, client_id, cimd_enabled=cimd_enabled)

    client = await run_in_threadpool(lookup)
    if client is not None:
        return client
    if _failed_recently(client_id):
        raise ClientError(CIMD_FAILED)
    try:
        document = await fetch_metadata_document(client_id)

        def store() -> OAuthClient:
            with Session(_engine) as session:
                return store_cimd_client(session, client_id, document)

        return await run_in_threadpool(store)
    except ClientError as exc:
        logger.warning("CIMD %s rechazado: %s", client_id, exc)
        if not isinstance(exc, ClientBusy):
            _remember_failure(client_id)
        raise ClientError(CIMD_FAILED) from exc
