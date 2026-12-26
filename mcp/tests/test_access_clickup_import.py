"""Whose campaigns a person can take out of the ClickUp archive, which is read with one credential of the company.

The portal is simulated with its two contracts, permissions and registry of clients. The person sees one Plane
project, P, of the client Norte. Only invented data.
"""
import json

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_permissions import PermissionClient
from test_clickup_import import apply, archive, preview  # noqa: F401 (archive is a fixture)
from test_m2_tools import P, action_rows, fake  # noqa: F401

# Before conftest puts its own in their place.
REAL = {name: getattr(PlaneMCP, name) for name in ('authorize_clickup_source', 'authorize_resolved_project', 'registry_for_listing')}
NORTE, SUR = 'cl_00000000000000000000000001', 'cl_00000000000000000000000002'
SUR_PROJECT = '12121212-1212-4121-8121-121212121212'


class Portal:
    def __init__(self):
        self.clients = {NORTE: ('Norte', P), SUR: ('Sur', SUR_PROJECT)}
        self.grants = {'leer': {NORTE}, 'editar': {NORTE}}
        self.registry_status = 200

    def __call__(self, request):
        if request.url.path == '/internal/client-registry/v1/clients':
            return httpx.Response(self.registry_status, json={
                'schema_version': 'oiksys.client-registry.v1', 'revision': 1,
                'clients': [{'id': cid, **({'name': name} if name else {}), 'state': 'active', 'plane_history': [project],
                             'plane': {'project_id': project}} for cid, (name, project) in self.clients.items()]})
        if request.url.path.startswith('/internal/permisos/v1/personas/'):
            scope = {action: granted if granted == '*' else sorted(granted) for action, granted in self.grants.items()}
            return httpx.Response(200, headers={'etag': '"synthetic"'}, json={
                'schema_version': 'oiksys.permisos.v1', 'user_id': request.url.path.rsplit('/', 1)[1],
                'member_type': 'team', 'role': None, 'permisos': {'mcp': {'leer': '*', 'editar': '*'}, 'plane': scope}})
        assert request.url.path == '/internal/permisos/v1/comprobar'
        app, action, client = (request.url.params.get(key) for key in ('app', 'accion', 'cliente'))
        granted = '*' if app == 'mcp' else self.grants[action]
        owner = next((cid for cid, (_, project) in self.clients.items() if client in (cid, project)), None)
        allowed = granted == '*' or owner in granted
        return httpx.Response(200, json={'schema_version': 'oiksys.permisos.v1', 'permitido': allowed,
                                         'fuente': 'persona' if allowed else 'ninguna'})


class World:
    """The archive of ``test_clickup_import`` with the campaign, the portal and the visible projects as each test says."""

    def __init__(self, fake, archive, monkeypatch):  # noqa: F811
        self.fake, self.portal = fake, Portal()
        self.source, self.data, _, self.control = archive
        self.campaign = self.subtask = 'Grupo Norte'
        self.project = {'id': P, 'name': 'Norte', 'identifier': 'NORTE'}
        self.source.child.update(list={'id': 'list-child'}, space={'id': 'space-child'})
        self.source.root['description'] = 'Private plan'
        read, comments, answer = self.source.get, self.source.comments, plane.transport.handler
        self.comments_read = []

        def get(path, **query):
            kind, _, identity = path[1:].partition('/')
            if kind == 'list':
                return {'id': identity, 'name': 'Campaigns', 'folder': None}
            if kind == 'space':
                return {'id': identity, 'name': self.subtask if identity == 'space-child' else self.campaign}
            return read(path, **query)

        def read_comments(identity):
            self.comments_read.append(identity)
            return comments(identity)

        def respond(request):
            if request.url.path == '/api/v1/workspaces/demo/projects/':
                return httpx.Response(200, json=[self.project])
            return answer(request)
        self.source.get, self.source.comments = get, read_comments
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(respond))
        for name, function in REAL.items():
            monkeypatch.setattr(PlaneMCP, name, function)

        class Identity:
            async def resolve(self, _):
                return Person('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')
        fake.bridge._identity = Identity()
        self.forget_answers()

    def forget_answers(self):
        """Permissions are remembered for 15 s."""
        self.fake.bridge._permissions = PermissionClient(
            httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(self.portal)))

    def of(self, name):
        self.campaign = self.subtask = name

    def imports(self, **kwargs):
        apply(self.fake, preview(self.fake, **kwargs), **kwargs)
        assert len(self.data['work-items']) == 1 and 'Private plan' in self.data['work-items'][0]['description_html']

    def refuses(self, why='Permission denied', **kwargs):
        with pytest.raises(ToolError) as refusal:
            preview(self.fake, **kwargs)
        assert str(refusal.value) == why
        assert not self.comments_read and not self.control['write_calls'] and not action_rows()


