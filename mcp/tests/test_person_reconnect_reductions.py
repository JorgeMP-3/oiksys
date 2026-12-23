"""Synthetic consent reductions survive changes to the Plane link."""
import json
import pytest
from sqlmodel import Session
from plane_mcp import revocations, tokens
from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection, User

PERSON = '22222222-2222-4222-8222-222222222222'
OTHER = '55555555-5555-4555-8555-555555555555'
OLD_PLANE = '11111111-1111-4111-8111-111111111111'
NEW_PLANE = '33333333-3333-4333-8333-333333333333'
WRITE = {'plane': 'none', 'anuncios': 'write', 'crm': 'write', 'tableros': 'none', 'mcp': 'write'}
READ = {'plane': 'none', 'anuncios': 'read', 'crm': 'read', 'tableros': 'none', 'mcp': 'read'}


@pytest.mark.parametrize(('previous', 'current'), [
    ('person:' + PERSON, NEW_PLANE),  # Link added.
    (OLD_PLANE, 'person:' + PERSON),  # Link removed.
    (OLD_PLANE, NEW_PLANE),          # Link replaced.
])
def test_reduction_uses_stable_person_and_preserves_unrelated_connections(previous, current):
    with Session(_engine) as db:
        for subject in (previous, 'other-subject'):
            db.add(User(id=subject))
        db.add(AgentConnection(id='previous', user_id=previous, person_id=PERSON,
            client_id='synthetic-client', client_name='Synthetic', levels=json.dumps(WRITE)))
        db.add(AgentConnection(id='other', user_id='other-subject', person_id=OTHER,
            client_id='synthetic-client', client_name='Synthetic', levels=json.dumps(WRITE)))
        db.add(AgentConnection(id='other-client', user_id=previous, person_id=PERSON,
            client_id='different-client', client_name='Synthetic', levels=json.dumps(WRITE)))
        db.flush()
        old = tokens.issue_tokens(db, user_id=previous, connection_id='previous', client_id='synthetic-client',
            resource=tokens.resource_url(), scope=tokens.SCOPE, auth_version=0)
        other = tokens.issue_tokens(db, user_id='other-subject', connection_id='other', client_id='synthetic-client',
            resource=tokens.resource_url(), scope=tokens.SCOPE, auth_version=0)
        affected = revocations.reduce_consent(db, current, 'synthetic-client', READ, False,
            person_id=PERSON, verified_plane=current == NEW_PLANE, exclude_connection_id='new')
        db.commit()
        assert affected == ['previous']
        assert tokens.verify_access(db, old.access_token) is None
        assert tokens.verify_access(db, other.access_token) is not None
        assert db.get(AgentConnection, 'other-client').revoked_at is None


def test_legacy_is_matched_only_to_the_verified_current_plane_subject():
    with Session(_engine) as db:
        for identifier in (OLD_PLANE, NEW_PLANE):
            db.add(User(id=identifier))
            db.add(AgentConnection(id=identifier, user_id=identifier, client_id='synthetic-client',
                client_name='Synthetic', levels=json.dumps({'work': 'write', 'structure': 'write', 'analysis': 'write'})))
        db.flush()
        affected = revocations.reduce_consent(db, NEW_PLANE, 'synthetic-client', READ, False,
            person_id=PERSON, verified_plane=True, exclude_connection_id='new')
        assert affected == [NEW_PLANE]
        assert db.get(AgentConnection, OLD_PLANE).revoked_at is None
