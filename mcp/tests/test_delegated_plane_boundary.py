"""Synthetic tests for the closed delegated Plane data boundary."""
import unittest

from plane_mcp import delegated_plane as boundary

P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
P2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
ITEM = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'


class Registry:
    revision = 1

    def allows(self, scope, project):
        return scope == '*' or project in scope


class Snapshot:
    etag = '"synthetic"'

    def __init__(self, projects):
        self.scopes = {'mcp': {'leer': '*'}, 'plane': {'leer': projects}}


class Permissions:
    def __init__(self):
        self.grants = {P1: Snapshot({P1}), P2: Snapshot({P2})}
        self.available = True

    async def snapshot(self, person):
        return self.grants.get(person) if self.available else None

    async def registry(self):
        return Registry() if self.available else None


class BoundaryTest(unittest.IsolatedAsyncioTestCase):
    async def test_fresh_grants_revoke_on_next_call_and_outage_denies(self):
        permissions = Permissions()
        one = await boundary.panel_scope(permissions, P1)
        two = await boundary.panel_scope(permissions, P2)
        self.assertTrue(boundary.allows_project(one, P1))
        self.assertFalse(boundary.allows_project(one, P2))
        self.assertTrue(boundary.allows_project(two, P2))
        permissions.grants[P1] = Snapshot(set())
        self.assertIsNone(await boundary.panel_scope(permissions, P1))
        permissions.available = False
        self.assertIsNone(await boundary.panel_scope(permissions, P2))

    def test_exact_tool_set_and_field_projection(self):
        self.assertEqual(len(boundary.TOOLS), 9)
        row = {'id': ITEM, 'project_id': P1, 'target_date': '2026-11-10',
               'priority': 'high', 'name': 'private title', 'description': 'private',
               'assignees': [{'email': 'private'}], 'attachments': ['private'],
               'state_detail': {'name': 'private'}, 'steps_done': 1}
        value = boundary.project('list_work_items', {'results': [row], 'next_cursor': 'secret cursor'})
        self.assertEqual(value, {'results': [{'id': ITEM, 'project_id': P1,
            'target_date': '2026-11-10', 'name': 'private title'}], 'has_more': True})
        with self.assertRaises(ValueError):
            boundary.project('list_comments', {'results': [row]})

    def test_untrusted_values_and_nested_objects_are_never_echoed(self):
        with self.assertRaises(ValueError):
            boundary.project('list_work_item_steps', {'results': [{
                'id': ITEM, 'state': 'private text', 'title': 'private', 'assignee_id': P2}], 'next_cursor': None})
        with self.assertRaises(ValueError):
            boundary.project('get_project', {'id': 'private'})


if __name__ == '__main__':
    unittest.main()


class GuardTest(unittest.IsolatedAsyncioTestCase):
    async def test_flag_recheck_projection_and_content_free_audit(self):
        permissions = Permissions()
        records = []
        calls = []

        async def consent(person):
            return person == P1

        async def invoke(name, arguments):
            calls.append(name)
            return {'results': [{'id': ITEM, 'project_id': P1, 'name': 'sensitive title'}], 'next_cursor': None}

        async def audit(person, tool, outcome):
            records.append((person, tool, outcome))

        async def run(enabled):
            return await boundary.guarded_read(enabled=enabled, permissions=permissions, person_id=P1,
                name='list_work_items', arguments={'project_id': P1}, consent=consent, invoke=invoke, audit=audit,
                plane_user_id=ITEM)

        with self.assertRaises(PermissionError):
            await run(False)
        self.assertFalse(calls)
        self.assertEqual(await run(True), {'results': [{'id': ITEM, 'project_id': P1, 'name': 'sensitive title'}], 'has_more': False})
        permissions.grants[P1] = Snapshot(set())
        with self.assertRaises(PermissionError):
            await run(True)
        self.assertEqual(calls, ['list_work_items'])
        self.assertEqual(records, [(P1, 'list_work_items', 'denied'), (P1, 'list_work_items', 'ok'),
                                   (P1, 'list_work_items', 'denied')])


