"""What a person reads of the ClickUp archive, through the real guard of the tools.

The portal is simulated with its two contracts, permissions and registry of clients. The person may read the client
Norte and sees one Plane project, P. Only invented data.
"""
import asyncio
import json

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import plane
from plane_mcp.config import get_settings
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.oiksys_identity import Person
from plane_mcp.oiksys_listings import CLICKUP_HINT
from plane_mcp.oiksys_permissions import PermissionClient
from plane_mcp.clickup_core.source import ClickUp
from plane_mcp.tools import clickup
from test_access_clickup_import import NORTE, SUR, SUR_PROJECT, Portal
from test_clickup_read import ArchiveHTTP
from test_m2_tools import P, fake  # noqa: F401

pytestmark = pytest.mark.oiksys_guard
PERSON = '11111111-1111-4111-8111-111111111111'
MINE, ALL = {'public', 'video'}, {'public', 'video', 'private', 'videoPrivate'}


class World:
    """ClickUp has a space and an audiovisual folder for each of «Grupo Norte» and «Privado», the other client, and a
    space of no client, «Sin correspondencia»."""

    def __init__(self, bridge, monkeypatch):
        self.portal = Portal()
        self.portal.clients = {NORTE: ('Norte', P), SUR: ('Privado', SUR_PROJECT)}
        self.projects = [{'id': P, 'name': 'Norte', 'identifier': 'NORTE'}]
        self.source = ArchiveHTTP()
        monkeypatch.setattr(clickup, 'source', lambda **_: ClickUp(self.source))
        monkeypatch.setattr(plane, 'transport', httpx.MockTransport(self.plane))
        self.bridge = bridge
        monkeypatch.setattr(self.bridge, 'current_call', lambda: AgentCall('person-a', 0, 'connection', 'client'))

        class Identity:
            async def resolve(self, _):
                return Person(PERSON, '22222222-2222-4222-8222-222222222222')
        monkeypatch.setattr(self.bridge, '_identity', Identity())
        monkeypatch.setattr(self.bridge, '_permissions', PermissionClient(
            httpx.AsyncClient(base_url='http://portal.invalid', transport=httpx.MockTransport(self.portal))))

    def plane(self, request):
        path = request.url.path.removeprefix('/api/v1/workspaces/demo/')
        if path == 'members/resolve/':
            return httpx.Response(200, json=[{'id': 'person-a', 'role': 20}])
        if path == 'projects/':
            return httpx.Response(200, json=self.projects)
        if path in [f'projects/{project["id"]}/' for project in self.projects]:
            return httpx.Response(200, json={'id': path.split('/')[1]})
        return httpx.Response(404, json={})

    def call(self, name, **arguments):
        result = asyncio.run(self.bridge.server.call_tool(name, {'workspace_slug': 'demo', **arguments}))
        return result.structured_content

    def reads(self):
        """The tasks each of the four tools gives, which have to agree."""
        listed = {row['id'] for row in self.call('list_clickup_tasks', team_id='1')['results']}
        lists = {row['id'] for row in self.call('list_clickup_hierarchy', team_id='1')['results'] if row['kind'] == 'list'}
        assert lists == {self.source.tasks[task]['list']['id'] for task in listed}
        for task in self.source.tasks:
            for tool in ('get_clickup_task', 'list_clickup_task_comments'):
                if task in listed:
                    assert self.call(tool, task=task)
                else:
                    self.refuses(tool, task=task)
        return listed

    def refuses(self, name, **arguments):
        before = len(self.source.requests)
        with pytest.raises(ToolError, match='^Unable to read listing. ' + CLICKUP_HINT + '$'):
            self.call(name, **arguments)
        assert not any(path.endswith('/comment') for path, _ in self.source.requests[before:])


@pytest.fixture(scope='module')
def bridge():
    """Registering every tool takes a couple of seconds, so there is one for all these tests."""
    return PlaneMCP()


