"""Private Nexo resource. Plane owns identity, visibility, data and revocation."""
import re
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlmodel import Session

from plane_mcp import branding, nexo_profile, plane, tokens
from plane_mcp.config import decrypt, get_settings
from plane_mcp.db import _engine, take_limit
from plane_mcp.models import AgentConnection, OAuthCode

router = APIRouter(tags=['nexo'])
NO_STORE = {'Cache-Control': 'no-store', 'Pragma': 'no-cache'}
SECTIONS = {'me', 'estudio', 'paid', 'recepcion', 'notificaciones', 'avisos', 'hoy-jev', 'plan', 'estudio-orientacion', 'estudio-aporta-ia'}
DEPARTMENT_PARAMS = {'project_id', 'project_ids', 'assignee_ids', 'mine', 'from', 'to'}


def failure(code, status):
    headers = dict(NO_STORE)
    if status == 401:
        headers['WWW-Authenticate'] = 'Bearer resource_metadata="' + tokens.issuer() + '/.well-known/oauth-protected-resource/nexo"'
    return JSONResponse({'error': {'code': code}}, status_code=status, headers=headers)


def access_context(value):
    with Session(_engine) as session:
        access = tokens.verify_access(session, value)
        if (access is None or access.client_id != nexo_profile.CLIENT_ID
                or access.resource != nexo_profile.resource_url()
                or set(access.scope.split()) not in ({nexo_profile.SCOPE}, {nexo_profile.SCOPE, nexo_profile.APPROVE_SCOPE})):
            return None
        connection = session.get(AgentConnection, access.connection_id)
        allowed = take_limit(session, 'nexo-read-minute', connection.user_id, get_settings().limit_nexo_min, 60)
        session.commit()
        if not allowed:
            return 'rate_limited'
        return access, {'token_id': connection.plane_token_id,
                        'token': decrypt(connection.plane_token_encrypted)}


@router.get('/.well-known/oauth-protected-resource/nexo')
async def metadata():
    return {'resource': nexo_profile.resource_url(), 'authorization_servers': [tokens.issuer()],
            'scopes_supported': nexo_profile.supported_scopes(), 'bearer_methods_supported': ['header'], 'resource_name': branding.NAME}


@router.get('/nexo/me')
@router.get('/nexo/hoy')
@router.get('/nexo/resultados')
@router.get('/nexo/estudio')
@router.get('/nexo/estudio-orientacion')
@router.get('/nexo/estudio-aporta-ia')
@router.get('/nexo/paid')
@router.get('/nexo/recepcion')
@router.get('/nexo/notificaciones')
@router.get('/nexo/avisos')
@router.get('/nexo/hoy-jev')
@router.get('/nexo/plan')
@router.get('/nexo/planificador')
async def section(request: Request):
    if not nexo_profile.internal(request) or nexo_profile.client() is None:
        return failure('invalid_token', 401)
    scheme, _, bearer = request.headers.get('authorization', '').partition(' ')
    if scheme.lower() != 'bearer' or not bearer or len(bearer) > 2048:
        return failure('invalid_token', 401)
    from fastapi.concurrency import run_in_threadpool
    context = await run_in_threadpool(access_context, bearer)
    if context is None:
        return failure('invalid_token', 401)
    if context == 'rate_limited':
        return failure('rate_limited', 429)
    pairs = list(request.query_params.multi_items())
    query = dict(pairs)
    if len(pairs) != len(query):
        return failure('invalid_request', 400)
    workspace = query.pop('workspace', '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,255}', workspace):
        return failure('invalid_workspace', 400)
    access, credential = context
    name = request.url.path.rsplit('/', 1)[-1]
    if name in ('hoy', 'resultados', 'planificador'):
        return failure('section_retired', 410)
    allowed = ({'areas'} if name == 'plan' else
               set() if name in ('me', 'notificaciones', 'avisos') else
               {'project_id'} if name == 'hoy-jev' else {'project_id', 'project_ids', 'cursor_items'}
               if name == 'recepcion' else DEPARTMENT_PARAMS | {'kind'}
               if name in ('estudio-orientacion', 'estudio-aporta-ia') else DEPARTMENT_PARAMS | (
                   {'kind', 'cursor_pending', 'cursor_to_review', 'cursor_performance'} if name == 'estudio'
                   else {'cursor_ready_to_publish', 'cursor_stats', 'cursor_alerts', 'cursor_offer_alerts'}))
    if set(query) - allowed:
        return failure('invalid_request', 400)
    if name == 'plan' and 'areas' in query:
        areas = query['areas'].split(',')
        if len(set(areas)) != len(areas) or set(areas) - {'hoy', 'jev', 'ofertas', 'recepcion'}:
            return failure('invalid_request', 400)
    payload = {**credential, 'section': name, 'workspace': workspace, 'params': query}
    try:
        value = await plane.service_call('nexo/section', payload)
        schema = 'nexo-estudio.v2' if name == 'estudio' else f'nexo-{name}.v1'
        if value.get('schema_version') != schema:
            return failure('section_unavailable', 503)
        if name == 'me':
            if (value['user']['id'] != access.user_id or str(UUID(value['user']['id'])) != access.user_id
                    or value['workspace']['slug'] != workspace):
                return failure('section_unavailable', 503)
        elif name in ('recepcion', 'notificaciones', 'avisos', 'hoy-jev', 'plan', 'estudio-orientacion', 'estudio-aporta-ia') and value.get('workspace_slug') != workspace:
            return failure('section_unavailable', 503)
        return JSONResponse(value, headers=NO_STORE)
    except plane.PlaneError as exc:
        if exc.status_code == 401:
            with Session(_engine) as session:
                tokens.revoke_connection_tokens(session, access.connection_id)
                session.commit()
            return failure('invalid_token', 401)
        if exc.status_code == 403:
            return failure('forbidden', 403)
        if exc.status_code == 404:
            return failure('not_found', 404)
        if exc.status_code == 405:
            return failure('method_not_allowed', 405)
        if exc.status_code == 400:
            return failure(exc.code if exc.code in ('invalid_request', 'invalid_workspace', 'invalid_cursor') else 'invalid_request', 400)
        if exc.status_code == 409:
            return failure(exc.code if exc.code in ('read_limit', 'read_conflict') else 'read_conflict', 409)
        if exc.status_code == 429:
            return failure('rate_limited', 429)
        return failure('section_unavailable', 503)
    except Exception:
        return failure('section_unavailable', 503)


