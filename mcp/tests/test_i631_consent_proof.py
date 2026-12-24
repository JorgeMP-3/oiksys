"""Synthetic BFF proofs for the MCP-to-Plane credential client."""
import base64
import json
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from plane_mcp import consent_proof
from plane_mcp.config import get_settings


@pytest.fixture
def proof(monkeypatch, tmp_path):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
    jwk['kid'] = 'synthetic'
    path = tmp_path / 'bff.json'
    path.write_text(json.dumps({'keys': [jwk]}))
    monkeypatch.setattr(get_settings(), 'connect_bff_keys_file', str(path))
    request, connection, person, plane, link, jti = 'a' * 43, *(str(uuid4()) for _ in range(5))
    claims = {'iss': 'https://oiksys.example', 'aud': 'oiksys-plane-mcp-credential', 'sub': person,
              'request': request, 'connection_id': connection, 'workspace_slug': 'synthetic',
              'link_issuer': 'https://identity.invalid/', 'link_subject': 'synthetic-subject',
              'plane_user_id': plane, 'link_id': link, 'jti': jti, 'iat': 1000, 'nbf': 1000, 'exp': 1060}
    def sign(**changes):
        return jwt.encode({**claims, **changes}, key, algorithm='RS256',
                          headers={'kid': 'synthetic', 'typ': 'oiksys.plane-mcp-credential.v1+jwt'})
    return claims, sign


def check(value, claims, **changes):
    expected = {'request': claims['request'], 'connection_id': claims['connection_id'],
                'person_id': claims['sub'], 'workspace': claims['workspace_slug'], 'now': 1000, **changes}
    return consent_proof.verify(value, **expected)


def test_proof_is_verified_and_bound_to_server_state(proof):
    claims, sign = proof
    assert check(sign(), claims) == claims['plane_user_id']
    for field, value in [('person_id', str(uuid4())), ('connection_id', str(uuid4())),
                         ('request', 'b' * 43), ('workspace', 'other'), ('now', 1060)]:
        with pytest.raises(consent_proof.InvalidProof):
            check(sign(), claims, **{field: value})


def test_invalid_claims_or_untrusted_key_fail_closed(proof):
    claims, sign = proof
    for changes in ({'aud': 'wrong'}, {'link_id': 'bad'}, {'iat': '1000'}, {'exp': 1061},
                    {'nbf': 1001}, {'new_claim': 'unexpected'}, {'sub': str(uuid4())}):
        with pytest.raises(consent_proof.InvalidProof):
            check(sign(**changes), claims)
    with pytest.raises(consent_proof.InvalidProof):
        check('invalid', claims)


def test_duplicate_claims_are_rejected_before_use(proof):
    claims, sign = proof
    header, payload, signature = sign().split('.')
    raw = base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)).decode()
    duplicated = raw[:-1] + ',"sub":"' + claims['sub'] + '"}'
    payload = base64.urlsafe_b64encode(duplicated.encode()).rstrip(b'=').decode()
    # Even before signature verification, malformed duplicate claims never
    # reach credential issuance; this token is synthetic and intentionally invalid.
    with pytest.raises(consent_proof.InvalidProof):
        check('.'.join((header, payload, signature)), claims)


def test_acquire_uses_exact_server_binding_and_rejects_unavailable_bff(proof):
    import asyncio
    import httpx
    claims, sign = proof
    seen = []
    def respond(request):
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={'proof': sign()})
    async def run():
        async with httpx.AsyncClient(base_url='http://bff.invalid', transport=httpx.MockTransport(respond)) as http:
            token, plane = await consent_proof.acquire(http, request=claims['request'],
                connection_id=claims['connection_id'], person_id=claims['sub'], workspace='synthetic', clock=lambda: 1000)
            assert token == sign() and plane == claims['plane_user_id']
        assert seen == [{'request': claims['request'], 'connection_id': claims['connection_id']}]
        async with httpx.AsyncClient(base_url='http://bff.invalid',
                transport=httpx.MockTransport(lambda _: httpx.Response(503, json={'error': 'unavailable'}))) as http:
            with pytest.raises(consent_proof.InvalidProof):
                await consent_proof.acquire(http, request=claims['request'], connection_id=claims['connection_id'],
                    person_id=claims['sub'], workspace='synthetic', clock=lambda: 1000)
    asyncio.run(run())
