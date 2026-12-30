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
SECTIONS = {'me', 'resultados', 'estudio', 'paid', 'recepcion', 'notificaciones', 'avisos', 'hoy-jev', 'plan', 'estudio-orientacion', 'estudio-aporta-ia', 'planificador'}
DEPARTMENT_PARAMS = {'project_id', 'project_ids', 'assignee_ids', 'mine', 'from', 'to'}


def failure(code, status):
    headers = dict(NO_STORE)
    if status == 401:
        headers['WWW-Authenticate'] = 'Bearer resource_metadata="' + tokens.issuer() + '/.well-known/oauth-protected-resource/nexo"'
    return JSONResponse({'error': {'code': code}}, status_code=status, headers=headers)


def access_context(value, *, approve=False):
    with Session(_engine) as session:
        access = tokens.verify_access(session, value)
        if (access is None or access.client_id != nexo_profile.CLIENT_ID
                or access.resource != nexo_profile.resource_url()
                or set(access.scope.split()) not in ({nexo_profile.SCOPE}, {nexo_profile.SCOPE, nexo_profile.APPROVE_SCOPE})):
            return None
        connection = session.get(AgentConnection, access.connection_id)
        if approve and nexo_profile.APPROVE_SCOPE not in access.scope.split():
            return 'insufficient_scope'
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
    if name == 'hoy':
        return failure('section_retired', 410)
    allowed = ({'areas'} if name == 'plan' else
               {'month', 'type', 'project_id', 'project_ids', 'cursor_current', 'cursor_previous'}
               if name == 'planificador' else set() if name in ('me', 'notificaciones', 'avisos') else
               {'project_id', 'from', 'to', 'compare_from', 'compare_to', 'granularity'}
               if name == 'resultados' else {'project_id'} if name == 'hoy-jev' else {'project_id', 'project_ids', 'cursor_items'}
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
        elif name in ('resultados', 'recepcion', 'notificaciones', 'avisos', 'hoy-jev', 'plan', 'estudio-orientacion', 'estudio-aporta-ia') and value.get('workspace_slug') != workspace:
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
async def format_approvals(request: Request):
    if not get_settings().nexo_format_approvals_enabled:
        return failure('not_found', 404)
    if not nexo_profile.internal(request) or nexo_profile.client() is None:
        return failure('invalid_token', 401)
    scheme, _, bearer = request.headers.get('authorization', '').partition(' ')
    if scheme.lower() != 'bearer' or not bearer or len(bearer) > 2048:
        return failure('invalid_token', 401)
    from fastapi.concurrency import run_in_threadpool
    context = await run_in_threadpool(access_context, bearer, approve=True)
    if context is None:
        return failure('invalid_token', 401)
    if isinstance(context, str):
        return failure(context, 403 if context == 'insufficient_scope' else 429)
    try:
        if request.query_params or len(await request.body()) > 12288:
            raise ValueError()
        data = await request.json()
        if (not isinstance(data, dict) or set(data) != {'workspace', 'request_id', 'items'}
                or not isinstance(data['workspace'], str)
                or not re.fullmatch(r'[A-Za-z0-9_-]{1,255}', data['workspace'])
                or str(UUID(data['request_id'])) != data['request_id']
                or not isinstance(data['items'], list) or not 1 <= len(data['items']) <= 20):
            raise ValueError()
        seen = set()
        for item in data['items']:
            if not isinstance(item, dict) or set(item) != {
                    'project_id', 'work_item_id', 'execution_id', 'expected_review_version',
                    'expected_issue_revision', 'artifact_sha256'}:
                raise ValueError()
            if any(str(UUID(item[key])) != item[key] for key in ('project_id', 'work_item_id', 'execution_id')):
                raise ValueError()
            if (item['execution_id'] in seen or type(item['expected_review_version']) is not int
                    or not 0 <= item['expected_review_version'] <= 2147483647
                    or not isinstance(item['expected_issue_revision'], str)
                    or not 1 <= len(item['expected_issue_revision']) <= 80
                    or not item['expected_issue_revision'].strip()
                    or not all(c.isprintable() or c in '\n\r\t' for c in item['expected_issue_revision'])
                    or not isinstance(item['artifact_sha256'], str)
                    or not re.fullmatch(r'[a-f0-9]{64}', item['artifact_sha256'])):
                raise ValueError()
            seen.add(item['execution_id'])
    except (ValueError, TypeError, AttributeError):
        return failure('invalid_request', 400)
    access, credential = context
    try:
        # The public body cannot select identity or native permission. Only the
        # server's encrypted credential crosses the private service boundary.
        value = await plane.service_call('nexo/format-approvals', {**data, **credential})
        if (value.get('schema_version') != 'nexo-format-approvals.v1'
                or value.get('request_id') != data['request_id']
                or not isinstance(value.get('results'), list)
                or len(value['results']) != len(data['items'])
                or [row['execution_id'] for row in value['results']] != [row['execution_id'] for row in data['items']]):
            return failure('section_unavailable', 503)
        return JSONResponse(value, headers=NO_STORE)
    except plane.PlaneError as exc:
        if exc.status_code == 401:
            with Session(_engine) as session:
                tokens.revoke_connection_tokens(session, access.connection_id)
                session.commit()
            return failure('invalid_token', 401)
        if exc.status_code in (400, 403, 404, 405, 429):
            return failure({400: 'invalid_request', 403: 'insufficient_scope',
                            404: 'not_found', 405: 'method_not_allowed', 429: 'rate_limited'}[exc.status_code], exc.status_code)
        return failure('section_unavailable', 503)
    except Exception:
        # Includes an unknown outcome after a lost response: never retry a POST.
        return failure('section_unavailable', 503)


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
