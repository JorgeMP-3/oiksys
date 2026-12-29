"""Complete new MCP consent only after the BFF binding and Plane credential.

All inputs are from the existing validated OAuth request and CSRF-protected form.
The flow is available only behind the independent, default-off outbox flag.
"""
import json
import secrets
import time

import httpx
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from plane_mcp import consent_outbox, consent_proof, consent_worker, plane_credentials, tokens
from plane_mcp.config import decrypt, encrypt, get_settings
from plane_mcp.db import _engine
from plane_mcp.models import (AgentConnection, ConsentCredential, ConsentDelivery, ConsentOutbox, ConnectConsent,
                              OAuthCode, PendingAuthorization, User)


# Of the words that the person accepts (mcp/web/src/es.js). It goes up with them: 2 said that an agent asks other areas, in its own
# words, and drafts answers; 3, that it prepares the questions and the person sends them. Whoever accepted 2 goes on: they allowed more.
VERSION = '3'


class Unavailable(Exception):
    pass


def selection(levels, allow_delete):
    if set(levels) != set(consent_outbox.AREAS) or type(allow_delete) is not bool:
        raise ValueError('invalid consent')
    # Nothing of `context` is deleted through an agent.
    return {area: {'level': level, 'allow_delete': allow_delete and level == 'write' and area != 'context'}
            for area, level in levels.items()}


def _result(session, pending, record, consent, csrf, canonical, now):
    if (not pending or not pending.used or pending.expires_at <= now or not consent
            or consent.expires_at <= now or not secrets.compare_digest(consent.csrf_hash, tokens.digest(csrf))
            or not record or record.state != 'completed' or record.areas != canonical
            or not record.oauth_result_encrypted):
        raise Unavailable('authorization unavailable')
    code = decrypt(record.oauth_result_encrypted)
    saved = session.get(OAuthCode, tokens.digest(code))
    if not saved or saved.used or saved.expires_at <= now or saved.connection_id != record.connection_id:
        raise Unavailable('authorization unavailable')
    data = json.loads(pending.request_data)
    return data['redirect_uri'], data['state'], code


def recover(session, request, csrf, levels, allow_delete, now):
    """Recover the same unspent OAuth result only while the browser request lives."""
    request_hash = tokens.digest(request)
    canonical = consent_outbox.canonical_areas(selection(levels, allow_delete), VERSION)
    return _result(session, session.get(PendingAuthorization, request_hash),
        session.get(ConsentDelivery, request_hash), session.get(ConnectConsent, request_hash), csrf, canonical, now)


async def authorize(request, csrf, levels, allow_delete):
    settings = get_settings()
    if not settings.connect_outbox_enabled:
        raise Unavailable('authorization unavailable')
    now = int(time.time())
    selected = selection(levels, allow_delete)
    try:
        with Session(_engine) as session:
            record = consent_outbox.accept(session, request, csrf, selected, VERSION, now)
            session.flush()
            request_hash, connection_id, person_id = record.request_hash, record.connection_id, record.user_id
            event = session.exec(select(ConsentOutbox).where(ConsentOutbox.request_hash == request_hash,
                ConsentOutbox.kind == 'accepted')).one()
            receipt_id = event.receipt_id
            generation = session.get(ConnectConsent, request_hash).agents_generation
            session.commit()
        key = consent_worker._signing_key(settings.connect_receipt_signing_key_file)
        headers = {'Authorization': 'Bearer ' + settings.oiksys_bff_token}
        async with httpx.AsyncClient(base_url=settings.oiksys_bff_url, headers=headers, trust_env=False,
                                     follow_redirects=False, timeout=10) as http:
            with Session(_engine) as session:
                acknowledged = bool(session.get(ConsentOutbox, receipt_id).acknowledged)
            if not acknowledged:
                acknowledged = await consent_outbox.deliver(lambda: Session(_engine), receipt_id,
                    http, key, settings.connect_receipt_kid, int(time.time()))
            if not acknowledged:
                raise Unavailable('consent pending')
            proof, plane_user = await consent_proof.acquire(http, request=request, connection_id=connection_id,
                person_id=person_id, workspace=settings.connect_workspace)
        profile = None
        if settings.principal_mode == 'person':
            from plane_mcp.connect import origin, person_profile, still_theirs
            profile = await person_profile(person_id)
            if (not profile or profile.plane_user_id != plane_user or not profile.generation
                    or not still_theirs(profile, generation)):
                raise Unavailable('authorization unavailable')
        credential = await plane_credentials.issue(settings.connect_workspace, connection_id, plane_user, proof)
        holder = {}
        with Session(_engine) as session:
            def save_authorization(tx, current):
                pending = tx.get(PendingAuthorization, request_hash)
                consent = tx.get(ConnectConsent, request_hash)
                if not pending or not consent or consent.user_id != person_id:
                    raise Unavailable('authorization unavailable')
                data = json.loads(pending.request_data)
                user = tx.get(User, plane_user) or User(id=plane_user)
                tx.add(user)
                areas = json.loads(current.areas)['areas']
                chosen = {area: value['level'] for area, value in areas.items()}
                # Write both old and new keys. The old reader never widens if a
                # rollback closes v2.
                chosen.update(work=chosen['plane'], structure=chosen['plane'],
                              analysis=chosen['anuncios'])
                connection = AgentConnection(id=connection_id, user_id=user.id,
                    person_id=person_id if profile else None, plane_generation=profile.generation if profile else None,
                    client_id=data['client_id'],
                    client_name=data['client_name'], levels=json.dumps(chosen, separators=(',', ':')),
                    allow_delete=any(value['allow_delete'] for value in areas.values()),
                    plane_token_encrypted=encrypt(credential.token), plane_token_id=credential.token_id,
                    **(origin(data, generation) if profile else {}))
                tx.add(connection)
                tx.add(ConsentCredential(connection_id=connection_id, expires_at=int(credential.expired_at.timestamp())))
                tx.flush()
                code = tokens.issue_code(tx, user=user, connection=connection, redirect_uri=data['redirect_uri'],
                    code_challenge=data['code_challenge'], resource=data.get('resource', tokens.resource_url()),
                    scope=data.get('scope', tokens.SCOPE))
                current.oauth_result_encrypted = encrypt(code)
                tx.add(current)
                holder['result'] = (data['redirect_uri'], data['state'], code)
            consent_outbox.complete(session, request_hash, int(time.time()), save_authorization)
            session.commit()
        return holder['result']
    except (ValueError, OSError, TypeError, KeyError, IntegrityError, httpx.HTTPError,
            consent_outbox.Conflict, consent_proof.InvalidProof, plane_credentials.CredentialUnavailable):
        raise Unavailable('authorization unavailable') from None
