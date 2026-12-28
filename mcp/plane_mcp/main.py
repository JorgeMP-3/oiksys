from contextlib import asynccontextmanager
import asyncio
import json
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from starlette.routing import Route
from starlette.concurrency import run_in_threadpool
from starlette.staticfiles import StaticFiles
from pathlib import Path

from plane_mcp.db import init_db
from plane_mcp.oauth import router
from plane_mcp.connect import router as connect_router, active as connect_active, error as connect_error
from plane_mcp.agent_connections import router as connections_router
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp import revocations, branding, project_status, delegated_plane, agent_principal
from plane_mcp.nexo import router as nexo_router
from plane_mcp.issues import router as issues_router
from plane_mcp.config import get_settings
from plane_mcp.events import router as event_router

mcp = PlaneMCP()


@asynccontextmanager
async def lifespan(app):
    init_db()
    stop = asyncio.Event()
    tasks = [asyncio.create_task(revocations.run(stop))]
    if get_settings().connect_outbox_enabled:
        from plane_mcp.consent_worker import run as consent_worker
        tasks.append(asyncio.create_task(consent_worker(stop)))
    try:
        async with mcp.run():
            yield
    finally:
        stop.set()
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


app = FastAPI(title='Plane MCP', lifespan=lifespan, docs_url=None, redoc_url=None)


def audit_delegation_rejection(reason):
    # No request headers, body or exception text enter the audit.
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import DelegatedReadAudit
    try:
        with Session(_engine) as session:
            session.add(DelegatedReadAudit(result='denied', reason=reason))
            session.commit()
    except Exception:
        pass  # The request is denied even if audit storage is unavailable.


def audit_agent_rejection(reason):
    # Same rule as delegation: no headers, body or exception text enter the audit.
    from sqlmodel import Session
    from plane_mcp.db import _engine
    from plane_mcp.models import AgentCallAudit
    try:
        with Session(_engine) as session:
            session.add(AgentCallAudit(result='denied', reason=reason))
            session.commit()
    except Exception:
        pass  # The request is denied even if audit storage is unavailable.


@app.middleware('http')
async def restrict_service_principal(request, call_next):
    # OAuth metadata, health and other public routes must not accept this credential.
    parts = request.headers.get('authorization', '').split(None, 1)
    if (request.url.path != '/mcp' and len(parts) == 2 and parts[0].lower() == 'bearer'
            and (await run_in_threadpool(project_status.valid_token, parts[1])
                 or await run_in_threadpool(delegated_plane.service_token_valid, parts[1])
                 or await run_in_threadpool(agent_principal.token_matches, parts[1]))):
        return JSONResponse({'detail': 'Permission denied'}, status_code=403)
    headers = [value for key, value in request.scope['headers'] if key.lower() == b'oiksys-delegation']
    agent_headers = [value for key, value in request.scope['headers'] if key.lower() == agent_principal.HEADER]
    authorizations = [value for key, value in request.scope['headers'] if key.lower() == b'authorization']
    bearer = len(parts) == 2 and parts[0].lower() == 'bearer'
    is_agent = bearer and await run_in_threadpool(agent_principal.token_matches, parts[1])
    is_delegated = (not is_agent and bearer
                    and await run_in_threadpool(delegated_plane.service_token_valid, parts[1]))
    if is_agent or is_delegated:
        audit_rejection = audit_agent_rejection if is_agent else audit_delegation_rejection
        if request.url.scheme != 'https':
            await run_in_threadpool(audit_rejection, 'transport')
            return JSONResponse({'detail': 'Permission denied'}, status_code=403)
        if is_agent and not agent_principal.trusted_ingress(request.scope):
            await run_in_threadpool(audit_rejection, 'ingress')  # Only through the mTLS front (§5.1).
            return JSONResponse({'detail': 'Permission denied'}, status_code=403)
        if is_agent and await run_in_threadpool(agent_principal.collides, parts[1]):
            await run_in_threadpool(audit_rejection, 'credential')
            return JSONResponse({'detail': 'Permission denied'}, status_code=403)
        own, other = (agent_headers, headers) if is_agent else (headers, agent_headers)
        if len(authorizations) != 1 or len(own) > 1 or other:
            await run_in_threadpool(audit_rejection, 'headers')
            return JSONResponse({'detail': 'Permission denied'}, status_code=403)
        if request.method == 'POST':
            chunks = bytearray()
            async for chunk in request.stream():
                if len(chunks) + len(chunk) > 65536:
                    await run_in_threadpool(audit_rejection, 'size')
                    return JSONResponse({'detail': 'Request unavailable'}, status_code=413)
                chunks.extend(chunk)
            raw = bytes(chunks)
            # BaseHTTPMiddleware replays the cached body to the MCP application.
            request._body = raw
            try:
                body = json.loads(raw, object_pairs_hook=delegated_plane._unique_keys,
                                  parse_constant=lambda value: (_ for _ in ()).throw(ValueError()))
                if not isinstance(body, dict):
                    raise ValueError()
                if body.get('method') == 'tools/call':
                    params = body.get('params')
                    if not isinstance(params, dict) or not isinstance(params.get('arguments'), dict):
                        raise ValueError()
            except (ValueError, UnicodeError, RecursionError):
                await run_in_threadpool(audit_rejection, 'malformed')
                return JSONResponse({'detail': 'Request unavailable'}, status_code=400)
    assertion = headers[0].decode('latin-1') if len(headers) == 1 and not is_agent else None
    agent_assertion = agent_headers[0].decode('latin-1') if len(agent_headers) == 1 and is_agent else None
    token = delegated_plane.request_assertion.set(assertion)
    agent_token = agent_principal.request_assertion.set(agent_assertion)
    try:
        return await call_next(request)
    finally:
        agent_principal.request_assertion.reset(agent_token)
        delegated_plane.request_assertion.reset(token)

app.include_router(router)
app.include_router(connect_router)
app.include_router(connections_router)
class ConnectAssets(StaticFiles):
    async def __call__(self, scope, receive, send):
        # The styles also dress the error page of /oauth/authorize (pages.py), which is there without this connection.
        if not connect_active() and not scope['path'].endswith(('.css', '.woff2')):
            await connect_error(404)(scope, receive, send)
            return
        await super().__call__(scope, receive, send)

app.mount("/oauth/connect/assets", ConnectAssets(directory=Path(__file__).parent / "connect_web" / "assets", check_dir=False), name="connect-assets")
app.include_router(issues_router)
app.include_router(nexo_router)
if get_settings().events_enabled:  # when off, the route does not exist
    app.include_router(event_router)
app.router.routes.append(Route('/mcp', endpoint=mcp, methods=['GET', 'POST', 'DELETE']))


@app.get('/healthz')
def health():
    return {'status': 'ok'}


@app.get('/marca')
async def visible_brand():
    # A portal of the version before asks for the name here; this one no longer does.
    return JSONResponse({'nombre': branding.NAME}, headers={'Cache-Control': 'public, max-age=30'})