class BindingTest(unittest.IsolatedAsyncioTestCase):
    async def test_binding_checked_for_every_call_and_outage_denies(self):
        import httpx
        requests = []
        state = {'status': 200, 'body': {'eligible': True}}
        def reply(request):
            requests.append(request)
            return httpx.Response(state['status'], json=state['body'])
        async with httpx.AsyncClient(base_url='https://synthetic.invalid', transport=httpx.MockTransport(reply)) as http:
            self.assertTrue(await boundary.binding_eligible(http, P1, P2, 1))
            state['body'] = {'eligible': 1}
            self.assertFalse(await boundary.binding_eligible(http, P1, P2, 1))
            state['body'] = {'eligible': False}
            self.assertFalse(await boundary.binding_eligible(http, P1, P2, 1))
            state['status'] = 503
            self.assertFalse(await boundary.binding_eligible(http, P1, P2, 1))
        self.assertEqual(len(requests), 4)
        self.assertTrue(all(request.url.path == '/internal/agent-delegation/v1/check' for request in requests))


class ChannelConnectionTest(unittest.TestCase):
    def test_unique_channel_connection_and_revocation(self):
        from datetime import datetime, timezone
        from types import SimpleNamespace
        from sqlmodel import SQLModel, Session, create_engine
        from plane_mcp.models import AgentConnection, AgentPolicy, WhatsappPlaneConnection
        engine = create_engine('sqlite://')
        SQLModel.metadata.create_all(engine, tables=[AgentConnection.__table__, AgentPolicy.__table__, WhatsappPlaneConnection.__table__])
        profile = SimpleNamespace(user_id=P1, plane_user_id=P2, generation=ITEM, member_type='team', agents_generation=ITEM)
        def connection(id):
            return AgentConnection(id=id, person_id=P1, user_id=P2, plane_generation=ITEM,
                client_id='synthetic', client_name='synthetic', plane_token_encrypted='synthetic', agents_generation=ITEM,
                levels='{"mcp":"read","plane":"read"}')
        with Session(engine) as session:
            normal = connection('normal')
            session.add(normal)
            session.commit()
            self.assertIsNone(boundary.channel_connection(session, profile, P2, 1))
            session.add(connection('channel'))
            session.add(WhatsappPlaneConnection(connection_id='channel', person_id=P1, plane_generation=ITEM, binding_id=P2, binding_version=1))
            session.commit()
            self.assertEqual(boundary.channel_connection(session, profile, P2, 1).id, 'channel')
            from sqlalchemy.exc import IntegrityError
            session.add(connection('duplicate'))
            session.add(WhatsappPlaneConnection(connection_id='duplicate', person_id=P1, plane_generation=ITEM, binding_id=P2, binding_version=1))
            with self.assertRaises(IntegrityError):
                session.commit()
            session.rollback()
            self.assertEqual(boundary.channel_connection(session, profile, P2, 1).id, 'channel')
            self.assertIsNone(boundary.channel_connection(session, profile, P2, 2))
            # The access of the person ended meanwhile: neither this door is left open.
            ended = SimpleNamespace(**{**vars(profile), 'agents_generation': P1})
            self.assertIsNone(boundary.channel_connection(session, ended, P2, 1))
            session.get(AgentConnection, 'channel').levels = '{"mcp":"none","plane":"read"}'
            session.commit()
            self.assertIsNone(boundary.channel_connection(session, profile, P2, 1))
            session.get(AgentConnection, 'channel').revoked_at = datetime.now(timezone.utc)
            session.commit()
            self.assertIsNone(boundary.channel_connection(session, profile, P2, 1))
        engine.dispose()


class BindingTransportTest(unittest.TestCase):
    def test_client_requires_https_pinned_ca_and_client_certificate(self):
        from types import SimpleNamespace
        from unittest.mock import patch, Mock
        settings = SimpleNamespace(delegation_bff_url='http://synthetic.invalid:8081',
            delegation_bff_ca_file='synthetic-ca', delegation_bff_client_cert_file='synthetic-cert',
            delegation_bff_client_key_file='synthetic-key')
        with self.assertRaises(ValueError):
            boundary.binding_client(settings)
        settings.delegation_bff_url = 'https://synthetic.invalid:8444'
        context = Mock()
        with patch('ssl.create_default_context', return_value=context) as create, \
             patch('httpx.AsyncClient') as client:
            self.assertIs(boundary.binding_client(settings), client.return_value)
        create.assert_called_once_with(cafile='synthetic-ca')
        context.load_cert_chain.assert_called_once_with('synthetic-cert', 'synthetic-key')
        self.assertIs(client.call_args.kwargs['verify'], context)
        self.assertFalse(client.call_args.kwargs['trust_env'])
        settings.delegation_bff_client_key_file = ''
        with self.assertRaises(ValueError):
            boundary.binding_client(settings)


