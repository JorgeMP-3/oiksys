import os
from tempfile import gettempdir
os.environ['PLANE_MCP_DATABASE_URL'] = 'sqlite:///' + os.path.join(gettempdir(), 'mcp-tests.sqlite3')
os.environ['PLANE_MCP_ENCRYPTION_KEY']='c3ludGhldGljLW9ubHkta2V5MDAwMDAwMDAwMDAwMDA='
os.environ['PLANE_MCP_SERVICE_SECRET']='synthetic-mcp-service-secret-32-characters'

import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel
from plane_mcp.db import _engine


@pytest.fixture(autouse=True)
def database():
    SQLModel.metadata.drop_all(_engine)
    SQLModel.metadata.create_all(_engine)


@pytest.fixture
def client():
    from plane_mcp.main import app
    with TestClient(app,base_url='http://localhost:8000') as value:
        yield value

import httpx
import secrets
from plane_mcp import plane


@pytest.fixture(autouse=True)
def simulated_plane(monkeypatch, request):
    # The earlier tests isolate the native contract and the consent; the real guard is tested apart.
    if request.node.get_closest_marker('oiksys_guard') is None:
        from plane_mcp.mcp_server import PlaneMCP, PlaneToolServer
        from mcp.server.mcpserver import MCPServer
        from plane_mcp.oiksys_tool_policies import POLICIES, DISABLED_TOOLS
        # These tests isolate the catalogue and the native consent from the portal's guard.
        monkeypatch.setattr(PlaneToolServer, 'list_tools', MCPServer.list_tools)
        for probe in ('contract_probe', 'delete_probe', 'reset_probe', 'compact_json_probe', 'compact_content_probe'):
            monkeypatch.setitem(POLICIES, probe, ('plane', 'editar'))
        # The older Grapheus tests check its native contract with the guard simulated.
        for name in DISABLED_TOOLS:
            monkeypatch.setitem(POLICIES, name, ('plane', 'leer'))
        from plane_mcp.oiksys_identity import Person
        async def allowed(self, call, name, arguments):
            return (Person('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'), True) if call else (None, False)
        monkeypatch.setattr(PlaneMCP, 'authorize', allowed)
        from plane_mcp.oiksys_permissions import PermissionSnapshot, RegistrySnapshot
        async def listing(self, call, name):
            return (Person('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'),
                    PermissionSnapshot('"synthetic"', {}), '*') if call else (None, None, None)
        monkeypatch.setattr(PlaneMCP, 'authorize_listing', listing)
        async def registry(self):
            pairs = {
                '11111111-1111-4111-8111-111111111111': 'cl_00000000000000000000000001',
                '12121212-1212-4121-8121-121212121212': 'cl_00000000000000000000000002',
                '88888888-8888-4888-8888-888888888888': 'cl_00000000000000000000000003',
            }
            return RegistrySnapshot(1, frozenset(pairs.values()), pairs, frozenset(),
                                    {client: project for project, client in pairs.items()})
        monkeypatch.setattr(PlaneMCP, 'registry_for_listing', registry)
        async def relations(self, person, name, arguments):
            return [arguments['project_id']]
        monkeypatch.setattr(PlaneMCP, 'resolve_relation_projects', relations)
        async def resolved(self, project, action):
            return project
        monkeypatch.setattr(PlaneMCP, 'authorize_resolved_project', resolved)
        from plane_mcp import oiksys_listings
        monkeypatch.setattr(oiksys_listings, 'allowed_project', lambda *args: True)
        original_catalog = oiksys_listings.catalog
        async def catalog(server, name, arguments, call, photo, scope, registry, denied):
            if name == 'list_project_favorites':
                return await server._call_authorized(name, arguments)
            return await original_catalog(server, name, arguments, call, photo, scope, registry, denied)
        monkeypatch.setattr(oiksys_listings, 'catalog', catalog)
        async def multi(server, name, arguments, call, photo, registry, denied):
            return await server._call_authorized(name, arguments)
        monkeypatch.setattr(oiksys_listings, 'multi', multi)
        async def clickup(server, name, arguments, call, photo, registry):
            return await server._call_authorized(name, arguments)
        monkeypatch.setattr(oiksys_listings, 'clickup', clickup)
    pending={}
    exchanged=set()
    revoked=[]
    requests=[]
    entities={}
    marca={'nombre': 'OikSys', 'status': 200}
    def respond(request):
        import json
        requests.append(request)
        if request.url.path=='/api/oiksys/marca/':
            return httpx.Response(marca['status'],json={'nombre':marca['nombre']})
        if request.url.path.startswith('/auth/mcp/'):
            assert request.headers['authorization']=='Bearer '+os.environ['PLANE_MCP_SERVICE_SECRET']
            data=json.loads(request.content)
            if request.url.path.endswith('/requests/'):
                reference=secrets.token_urlsafe(32)
                pending[reference]=data
                return httpx.Response(201,json={'request':reference})
            if request.url.path.endswith('/exchange/'):
                reference=data['code']
                if reference not in pending or reference in exchanged or data['state']!=pending[reference]['state']:
                    return httpx.Response(400,json={'error':'invalid code'})
                exchanged.add(reference)
                return httpx.Response(200,json={'token':'plane_api_'+reference,'token_id':reference,
                         'user_id':pending[reference].get('user_id','person-a'),
                         'levels':{a:'write' for a in ('work','structure','analysis','grapheus')},'allow_delete':False})
            if request.url.path.endswith('/revoke/'):
                revoked.append(data['token_id'])
                return httpx.Response(200,json={'status':'revoked'})
        if '/22222222-2222-4222-8222-222222222222/' in request.url.path:
            return httpx.Response(403,json={'secret':'must never be disclosed'})
        if request.url.path=='/api/v1/users/me/':
            return httpx.Response(200,json={'id':'person-a','display_name':'Test Person'})
        if request.url.path=='/api/v1/users/me/context/':
            return httpx.Response(200,json={'id':'person-a','display_name':'Test Person',
                'workspaces':[{'id':'synthetic-workspace','name':'Demo','slug':'demo'}]})
        path=request.url.path
        if '/issue-attachments/' in path:
            return httpx.Response(404)  # the old issues alias is not a work-items route
        if request.method=='POST':
            import uuid
            data=json.loads(request.content)
            entity={'id':str(uuid.uuid4()),'name':data.get('name',''),'assignees':[],
                    'labels':[],'state':None,**data}
            entities[path+entity['id']+'/']=entity
            return httpx.Response(201,json=entity)
        if request.method=='PATCH':
            entities[path].update(json.loads(request.content))
            return httpx.Response(200,json=entities[path])
        if request.method=='DELETE':
            entities.pop(path,None)
            return httpx.Response(204)
        if path in entities:
            return httpx.Response(200,json=entities[path])
        return httpx.Response(200,json={'results':[v for k,v in entities.items() if k.startswith(path) and k.count('/')==path.count('/')+1], 'next_page_results':False})
    monkeypatch.setattr(plane,'transport',httpx.MockTransport(respond))
    # A fresh name, so tests with their own Plane transport never ask for it.
    import time
    from plane_mcp import marca as cached_name
    cached_name._cached = (cached_name.DEFAULT, time.monotonic())
    return {'pending':pending,'revoked':revoked,'requests':requests,'entities':entities,'marca':marca}