@pytest.fixture
def world(fake, bridge, monkeypatch):  # noqa: F811
    return World(bridge, monkeypatch)


@pytest.fixture
def linked(tmp_path, monkeypatch):
    """The file where whoever administers the installation says which client a ClickUp place belongs to."""
    def write(clients):
        path = tmp_path / 'clickup.json'
        path.write_text(json.dumps({'clients': clients}))
        path.chmod(0o600)
        monkeypatch.setattr(get_settings(), 'clickup_audiovisual_mapping_file', str(path))
    return write


@pytest.mark.parametrize('project', ['Norte', 'Otro nombre', 'Privado', 'Grupo Privado', 'Sin correspondencia'])
@pytest.mark.parametrize('other', ['Privado', 'Automóviles Costa'])
def test_i_read_my_client_whatever_my_project_is_called(world, project, other):
    world.projects[0].update(name=project, identifier=project.upper())
    world.portal.clients[SUR] = (other, SUR_PROJECT)
    assert world.reads() == MINE


def test_with_the_other_client_i_read_both(world):
    world.portal.grants['leer'] = {NORTE, SUR}
    assert world.reads() == MINE  # its project is not one I see in Plane
    world.projects.append({'id': SUR_PROJECT, 'name': 'Otro', 'identifier': 'OTRO'})
    assert world.reads() == ALL


def test_a_project_i_see_in_plane_is_not_enough(world):
    world.projects.append({'id': SUR_PROJECT, 'name': 'Privado', 'identifier': 'PRIVADO'})
    assert world.reads() == MINE


@pytest.mark.parametrize('name', ['NORTE', 'Grupo Norte', 'Nórte', '  norte. ', 'Grup NORTE'])
def test_the_same_name_written_in_another_way_is_the_same_client(world, name):
    world.portal.clients[NORTE] = (name, P)
    assert world.reads() == MINE


def test_two_clients_called_the_same_need_both(world):
    world.portal.clients[SUR] = ('Grupo Norte', SUR_PROJECT)
    assert world.reads() == set()
    world.portal.grants['leer'] = {NORTE, SUR}
    assert world.reads() == MINE


def test_a_place_with_another_name_is_linked_by_its_id(world, linked):
    world.portal.clients[NORTE] = ('Automóviles Costa', P)
    assert world.reads() == set()
    linked({'11': NORTE, '31': NORTE})
    assert world.reads() == MINE


def test_a_link_counts_more_than_the_name(world, linked):
    linked({'11': SUR})
    assert world.reads() == {'video'}


@pytest.mark.parametrize('clients', [['11'], {'11': 'Norte'}, {'11': P}, {'../x': NORTE}])
def test_a_wrong_file_of_links_reads_nothing(world, linked, clients):
    linked(clients)
    for name, arguments in (('list_clickup_tasks', {'team_id': '1'}), ('get_clickup_task', {'task': 'public'})):
        world.refuses(name, **arguments)


def test_a_link_to_a_client_that_does_not_exist_reads_nothing_of_it(world, linked):
    world.portal.grants['leer'] = '*'
    linked({'11': 'cl_00000000000000000000000009'})
    assert world.reads() == {'video'}


def test_without_the_registry_nothing_is_read(world):
    world.portal.registry_status = 503
    for name, arguments in (('list_clickup_tasks', {'team_id': '1'}), ('get_clickup_task', {'task': 'public'})):
        with pytest.raises(ToolError, match='^Permission denied. ' + CLICKUP_HINT + '$'):
            world.call(name, **arguments)
    assert not world.source.requests


def test_a_refused_import_says_the_same_and_who_to_ask(world, monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), 'clickup_state_dir', str(tmp_path))
    with pytest.raises(ToolError, match='Permission denied. ' + CLICKUP_HINT + '$'):
        world.call('preview_clickup_import', task='private', project_id=P)
    # Refused for whose it is, once its place is known and before its comments are read.
    assert [path for path, _ in world.source.requests] == ['/task/private', '/list/22', '/space/12']
