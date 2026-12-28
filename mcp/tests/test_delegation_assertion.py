import base64
import hashlib
import json
import unittest
from uuid import uuid4

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from plane_mcp import delegation_assertion as assertion


def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode()


class AssertionTest(unittest.TestCase):
    def setUp(self):
        self.key = Ed25519PrivateKey.generate()
        self.keys = {'test': self.key.public_key()}
        self.header = {'alg': 'EdDSA', 'typ': 'oiksys-agent-delegation+jwt', 'kid': 'test'}
        self.args = {'project_id': str(uuid4()), 'limit': 5}
        self.claims = {'iss': 'oiksys-agent-bridge', 'aud': 'oiksys-mcp-agent-delegation-v1',
            'sub': str(uuid4()), 'binding_id': str(uuid4()), 'binding_version': 1,
            'channel': 'whatsapp', 'message_id': 'synthetic-message', 'jti': str(uuid4()),
            'iat': 1000, 'exp': 1060, 'tool': 'get_work_item',
            'arguments_sha256': hashlib.sha256(assertion._arguments(self.args)).hexdigest()}

    def sign(self, header=None, claims=None):
        head = encode(json.dumps(header or self.header).encode())
        body = encode(json.dumps(claims or self.claims).encode())
        data = (head + '.' + body).encode()
        return head + '.' + body + '.' + encode(self.key.sign(data))

    def test_valid_and_argument_binding(self):
        signed = self.sign()
        self.assertEqual(assertion.verify(signed, self.keys, 'get_work_item', self.args, now=1001), self.claims)
        for tool, args in [('get_project', self.args), ('get_work_item', {'limit': 6})]:
            with self.assertRaises(ValueError):
                assertion.verify(signed, self.keys, tool, args, now=1001)

    def test_expiry_wrong_key_and_signature(self):
        signed = self.sign()
        for now in (994, 1060):
            with self.assertRaises(ValueError):
                assertion.verify(signed, self.keys, 'get_work_item', self.args, now=now)
        with self.assertRaises(ValueError):
            assertion.verify(signed, {'test': Ed25519PrivateKey.generate().public_key()}, 'get_work_item', self.args, now=1001)
        with self.assertRaises(ValueError):
            assertion.verify(signed, {}, 'get_work_item', self.args, now=1001)

    def test_duplicate_keys_and_noncanonical_arguments_rejected(self):
        head = encode(b'{"alg":"EdDSA","alg":"EdDSA","typ":"oiksys-agent-delegation+jwt","kid":"test"}')
        body = encode(json.dumps(self.claims).encode())
        data = (head + '.' + body).encode()
        signed = head + '.' + body + '.' + encode(self.key.sign(data))
        with self.assertRaises(ValueError):
            assertion.verify(signed, self.keys, 'get_work_item', self.args, now=1001)
        for args in ({'limit': 1.0}, {'x': '\ud800'}, {'á': 1}):
            with self.assertRaises((ValueError, UnicodeError)):
                assertion._arguments(args)


class ReplayTest(unittest.TestCase):
    def test_replay_survives_new_sessions_and_store_outage_denies(self):
        from sqlmodel import SQLModel, Session, create_engine
        from plane_mcp.models import DelegationReplay
        engine = create_engine('sqlite://')
        SQLModel.metadata.create_all(engine, tables=[DelegationReplay.__table__])
        claims = {'iss': 'oiksys-agent-bridge', 'jti': str(uuid4()), 'exp': 1060}
        with Session(engine) as session:
            self.assertTrue(assertion.consume(session, claims, now=1001))
        with Session(engine) as session:
            self.assertFalse(assertion.consume(session, claims, now=1002))
        DelegationReplay.__table__.drop(engine)
        with Session(engine) as session:
            self.assertFalse(assertion.consume(session, {**claims, 'jti': str(uuid4())}, now=1002))

    def test_concurrent_consumption_has_exactly_one_winner(self):
        from concurrent.futures import ThreadPoolExecutor
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from sqlmodel import SQLModel, Session, create_engine
        from plane_mcp.models import DelegationReplay
        with TemporaryDirectory() as directory:
            engine = create_engine('sqlite:///' + str(Path(directory) / 'replay.sqlite'))
            SQLModel.metadata.create_all(engine, tables=[DelegationReplay.__table__])
            claims = {'iss': 'oiksys-agent-bridge', 'jti': str(uuid4()), 'exp': 1060}
            def attempt(_):
                with Session(engine) as session:
                    return assertion.consume(session, claims, now=1001)
            with ThreadPoolExecutor(max_workers=8) as pool:
                self.assertEqual(sum(pool.map(attempt, range(8))), 1)
            engine.dispose()
            engine = create_engine('sqlite:///' + str(Path(directory) / 'replay.sqlite'))
            with Session(engine) as session:
                self.assertFalse(assertion.consume(session, claims, now=1002))
            engine.dispose()