@router.post('/nexo/estudio/format-approvals/')
async def retired_approval(request: Request):
    if not nexo_profile.internal(request) or nexo_profile.client() is None:
        return failure('invalid_token', 401)
    return failure('section_retired', 410)


@router.api_route('/nexo/{path:path}', methods=['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])
def no_redirect(path):
    # The parent app retains its OAuth/MCP slash behavior. This namespace never
    # redirects a bearer to another URL and exposes no generic proxy or writes.
    return failure('method_not_allowed', 405) if path in SECTIONS else failure('not_found', 404)


async def check_grant(form, *, profile=nexo_profile):
    """A native revocation also blocks a fresh code exchange or refresh."""
    from plane_mcp.oauth import _oauth_error
    with Session(_engine) as session:
        if form.get('grant_type') == 'authorization_code':
            grant = session.get(OAuthCode, tokens.digest(form.get('code', '')))
            if grant is None or grant.used:
                return None  # The standard exchange rejects/revokes reuse.
        elif form.get('grant_type') == 'refresh_token':
            grant = tokens.live_token(session, form.get('refresh_token', ''), 'refresh')
        else:
            return None
        if grant is None or grant.client_id != profile.CLIENT_ID:
            return None
        if not profile.valid_scope(grant.scope):
            return _oauth_error('invalid_scope', 'Nexo scope is unavailable')
        connection = session.get(AgentConnection, grant.connection_id)
        if connection is None or connection.revoked_at is not None:
            return None
        connection_id, user_id = connection.id, connection.user_id
        payload = {'token_id': connection.plane_token_id, 'token': decrypt(connection.plane_token_encrypted)}
    try:
        if profile.PURPOSE == 'nexo_issues':
            from plane_mcp.issues import native_identity
            native = native_identity(await plane.service_call('nexo/issues/me', payload), user_id)
            if native is not None:
                return None
        else:
            native = await plane.service_call('nexo/check', payload)
        if (profile.PURPOSE == 'nexo' and native.get('user_id') == user_id and (nexo_profile.APPROVE_SCOPE not in grant.scope.split()
                or native.get('can_approve') is True)):
            return None
    except plane.PlaneError as exc:
        if exc.status_code not in (401, 403):
            return _oauth_error('server_error', 'Plane connection unavailable', 503)
    except Exception:
        return _oauth_error('server_error', 'Plane connection unavailable', 503)
    with Session(_engine) as session:
        tokens.revoke_connection_tokens(session, connection_id)
        session.commit()
    return _oauth_error('invalid_grant', 'Native Nexo authorization revoked')
