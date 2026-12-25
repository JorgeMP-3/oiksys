"""Private identity resource for Issues; the native user remains authoritative."""
import re
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlmodel import Session

from plane_mcp import issues_profile, branding, plane, tokens
from plane_mcp.config import decrypt, get_settings
from plane_mcp.db import _engine, take_limit
from plane_mcp.models import AgentConnection

router = APIRouter(tags=['issues'])
NO_STORE = {'Cache-Control': 'no-store', 'Pragma': 'no-cache'}


def failure(code, status):
    headers = dict(NO_STORE)
    if status == 401:
        headers['WWW-Authenticate'] = 'Bearer resource_metadata="' + tokens.issuer() + '/.well-known/oauth-protected-resource/nexo/issues"'
    return JSONResponse({'error': {'code': code}}, status_code=status, headers=headers)


def native_identity(value, user_id):
    try:
        user = value['user']
        if (value['schema_version'] != 'nexo-issues-me.v1' or str(UUID(user['id'])) != user_id
                or user['id'] != user_id or type(user['email_verified']) is not bool
                or not isinstance(user['email'], str) or len(user['email']) > 254
                or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', user['email'])):
            return None
        return {'schema_version': 'nexo-issues-me.v1', 'user': {
            'id': user_id, 'email': user['email'], 'email_verified': user['email_verified']}}
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def access_context(value):
    with Session(_engine) as session:
        access = tokens.verify_access(session, value)
        if (access is None or access.client_id != issues_profile.CLIENT_ID
                or access.resource != issues_profile.resource_url() or access.scope != issues_profile.SCOPE):
            return None
        connection = session.get(AgentConnection, access.connection_id)
        allowed = take_limit(session, 'issues-identity-minute', connection.user_id, get_settings().limite_issues_min, 60)
        session.commit()
        if not allowed:
            return 'rate_limited'
        return access, {'token_id': connection.plane_token_id, 'token': decrypt(connection.plane_token_encrypted)}


@router.get('/.well-known/oauth-protected-resource/nexo/issues')
async def metadata():
    return {'resource': issues_profile.resource_url(), 'authorization_servers': [tokens.issuer()],
            'scopes_supported': [issues_profile.SCOPE], 'bearer_methods_supported': ['header'],
            'resource_name': f'{await branding.product_name()} Issues identity'}


@router.get('/nexo/issues/me')
async def me(request: Request):
    if not issues_profile.internal(request) or issues_profile.client() is None:
        return failure('invalid_token', 401)
    scheme, _, bearer = request.headers.get('authorization', '').partition(' ')
    if scheme.lower() != 'bearer' or not bearer or len(bearer) > 2048:
        return failure('invalid_token', 401)
    context = await run_in_threadpool(access_context, bearer)
    if context is None:
        return failure('invalid_token', 401)
    if context == 'rate_limited':
        return failure('rate_limited', 429)
    if request.query_params:
        return failure('invalid_request', 400)
    access, payload = context
    try:
        value = native_identity(await plane.service_call('nexo/issues/me', payload), access.user_id)
        if value is not None:
            return JSONResponse(value, headers=NO_STORE)
    except plane.PlaneError as exc:
        if exc.status_code not in (401, 403):
            return failure('identity_unavailable', 503)
    except Exception:
        return failure('identity_unavailable', 503)
    with Session(_engine) as session:
        tokens.revoke_connection_tokens(session, access.connection_id)
        session.commit()
    return failure('invalid_token', 401)