class DelegatedExecutionTest(unittest.IsolatedAsyncioTestCase):
    async def test_signed_call_rechecks_binding_and_revocation_and_audits_without_content(self):
        import time
        import httpx
        from types import SimpleNamespace
        from sqlmodel import SQLModel, Session, create_engine, select
        from plane_mcp import delegated_plane as boundary
        from plane_mcp.models import (AgentConnection, AgentPolicy, DelegationReplay,
            DelegatedReadAudit, WhatsappPlaneConnection, RateBucket)
        from test_delegated_plane_boundary import Permissions, P1, P2, ITEM
        engine = create_engine('sqlite://')
        SQLModel.metadata.create_all(engine, tables=[AgentConnection.__table__, AgentPolicy.__table__,
            WhatsappPlaneConnection.__table__, DelegationReplay.__table__, DelegatedReadAudit.__table__, RateBucket.__table__])
        with Session(engine) as session:
            session.add(AgentConnection(id='synthetic-channel', person_id=P1, user_id=P2,
                plane_generation=ITEM, agents_generation=P1, client_id='channel', client_name='synthetic',
                plane_token_encrypted='synthetic', levels='{"mcp":"read","plane":"read"}'))
            session.add(WhatsappPlaneConnection(connection_id='synthetic-channel', person_id=P1, plane_generation=ITEM, binding_id=P2, binding_version=1))
            session.commit()
        state = {'binding': True, 'agents': P1}
        async def identity(person, *, fresh):
            self.assertTrue(fresh)
            return SimpleNamespace(user_id=P1, plane_user_id=P2, generation=ITEM, agents_generation=state['agents'], member_type='team')
        async def invoke(connection, tool, args):
            self.assertEqual(connection, 'synthetic-channel')
            return {'results': [{'id': ITEM, 'project_id': P1, 'name': 'private title'}], 'next_cursor': None}
        async def projects(connection, workspace, cursor):
            return {'results': [], 'next_cursor': None}
        def responder(request):
            return httpx.Response(200, json={'eligible': state['binding']})
        key = Ed25519PrivateKey.generate()
        args = {'project_id': P1}
        def signed():
            now = int(time.time())
            header = {'alg': 'EdDSA', 'typ': 'oiksys-agent-delegation+jwt', 'kid': 'test'}
            claims = {'iss': 'oiksys-agent-bridge', 'aud': 'oiksys-mcp-agent-delegation-v1',
                'sub': P1, 'binding_id': P2, 'binding_version': 1, 'channel': 'whatsapp',
                'message_id': 'synthetic', 'jti': str(uuid4()), 'iat': now, 'exp': now + 60,
                'tool': 'list_work_items', 'arguments_sha256': hashlib.sha256(assertion._arguments(args)).hexdigest()}
            prefix = encode(json.dumps(header).encode()) + '.' + encode(json.dumps(claims).encode())
            return prefix + '.' + encode(key.sign(prefix.encode()))
        async with httpx.AsyncClient(base_url='https://synthetic.invalid', transport=httpx.MockTransport(responder)) as http:
            async def run(token):
                return await boundary.execute_verified_channel(enabled=True, authenticated_service=True,
                    assertion=token, keys={'test': key.public_key()}, name='list_work_items', arguments=args,
                    engine=engine, identity=SimpleNamespace(person=identity), permissions=Permissions(),
                    binding_http=http, invoke=invoke, list_projects=projects, pilot_person_id=P1)
            token = signed()
            self.assertEqual(await run(token), {'results': [{'id': ITEM, 'project_id': P1, 'name': 'private title'}], 'has_more': False})
            with self.assertRaises(PermissionError):
                await run(token)
            state['binding'] = False
            with self.assertRaises(PermissionError):
                await run(signed())
            # The access of the person ended and came back: this channel, like any agent of theirs, does not.
            state.update(binding=True, agents=P2)
            with self.assertRaises(PermissionError):
                await run(signed())
        with Session(engine) as session:
            rows = session.exec(select(DelegatedReadAudit)).all()
            self.assertEqual([row.channel for row in rows], ['whatsapp'] * 4)
            self.assertEqual([row.person_id for row in rows], [P1] * 4)
            self.assertEqual([row.binding_id for row in rows], [P2] * 4)
            self.assertEqual([row.result for row in rows], ['ok', 'denied', 'denied', 'denied'])
            self.assertEqual([row.reason for row in rows], ['allowed', 'replay', 'binding', 'connection'])
            self.assertNotIn('private title', repr(rows))
        engine.dispose()
