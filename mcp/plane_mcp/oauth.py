"""OAuth 2.1 authorization server for the agents' connectors.

What Claude and ChatGPT ask of a remote MCP server today:
- RFC 8414 metadata (authorization server) and RFC 9728 (protected resource);
- public clients by CIMD or, otherwise, by dynamic registration (RFC 7591);
- an authorization code with mandatory PKCE S256 and the ``iss`` parameter in the answer (RFC 9207), which lets ChatGPT
  use a stable redirect;
- tokens bound to the resource ``<public_base_url>/mcp`` (RFC 8707) and refresh with rotation: the refresh token used
  stops being valid and an invalid one gives ``invalid_grant``.

These routes do not hang from ``/api``: they are not part of the application's contract.
"""

import base64
import logging
import hashlib
import hmac
import re
import secrets
import time
from functools import lru_cache
from ipaddress import ip_address, ip_network
from urllib.parse import unquote, urlencode, urlsplit, urlunsplit

import httpx
import jwt
from fastapi import APIRouter, Depends, Form, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import update
from sqlmodel import Session, select

from plane_mcp import agent_connections, tokens, revocations, nexo_profile, issues_profile, first_party, branding
from plane_mcp.clients import (
    ClientError,
    UnknownClient,
    client_identity,
    client_redirect_uris,
    redirect_matches,
    register_client,
    resolve_client,
)
from plane_mcp.config import get_settings
from plane_mcp.installation import PORTAL_ORIGIN
from plane_mcp.db import _engine, get_session
from plane_mcp.models import AgentConnection, OAuthClient, OAuthCode, OAuthToken
from plane_mcp.models import User
from plane_mcp import oauth_storage, renewals
from plane_mcp.models import PendingAuthorization
from plane_mcp.config import encrypt
from plane_mcp.pages import DOOR_FULL, REQUEST_TOO_LARGE, error_page, unknown_client_page
from plane_mcp.plane import service_call
import json
from datetime import datetime, timezone

router = APIRouter(tags=["oauth"])

REQUEST_TTL_SECONDS = 900
NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}
_VERIFIER = re.compile(r"^[A-Za-z0-9\-._~]{43,128}$")


# --- Metadatos ----------------------------------------------------------------
@router.get("/.well-known/oauth-authorization-server")
def authorization_server_metadata() -> dict:
    iss = tokens.issuer()
    return {
        "issuer": iss,
        "authorization_endpoint": f"{iss}/oauth/authorize",
        "token_endpoint": f"{iss}/oauth/token",
        "registration_endpoint": f"{iss}/oauth/register",
        "revocation_endpoint": f"{iss}/oauth/revoke",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"] + (["client_secret_basic"] if first_party.configured() else []),
        "revocation_endpoint_auth_methods_supported": ["none"] + (["client_secret_basic"] if first_party.configured() else []),
        "scopes_supported": [tokens.SCOPE, "offline_access"] + [scope for p in first_party.configured() for scope in p.supported_scopes()],
        "client_id_metadata_document_supported": get_settings().oauth_cimd_enabled,
        "authorization_response_iss_parameter_supported": True,
    }


@router.get("/.well-known/oauth-protected-resource/mcp")
@router.get("/.well-known/oauth-protected-resource")
async def protected_resource_metadata() -> dict:
    return {
        "resource": tokens.resource_url(),
        "authorization_servers": [tokens.issuer()],
        "scopes_supported": [tokens.SCOPE],
        "bearer_methods_supported": ["header"],
        "resource_name": branding.NAME,
    }


# --- Helpers ---------------------------------------------------------------
def _request_key() -> bytes:
    # A key of its own, derived from the secret: a signed request is never valid as a session of the application, nor
    # the other way round.
    return hmac.new(get_settings().jwt_secret.encode(), b"oauth-authorize-request", hashlib.sha256).digest()


def _sign_request(payload: dict) -> str:
    now = int(time.time())
    return jwt.encode({**payload, "iat": now, "exp": now + REQUEST_TTL_SECONDS}, _request_key(), algorithm="HS256")


def _read_request(value: str) -> dict:
    return jwt.decode(value, _request_key(), algorithms=["HS256"])


def _with_params(uri: str, **params: str | None) -> str:
    parts = urlsplit(uri)
    extra = urlencode({k: v for k, v in params.items() if v is not None})
    query = f"{parts.query}&{extra}" if parts.query else extra
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _normal_resource(value: str) -> str:
    parts = urlsplit(value.strip())
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path.rstrip("/"), parts.query, ""))