class DelegatedArgumentTest(unittest.IsolatedAsyncioTestCase):
    async def test_mine_and_visible_project_code_resolve_without_names(self):
        permissions = Permissions()
        panel = await boundary.panel_scope(permissions, P1)
        pages = []
        async def projects(workspace, cursor):
            pages.append(cursor)
            if cursor is None:
                return {'results': [{'id': P2, 'identifier': 'OTHER', 'name': 'private'}], 'next_cursor': 'next'}
            return {'results': [{'id': P1, 'identifier': 'SAFE', 'name': 'private'}], 'next_cursor': None}
        name, args = await boundary.resolve_arguments('list_work_items',
            {'workspace_slug': 'synthetic', 'project_identifier': 'safe', 'assignee': 'me'},
            plane_user_id=ITEM, panel=panel, list_projects=projects)
        self.assertEqual(name, 'filter_work_items')
        self.assertEqual(args, {'workspace_slug': 'synthetic', 'project_id': P1, 'assignee_ids': [ITEM]})
        self.assertEqual(pages, [None, 'next'])

    async def test_other_people_invisible_and_ambiguous_codes_deny(self):
        permissions = Permissions()
        panel = await boundary.panel_scope(permissions, P1)
        async def hidden(workspace, cursor):
            return {'results': [{'id': P2, 'identifier': 'CODE'}], 'next_cursor': None}
        async def ambiguous(workspace, cursor):
            return {'results': [{'id': P1, 'identifier': 'CODE'}, {'id': P2, 'identifier': 'CODE'}], 'next_cursor': None}
        async def incomplete(workspace, cursor):
            return {'results': [{'id': P1, 'identifier': 'CODE'}], 'next_cursor': None, '_delegated_incomplete': True}
        async def run(arguments, callback=hidden, scope=panel):
            return await boundary.resolve_arguments('filter_work_items', arguments, plane_user_id=ITEM,
                                                     panel=scope, list_projects=callback)
        for args in ({'assignee': None}, {'assignee': P2}, {'assignee_ids': [P2]}, {'assignee': 'me', 'assignees': [P2]},
                     {'project_identifier': 'CODE'}, {'project_identifier': 'CODE', 'project_id': P1}):
            with self.assertRaises(PermissionError):
                await run(args)
        permissions.grants[P1] = Snapshot('*')
        with self.assertRaises(PermissionError):
            await run({'project_identifier': 'CODE'}, ambiguous, await boundary.panel_scope(permissions, P1))
        with self.assertRaises(PermissionError):
            await run({'project_identifier': 'CODE'}, incomplete)


class DelegatedGuardIntegrationTest(unittest.IsolatedAsyncioTestCase):
    async def test_guard_passes_resolved_identity_and_project_only_to_plane(self):
        invoked = []
        audits = []
        async def consent(person):
            return person == P1
        async def projects(workspace, cursor):
            return {'results': [{'id': P1, 'identifier': 'CODE', 'name': 'private'}], 'next_cursor': None}
        async def invoke(name, arguments):
            invoked.append((name, arguments))
            return {'results': [{'id': ITEM, 'project_id': P1, 'name': 'private'}], 'next_cursor': None}
        async def audit(person, name, outcome):
            audits.append((person, name, outcome))
        result = await boundary.guarded_read(enabled=True, permissions=Permissions(), person_id=P1,
            name='list_work_items', arguments={'workspace_slug': 'synthetic', 'project_identifier': 'CODE',
                                               'assignee': 'me'},
            consent=consent, invoke=invoke, audit=audit, plane_user_id=ITEM, list_projects=projects)
        self.assertEqual(invoked, [('filter_work_items', {'workspace_slug': 'synthetic', 'project_id': P1,
                                                         'assignee_ids': [ITEM]})])
        self.assertEqual(result, {'results': [{'id': ITEM, 'project_id': P1, 'name': 'private'}], 'has_more': False})
        self.assertEqual(audits, [(P1, 'list_work_items', 'ok')])