@pytest.fixture
def world(fake, archive, monkeypatch):  # noqa: F811
    return World(fake, archive, monkeypatch)


@pytest.mark.parametrize('named', [{}, {'project_id': P}])
def test_the_campaign_of_my_client_is_imported(world, named):
    world.imports(**named)


def test_without_a_project_the_campaign_of_another_client_is_refused(world):
    world.of('Grupo Sur')
    world.refuses('ClickUp import: project_mapping_required')


def test_naming_my_own_project_does_not_open_the_campaign_of_another_client(world):
    world.of('Grupo Sur')
    world.refuses(project_id=P)


def test_a_client_i_can_read_is_imported_into_another_of_mine(world):
    world.of('Grupo Sur')
    world.portal.grants['leer'] = {NORTE, SUR}
    world.imports(project_id=P)


def test_my_client_is_recognised_by_its_name_in_the_registry(world):
    """The project in Plane, the space in ClickUp and the client in OikSys are not always called the same."""
    world.of('Grupo Motor Norte')
    world.portal.clients[NORTE] = ('Motor Norte', P)
    world.imports(project_id=P)


@pytest.mark.parametrize('named', [{}, {'project_id': P}])
@pytest.mark.parametrize('registered', ['Sur', 'Automóviles Costa', None])
def test_calling_my_project_like_a_space_does_not_open_its_campaigns(world, named, registered):
    """The space is of another client, with the same name or another in the registry, or of no client."""
    world.of('Grupo Sur')
    world.project['name'] = 'Sur'
    if registered:
        world.portal.clients[SUR] = (registered, SUR_PROJECT)
    else:
        del world.portal.clients[SUR]
    world.refuses(**named)


def test_a_space_with_another_name_is_linked_to_my_client(world, monkeypatch, tmp_path):
    world.portal.clients[NORTE] = ('Automóviles Costa', P)
    world.refuses()
    links = tmp_path / 'clickup.json'
    links.write_text(json.dumps({'clients': {'space809': NORTE, 'space-child': NORTE}}))
    links.chmod(0o600)
    monkeypatch.setattr(get_settings(), 'clickup_audiovisual_mapping_file', str(links))
    world.imports()


def test_two_clients_called_the_same_need_both(world):
    world.portal.clients[SUR] = ('Grupo Norte', SUR_PROJECT)
    world.refuses(project_id=P)
    world.portal.grants['leer'] = {NORTE, SUR}
    world.forget_answers()
    world.imports(project_id=P)


@pytest.mark.parametrize('grants,allowed', [
    ({'leer': {NORTE, SUR}, 'editar': {NORTE, SUR}}, False),
    ({'leer': '*', 'editar': {NORTE}}, False),
    ({'leer': {NORTE, SUR}, 'editar': '*'}, False),
    ({'leer': '*', 'editar': '*'}, True),
])
def test_a_campaign_of_no_known_client_needs_to_read_and_edit_every_client(world, grants, allowed):
    world.of('Grupo Desconocido')
    world.portal.grants = grants
    if allowed:
        world.imports(project_id=P)
    else:
        world.refuses(project_id=P)


@pytest.mark.parametrize('named', [{}, {'project_id': P}])
def test_a_subtask_of_another_client_is_refused(world, named):
    world.subtask = 'Grupo Sur'
    world.refuses(**named)


def test_without_the_registry_nothing_is_imported(world):
    world.portal.registry_status = 503
    world.refuses(project_id=P)


def test_a_client_without_a_readable_name_could_be_any(world):
    world.portal.clients[SUR] = (None, SUR_PROJECT)
    world.refuses(project_id=P)


def test_the_access_is_asked_again_when_importing(world):
    world.of('Grupo Sur')
    world.portal.grants['leer'] = {NORTE, SUR}
    shown = preview(world.fake, project_id=P)
    world.portal.grants['leer'] = {NORTE}
    world.forget_answers()
    with pytest.raises(ToolError, match='^Permission denied$'):
        apply(world.fake, shown, project_id=P)
    assert not world.control['write_calls'] and not action_rows()