def _is_our_resource(value: str | None) -> bool:
    return value is None or _normal_resource(value) == _normal_resource(tokens.resource_url())


def _oauth_error(error: str, description: str, status_code: int = 400) -> JSONResponse:
    return JSONResponse({"error": error, "error_description": description},
                        status_code=status_code, headers=NO_STORE)


def _nexo_client_error():
    return JSONResponse({'error': 'invalid_client', 'error_description': f'{branding.NAME} confidential client authentication required'},
        status_code=401, headers={**NO_STORE, 'WWW-Authenticate': f'Basic realm="{branding.NAME}"'})


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _renewal_peer(request: Request) -> str:
    # Private installations have a *.ts.net address (deploy/server/addresses.py).
    # Never fall back to the shared address of Serve, including with an older proxy.
    private = (urlsplit(get_settings().public_base_url).hostname or "").rstrip(".").endswith(".ts.net")
    try:
        if not private:
            return str(ip_address(_client_ip(request)))
        device, = request.headers.getlist("x-oiksys-device")
        address = ip_address(device)
        if "%" not in device and (address in ip_network("100.64.0.0/10") or address in ip_network("fd7a:115c:a1e0::/48")):
            return str(address)
    except ValueError:
        pass
    return "unknown"


# Dynamic registration (RFC 7591) --------------------------------------------------------------------------------------
@router.post("/oauth/register", status_code=201)
async def register(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except ValueError:
        return _oauth_error("invalid_client_metadata", "El cuerpo debe ser JSON")
    if not isinstance(body, dict):
        return _oauth_error("invalid_client_metadata", "El cuerpo debe ser un objeto JSON")
    return await run_in_threadpool(_register, body, _client_ip(request))


def _register(body: dict, ip: str) -> JSONResponse:
    with Session(_engine) as session:
        try:
            if not oauth_storage.visitor(session, "oauth-register-ip", ip, get_settings().limit_oauth_register_h):
                session.commit()
                return _oauth_error("invalid_request", "Demasiados registros. Prueba más tarde.", 429)
            client_id = "plane_cl_" + secrets.token_urlsafe(16)
            client = register_client(session, client_id, body)
        except oauth_storage.Full:
            return _oauth_error("temporarily_unavailable", DOOR_FULL, 503)
        except ValueError as exc:
            session.commit()
            return _oauth_error("invalid_redirect_uri" if "redirect" in str(exc) else "invalid_client_metadata",
                                str(exc))
        session.commit()
        return JSONResponse({
            "client_id": client.client_id,
            "client_id_issued_at": int(client.created_at.timestamp()),
            "client_name": client.client_name,
            "redirect_uris": client_redirect_uris(client),
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
        }, status_code=201, headers=NO_STORE)


# Authorization --------------------------------------------------------------------------------------------------------
def _start(ip, client, bridge_state, encoded):
    with Session(_engine) as session:
        try:
            if not oauth_storage.visitor(session, "oauth-authorize-ip", ip, get_settings().limit_oauth_authorize_h):
                session.commit()
                return _oauth_error("invalid_request", "Too many authorization requests", 429)
            # Resolution ran before the writer lock. Do not start after concurrent expiry.
            if client.kind != "first_party" and session.get(OAuthClient, client.client_id) is None:
                return unknown_client_page()
            oauth_storage.admit_request(session, PendingAuthorization(
                id=tokens.digest(bridge_state), request_data=encoded, expires_at=int(time.time()) + REQUEST_TTL_SECONDS))
        except oauth_storage.Full:
            return error_page(DOOR_FULL, 503)
        session.commit()


@router.get("/oauth/authorize")
async def authorize(request: Request):
    # Asynchronous: downloading a CIMD cannot hold one of the routes' threads.
    q = request.query_params
    try:
        client = await resolve_client(q.get("client_id", ""), cimd_enabled=get_settings().oauth_cimd_enabled)
    except oauth_storage.Full:
        return error_page(DOOR_FULL, 503)
    except UnknownClient:
        return unknown_client_page()
    except ClientError as exc:
        return error_page(str(exc))
    registered = client_redirect_uris(client)
    redirect_uri = q.get("redirect_uri") or (registered[0] if len(registered) == 1 else "")
    profile = first_party.profile(client.client_id) if client.kind == 'first_party' else None
    matched = redirect_uri in registered if profile else redirect_matches(redirect_uri, registered)
    if not redirect_uri or not matched:
        return error_page("La dirección de vuelta no está registrada para esta aplicación.")

    state = q.get("state")

    def fail(error: str, description: str):
        # Anyone can register a DCR client with any redirect: if its errors redirected, this service would be an open
        # redirector (RFC 9700 §4.11.2).
        if client.kind == "dcr":
            return error_page(description)
        return RedirectResponse(_with_params(redirect_uri, error=error, error_description=description,
                                             state=state, iss=tokens.issuer()), status_code=302)

    if q.get("response_type") != "code":
        return fail("unsupported_response_type", "Solo se admite response_type=code")
    challenge = q.get("code_challenge") or ""
    if q.get("code_challenge_method") != "S256" or not _VERIFIER.match(challenge):
        return fail("invalid_request", "PKCE con S256 es obligatorio")
    if profile:
        if q.get('resource') != profile.resource_url():
            return fail('invalid_target', 'The resource must be Nexo')
        if not profile.valid_scope(q.get('scope', '')):
            return fail('invalid_scope', 'Nexo scope is unavailable')
    elif set(q.get('scope', '').split()) & {nexo_profile.APPROVE_SCOPE, issues_profile.SCOPE}:
        return fail('invalid_scope', 'The approval scope is exclusive to Nexo')
    elif not _is_our_resource(q.get("resource")):
        return fail("invalid_target", "El recurso no es este servidor MCP")
    # Unknown scopes are ignored (RFC 6749 §3.3): the real permission is decided by the user's settings, not by the
    # token.
    identity = client_identity(client, redirect_uri, warned=get_settings().connect_enabled and not profile)
    if any(len(str(v)) > 2048 for v in q.values()):
        return fail("invalid_request", "Authorization parameter too long")
    if profile is None and not get_settings().connect_enabled:
        return _oauth_error("server_error", "Portal connection unavailable", 503)
    bridge_state = secrets.token_urlsafe(32)
    data = {"client_id": client.client_id, "client_name": identity.name,
            "client_host": identity.host, "verified": identity.verified,
            "redirect_uri": redirect_uri, "code_challenge": challenge, "state": state}
    if profile:
        data.update(purpose=profile.PURPOSE, resource=profile.resource_url(),
                    scope=profile.token_scope(q.get('scope', '')))
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if len(encoded.encode()) > oauth_storage.REQUEST_BYTES:
        return error_page(REQUEST_TOO_LARGE)
    refusal = await run_in_threadpool(_start, _client_ip(request), client, bridge_state, encoded)
    if refusal is not None:
        return refusal
    if profile is None:
        response = RedirectResponse(PORTAL_ORIGIN + "/auth/mcp/connect?" + urlencode({"request": bridge_state}),
                                    status_code=302, headers=NO_STORE)
        response.set_cookie("__Host-mcp-connect", bridge_state, max_age=REQUEST_TTL_SECONDS,
                            httponly=True, secure=tokens.issuer().startswith("https://"), samesite="lax", path="/")
        return response
    try:
        pending = await service_call(profile.REQUEST_PATH, {"state": bridge_state,
                   "client_name": identity.name, "client_host": identity.host,
                   "verified": identity.verified, 'scope': data['scope']})
    except Exception as exc:
        logging.getLogger(__name__).warning("Plane authorization handshake failed (%s)", type(exc).__name__)
        return _oauth_error("server_error", "Plane connection unavailable", 503)
    response = RedirectResponse(get_settings().plane_public_url.rstrip("/") +
                    "/auth/mcp/connect/?request=" + pending["request"], status_code=302, headers=NO_STORE)
    response.set_cookie("plane_mcp_state", bridge_state, max_age=REQUEST_TTL_SECONDS,
                        httponly=True, secure=tokens.issuer().startswith("https://"), samesite="lax", path="/oauth/callback")
    return response


@router.get("/oauth/callback")
async def plane_callback(request: Request, state: str = Query(max_length=2048),
                         code: str = Query("", max_length=2048), error: str = Query("", max_length=100)):
    cookie = request.cookies.get("plane_mcp_state", "")
    if not cookie or not hmac.compare_digest(cookie, state):
        return error_page("Este navegador no es el que empezó la conexión.")
    with Session(_engine) as session:
        pending = session.get(PendingAuthorization, tokens.digest(state))
        if pending is None or pending.used or pending.expires_at <= int(time.time()):
            return error_page("La solicitud ha caducado o ya se ha usado.")
        claimed = session.exec(update(PendingAuthorization).where(
                    PendingAuthorization.id == pending.id, PendingAuthorization.used.is_(False)).values(used=True))
        if claimed.rowcount != 1:
            return error_page("La solicitud ya se ha usado.")
        data = json.loads(pending.request_data)
        profile = first_party.profile(data['client_id'])
        if (not profile or data.get('purpose') != profile.PURPOSE or data.get('resource') != profile.resource_url()
                or not profile.valid_scope(data.get('scope', ''))):
            return error_page(f'La autorización de {branding.NAME} no es válida.')
        session.commit()
    if error:
        response = RedirectResponse(_with_params(data["redirect_uri"], error="access_denied",
                   state=data["state"], iss=tokens.issuer()), status_code=303, headers=NO_STORE)
    else:
        try:
            exchanged = await service_call('exchange', {'code': code, 'state': state})
        except Exception:
            return error_page("Plane no ha confirmado la autorización.")
        if (exchanged.get('purpose') != profile.PURPOSE
                or exchanged.get('allow_delete') is not False
                or exchanged.get('levels') != profile.native_levels(data['scope'])):
            try:
                await service_call('revoke', {'token_id': exchanged['token_id']})
            except Exception:
                logging.getLogger(__name__).warning('Nexo credential exchange rejected')
            return error_page(f'La autorización de {branding.NAME} no es válida.')
        with Session(_engine) as session:
            user = session.get(User, exchanged["user_id"]) or User(id=exchanged["user_id"])
            session.add(user)
            # Each authorization has its own Plane credential. Old connections are
            # never overwritten, so another browser cannot replace an active identity.
            connection = AgentConnection(user_id=user.id, client_id=data["client_id"],
                         client_name=data["client_name"], levels=json.dumps(exchanged["levels"]),
                         allow_delete=exchanged["allow_delete"],
                         plane_token_encrypted=encrypt(exchanged["token"]), plane_token_id=exchanged["token_id"])
            session.add(connection)
            session.flush()
            oauth_code = tokens.issue_code(session, user=user, connection=connection,
                         redirect_uri=data["redirect_uri"], code_challenge=data["code_challenge"],
                         resource=data['resource'], scope=data['scope'])
            session.commit()
        response = RedirectResponse(_with_params(data["redirect_uri"], code=oauth_code,
                    state=data["state"], iss=tokens.issuer()), status_code=303, headers=NO_STORE)
    response.delete_cookie("plane_mcp_state", path="/oauth/callback")
    return response


# --- Token --------------------------------------------------------------------
def _client_id_from(form: dict, authorization: str | None) -> str:
    if form.get("client_id"):
        return form["client_id"]
    # A client that registered as confidential may send Basic; here all of them are public and PKCE is what protects the
    # code, so the id is enough.
    if authorization and authorization.lower().startswith("basic "):
        try:
            decoded = base64.b64decode(authorization[6:]).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            return ""
        return unquote(decoded.split(":", 1)[0])
    return ""


@router.post("/oauth/token")
async def token(request: Request) -> JSONResponse:
    form = {k: v for k, v in (await request.form()).items() if isinstance(v, str)}
    if any(len(v) > 4096 for v in form.values()):
        return _oauth_error("invalid_request", "Token parameter too long")
    profile = (first_party.profile(form.get('client_id')) or
               first_party.profile(_client_id_from({}, request.headers.get('authorization'))))
    if profile is not None:
        if not profile.internal(request) or not profile.authenticated(form, request.headers.get('authorization')):
            return _nexo_client_error()
        if form.get('resource') != profile.resource_url():
            return _oauth_error('invalid_target', 'The resource must be Nexo')
        from plane_mcp.nexo import check_grant
        denied = await check_grant(form, profile=profile)
        if denied is not None:
            return denied
    # Neither the first token nor a renewal is given to somebody whose access has ended since they accepted.
    holds = await agent_connections.grant_holds(form)
    if holds is None:
        return _oauth_error('temporarily_unavailable', 'The portal has not said who the person is. Retry later.', 503)
    if not holds:
        return _oauth_error('invalid_grant', 'The connection is over; connect again')
    if form.get('grant_type') == 'authorization_code':
        with Session(_engine) as session:
            code = session.get(OAuthCode, tokens.digest(form.get('code', '')))
            connection = session.get(AgentConnection, code.connection_id) if code else None
            link = (connection.person_id, connection.user_id, connection.plane_generation) if connection and connection.person_id and connection.plane_generation else None
        if link:
            from plane_mcp.connect import person_profile
            current = await person_profile(link[0])
            if not current or current.plane_user_id != link[1] or current.generation != link[2]:
                return _oauth_error('invalid_grant', 'Plane link changed; reconnect')
    response = await run_in_threadpool(_token, form, request.headers.get("authorization"), _renewal_peer(request))
    connection_id, affected = None, None
    if response.status_code == 200 and form.get('grant_type') == 'authorization_code':
        with Session(_engine) as session:
            code = session.get(OAuthCode, tokens.digest(form['code']))
            connection_id = code.connection_id
            connection = session.get(AgentConnection, code.connection_id)
            from sqlalchemy import and_, or_
            identity = (or_(AgentConnection.person_id == connection.person_id,
                and_(AgentConnection.person_id.is_(None), AgentConnection.user_id == connection.user_id))
                if connection.person_id and connection.plane_generation else AgentConnection.person_id == connection.person_id
                if connection.person_id else AgentConnection.user_id == code.user_id)
            affected = session.exec(select(AgentConnection.id).where(
                identity, AgentConnection.client_id == code.client_id,
                AgentConnection.revoked_at.is_not(None))).all()
    if not await revocations.deliver_pending(affected) and connection_id is not None:
        with Session(_engine) as session:
            tokens.revoke_connection_tokens(session, connection_id, 'program')
            session.commit()
        return _oauth_error('server_error', 'Native revocation is pending. Reconnect after Plane becomes available.', 503)
    return response


def _token_response(pair: tokens.TokenPair) -> JSONResponse:
    return JSONResponse({
        "access_token": pair.access_token, "token_type": "Bearer", "expires_in": pair.expires_in,
        "refresh_token": pair.refresh_token, "scope": pair.scope,
    }, headers=NO_STORE)


def _token(form: dict, authorization: str | None, peer: str) -> JSONResponse:
    client_id = _client_id_from(form, authorization)
    if not client_id:
        return _oauth_error("invalid_client", "Falta client_id", 401)
    profile = first_party.profile(client_id)
    if profile is not None:
        if not profile.authenticated(form, authorization):
            return _nexo_client_error()
        if form.get('resource') != profile.resource_url():
            return _oauth_error('invalid_target', 'The resource must be Nexo')
        if 'scope' in form and not profile.valid_scope(form['scope']):
            return _oauth_error('invalid_scope', 'Nexo scope cannot be changed')
    elif not _is_our_resource(form.get("resource")):
        return _oauth_error("invalid_target", "El recurso no es este servidor MCP")
    grant_type = form.get("grant_type")
    with Session(_engine) as session:
        # A concurrent request must see the committed rotation or cut, never a stale token
        # in the session's identity map. The portal check above runs outside this lock.
        if grant_type == "refresh_token":
            session.connection().exec_driver_sql("BEGIN IMMEDIATE")
        # A program registered after the backup that was restored, or purged since. Only this answer makes it forget who it
        # was here and register again (RFC 6749, 5.2); with invalid_grant it comes back with the same client_id for ever.
        if profile is None and session.get(OAuthClient, client_id) is None:
            return _oauth_error("invalid_client", "Cliente desconocido", 401)
        if grant_type == "authorization_code":
            return _exchange_code(session, form, client_id)
        if grant_type == "refresh_token":
            return _refresh(session, form, client_id, peer)
    return _oauth_error("unsupported_grant_type", "Solo authorization_code y refresh_token")


def _exchange_code(session: Session, form: dict, client_id: str) -> JSONResponse:
    code = session.get(OAuthCode, tokens.digest(form.get("code", "")))
    if code is None or code.expires_at <= int(time.time()) or code.client_id != client_id:
        return _oauth_error("invalid_grant", "El código no es válido o ha caducado")
    profile = first_party.profile(client_id)
    if profile is not None and (not profile.valid_scope(code.scope)
            or 'scope' in form and profile.token_scope(form['scope']) != code.scope):
        return _oauth_error('invalid_scope', 'Nexo scope cannot be changed')
    if code.used:
        # RFC 6749 §4.1.2: a code used twice invalidates what was issued with it.
        tokens.revoke_connection_tokens(session, code.connection_id, 'program')
        session.commit()
        return _oauth_error("invalid_grant", "El código ya se ha usado")
    if form.get("redirect_uri") != code.redirect_uri:
        return _oauth_error("invalid_grant", "redirect_uri no coincide")
    verifier = form.get("code_verifier", "")
    expected = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii", "ignore")).digest()).rstrip(b"=")
    if not _VERIFIER.match(verifier) or not hmac.compare_digest(expected.decode(), code.code_challenge):
        return _oauth_error("invalid_grant", "code_verifier no válido")
    # A conditional mark: of two exchanges at the same time only one changes the row.
    claimed = session.exec(update(OAuthCode).where(OAuthCode.code_hash == code.code_hash,
                                                   OAuthCode.used.is_(False)).values(used=True))
    if claimed.rowcount != 1:
        tokens.revoke_connection_tokens(session, code.connection_id, 'program')
        session.commit()
        return _oauth_error("invalid_grant", "El código ya se ha usado")
    user = session.get(User, code.user_id)
    connection = session.get(AgentConnection, code.connection_id)
    if (user is None or user.auth_version != code.auth_version
            or connection is None or connection.revoked_at is not None):
        session.commit()
        return _oauth_error("invalid_grant", "La autorización ya no es válida")
    # Only a validated code exchange confirms the new consent, not a browser callback.
    revocations.reduce_consent(session, user.id, client_id,
        json.loads(connection.levels), connection.allow_delete, exclude_connection_id=connection.id,
        person_id=connection.person_id, verified_plane=bool(connection.person_id and connection.plane_generation))
    pair = tokens.issue_tokens(session, user_id=user.id, connection_id=connection.id, client_id=client_id,
                               resource=code.resource, scope=code.scope, auth_version=code.auth_version)
    session.commit()
    return _token_response(pair)


def _reuse_detected(session: Session, connection_id: str) -> JSONResponse:
    """Outside recovery of the last response, reuse cuts the whole connection (RFC 9700 §4.14.2)."""
    tokens.revoke_connection_tokens(session, connection_id, 'program')
    session.commit()
    return _oauth_error("invalid_grant", "El refresh token ya se había usado")


def _refresh(session: Session, form: dict, client_id: str, peer: str) -> JSONResponse:
    previous = form.get("refresh_token", "")
    presented = session.get(OAuthToken, tokens.digest(previous))
    if presented is not None and presented.kind == "refresh" and presented.revoked and presented.client_id == client_id:
        pair = renewals.repeat(session, presented, previous, peer)
        if pair:
            session.commit()
            return _token_response(pair)
        return _reuse_detected(session, presented.connection_id)
    current = tokens.live_token(session, previous, "refresh")
    if current is None or current.client_id != client_id:
        return _oauth_error("invalid_grant", "El refresh token no es válido")
    profile = first_party.profile(client_id)
    if profile is not None and (not profile.valid_scope(current.scope)
            or 'scope' in form and profile.token_scope(form['scope']) != current.scope):
        return _oauth_error('invalid_scope', 'Nexo scope cannot be changed')
    rotated = session.exec(update(OAuthToken).where(OAuthToken.token_hash == current.token_hash,
                                                    OAuthToken.revoked.is_(False)).values(revoked=True))
    if rotated.rowcount != 1:
        return _reuse_detected(session, current.connection_id)
    pair = tokens.issue_tokens(session, user_id=current.user_id, connection_id=current.connection_id,
                               client_id=client_id, resource=current.resource, scope=current.scope,
                               auth_version=current.auth_version, rotation=renewals.rotate(session, current, previous, peer))
    session.commit()
    return _token_response(pair)


# Revocation (RFC 7009) ------------------------------------------------------------------------------------------------
@router.post("/oauth/revoke")
async def revoke(request: Request, token: str = Form("", max_length=2048), client_id: str = Form("", max_length=2048)):
    with Session(_engine) as session:
        row = session.get(OAuthToken, tokens.digest(token)) if token else None
        basic_id = _client_id_from({}, request.headers.get('authorization'))
        profile = (first_party.profile(client_id) or first_party.profile(basic_id)
                   or (first_party.profile(row.client_id) if row else None))
        if profile is not None:
            if not profile.internal(request) or not profile.authenticated(
                    {'client_id': client_id} if client_id else {}, request.headers.get('authorization')):
                return _nexo_client_error()
            if row is not None and row.client_id != profile.CLIENT_ID:
                return JSONResponse({}, headers=NO_STORE)
        if row is not None and (not client_id or client_id == row.client_id):
            connection = session.get(AgentConnection, row.connection_id)
            tokens.revoke_connection_tokens(session, row.connection_id, 'program')
            session.commit()
            if not await revocations.deliver_pending([connection.id]):
                return _oauth_error("server_error", "Plane revocation pending; retry", 503)
    return JSONResponse({}, headers=NO_STORE)