class ExpandedFieldsTest(unittest.IsolatedAsyncioTestCase):
    async def test_allowed_fields_keep_content_and_unknown_assignee_is_omitted(self):
        original = {'results': [{'id': ITEM, 'project_id': P1, 'name': 'Title: contact@example.test',
            'start_date': '2026-11-10', 'target_date': '2026-11-11', 'assignees': [P1, P2],
            'description': 'SECRET DESCRIPTION', 'comments': ['SECRET COMMENT'],
            'attachments': [{'name': 'SECRET ATTACHMENT'}], 'unexpected': 'SECRET'}], 'next_cursor': None}
        safe = boundary.project('list_work_items', original)
        async def team(plane_id):
            return 'Name: unrestricted content' if plane_id == P1 else None
        await boundary.add_team_assignees('list_work_items', original, safe, team)
        self.assertEqual(safe['results'], [{'id': ITEM, 'project_id': P1, 'name': 'Title: contact@example.test',
            'start_date': '2026-11-10', 'target_date': '2026-11-11', 'assignees': ['Name: unrestricted content']}])
        self.assertNotIn('SECRET', repr(safe))
        safe = boundary.project('list_work_items', original)
        async def unknown(plane_id):
            return None
        await boundary.add_team_assignees('list_work_items', original, safe, unknown)
        self.assertNotIn('assignees', safe['results'][0])
        self.assertEqual(len(safe['results']), 1)

    async def test_project_and_state_names_and_only_explicit_fields(self):
        project = boundary.project('get_project', {'id': P1, 'name': 'Project A', 'client_name': 'Client A',
                                                    'description': 'excluded', 'email': 'excluded'})
        self.assertEqual(project, {'id': P1, 'name': 'Project A'})
        state = boundary.project('list_states', {'results': [{'id': P2, 'name': 'In progress', 'group': 'started',
                                                               'description': 'excluded'}], 'next_cursor': None})
        self.assertEqual(state['results'], [{'id': P2, 'name': 'In progress', 'group': 'started'}])

    async def test_only_current_linked_team_member_is_resolved(self):
        from types import SimpleNamespace
        class Identity:
            async def resolve(self, plane_id, *, fresh):
                return SimpleNamespace(user_id=P1, generation=ITEM)
            async def person(self, person_id, *, fresh):
                return SimpleNamespace(member_type='team', plane_user_id=P2, generation=ITEM,
                                       display_name='Team member')
        identity = Identity()
        self.assertEqual(await boundary.active_team_name(identity, P2), 'Team member')
        self.assertIsNone(await boundary.active_team_name(identity, P1))
        identity.person = lambda *args, **kwargs: self._client()
        self.assertIsNone(await boundary.active_team_name(identity, P2))

    async def _client(self):
        from types import SimpleNamespace
        return SimpleNamespace(member_type='client', plane_user_id=P2, generation=ITEM, display_name='Client')


class SlowAssigneeTest(unittest.IsolatedAsyncioTestCase):
    async def test_unavailable_assignee_keeps_the_work_item(self):
        import asyncio
        async def consent(person):
            return True
        async def invoke(name, arguments):
            return {'results': [{'id': ITEM, 'project_id': P1, 'name': 'Work', 'assignees': [P2]}], 'next_cursor': None}
        async def audit(person, name, outcome):
            pass
        async def slow(plane_id):
            await asyncio.sleep(10)
            return 'Too late'
        result = await boundary.guarded_read(enabled=True, permissions=Permissions(), person_id=P1,
            name='list_work_items', arguments={'project_id': P1}, consent=consent, invoke=invoke,
            audit=audit, plane_user_id=ITEM, resolve_team=slow)
        self.assertEqual(result, {'results': [{'id': ITEM, 'project_id': P1, 'name': 'Work'}], 'has_more': False})


class StructuredIdentifierTest(unittest.TestCase):
    def test_work_item_identifier_is_returned_only_when_supplied_and_structured(self):
        result = boundary.project('get_work_item', {'id': ITEM, 'identifier': 'TEST-123', 'name': 'Work'})
        self.assertEqual(result['identifier'], 'TEST-123')
        for invalid in (P1, 'unstructured title', 'https://synthetic.invalid/', None):
            result = boundary.project('get_work_item', {'id': ITEM, 'identifier': invalid})
            self.assertNotIn('identifier', result)


class AdministrativeConsentTest(unittest.IsolatedAsyncioTestCase):
    async def test_explicit_legacy_connection_grant_is_person_bound_and_revocable(self):
        import httpx
        from types import SimpleNamespace
        from sqlmodel import SQLModel, Session, create_engine, select
        from plane_mcp.models import AgentConnection, AgentPolicy, DelegatedReadAudit, WhatsappPlaneConnection
        engine = create_engine('sqlite://')
        SQLModel.metadata.create_all(engine, tables=[AgentConnection.__table__, AgentPolicy.__table__,
            WhatsappPlaneConnection.__table__, DelegatedReadAudit.__table__])
        profiles = {P1: SimpleNamespace(user_id=P1, member_type='team', plane_user_id=P2, generation=ITEM),
                    P2: SimpleNamespace(user_id=P2, member_type='team', plane_user_id=ITEM, generation=P1)}
        class Identity:
            async def person(self, person_id, *, fresh=False):
                assert fresh
                return profiles.get(person_id)
        eligible = {'value': True}
        async with httpx.AsyncClient(base_url='https://synthetic.invalid', transport=httpx.MockTransport(
                lambda request: httpx.Response(200, json={'eligible': eligible['value']}))) as http:
            with Session(engine) as session:
                session.add(AgentConnection(id='legacy', person_id=None, user_id=P2, client_id='client',
                    client_name='synthetic', plane_token_encrypted='synthetic', levels='{"work":"read","structure":"read"}'))
                session.commit()
                async def grant(person=P1, binding=P2, version=1):
                    return await boundary.grant_existing_connection(session=session, identity=Identity(), binding_http=http,
                        person_id=person, binding_id=binding, binding_version=version, connection_id='legacy', pilot_person_id=P1)
                self.assertFalse(await grant(P2))
                eligible['value'] = False
                self.assertFalse(await grant())
                eligible['value'] = True
                self.assertTrue(await grant())
                self.assertFalse(await grant())
                self.assertIsNone(boundary.channel_connection(session, profiles[P2], P2, 1))
                self.assertIsNone(boundary.channel_connection(session, profiles[P1], P2, 2))
                self.assertEqual(boundary.channel_connection(session, profiles[P1], P2, 1).id, 'legacy')
                self.assertTrue(boundary.revoke_existing_connection(session=session, person_id=P1, connection_id='legacy'))
                self.assertIsNone(boundary.channel_connection(session, profiles[P1], P2, 1))
                self.assertIsNone(session.get(AgentConnection, 'legacy').revoked_at)
                rows = session.exec(select(DelegatedReadAudit)).all()
                self.assertEqual([r.reason for r in rows], ['consent_granted', 'consent_revoked'])
        engine.dispose()


class DelegatedPaginationTest(unittest.IsolatedAsyncioTestCase):
    async def test_cursor_is_opaque_and_bound_to_person_and_grants(self):
        async def consent(person):
            return True
        async def invoke(name, args):
            cursor = args.get('cursor')
            return {'results': [{'id': ITEM, 'project_id': P1}],
                    'next_cursor': 'native-sensitive-cursor' if cursor is None else None}
        async def audit(person, name, outcome):
            pass
        async def run(person, args):
            return await boundary.guarded_read(enabled=True, permissions=Permissions(), person_id=person,
                name='list_work_items', arguments=args, consent=consent, invoke=invoke, audit=audit,
                plane_user_id=ITEM)
        first = await run(P1, {'project_id': P1})
        self.assertTrue(first['has_more'])
        self.assertNotIn('native-sensitive-cursor', first['next_cursor'])
        second = await run(P1, {'project_id': P1, 'cursor': first['next_cursor']})
        self.assertFalse(second['has_more'])
        with self.assertRaises(ValueError):
            await run(P2, {'project_id': P2, 'cursor': first['next_cursor']})


class NativeProjectShapeTest(unittest.TestCase):
    def test_native_project_alias_maps_to_scope_without_nested_data(self):
        for value in (P1, {'id': P1, 'name': 'excluded nested name'}):
            result = boundary.project('get_work_item_by_identifier', {'id': ITEM, 'project': value, 'name': 'Work'})
            self.assertEqual(result, {'id': ITEM, 'project_id': P1, 'name': 'Work'})
        with self.assertRaises(ValueError):
            boundary.project('get_work_item_by_identifier', {'id': ITEM, 'project_id': P2, 'project': P1})
