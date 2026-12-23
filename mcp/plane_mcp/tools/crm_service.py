"""CRM service tools; the CRM owns preview tokens, idempotency and writes."""
from plane_mcp import permissions
import json
import re
from time import monotonic
from typing import Annotated, Any, Literal
from uuid import UUID

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field, ValidationError
from mcp_types import ToolAnnotations

from plane_mcp.mcp_server import READ, WRITE, crm_person
from plane_mcp.tools._crm_import_schema import Closed
from plane_mcp.tools._crm_mapping_schema import Revision
from plane_mcp.tools._crm_service_schema import Client, CanonicalUUID, Source, Coverage, Row, Flag

Confirmation = Annotated[str, Field(strict=True, min_length=16, max_length=4096, pattern=r'^[A-Za-z0-9_-]+$')]
ObservedAt = Annotated[str, Field(strict=True, pattern=r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$')]
Rows = Annotated[list[Row], Field(max_length=1000)]
CONFIRM = ToolAnnotations(readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False)
WORKER_WARNING = 'La ingesta de crmnav puede detenerse al cambiar el cliente o el modo de captura hasta que se reconfigure el worker.'
MANUAL_WARNING = 'La nueva fuente tendrá captura manual: crmnav rechazará su ingesta mientras conserve ese modo.'


class Expected(Closed):
    client_id: Client | None
    revision: Revision


# Never echo arbitrary downstream error content or request rows.
ERRORS = {'invalid_request', 'invalid_service', 'forbidden', 'not_found', 'client_unavailable',
    'mapping_changed', 'preview_expired', 'preview_changed', 'idempotency_conflict',
    'duplicate_lead_identity', 'ambiguous_rows', 'observation_conflict', 'observation_in_future',
    'identity_not_robust', 'source_is_manual', 'worker_warning_not_acknowledged', 'unavailable'}


def source_value(source):
    return source.model_dump(mode='json', exclude_unset=True)


def mapping_body(client_id, source, expected, capture=None):
    body = {'schema': 'oiksys-crm.source-mapping-request.v1', 'client_id': client_id,
        'source': source_value(source), 'expected': expected.model_dump(mode='json')}
    if capture is not None:
        body['capture'] = capture
    return body


def capture_body(client_id, source_id, observed_at, coverage, rows):
    return {'schema': 'oiksys-crm.import-request.v1', 'client_id': client_id,
        'source_id': source_id, 'observed_at': observed_at,
        'coverage': coverage.model_dump(mode='json', exclude_unset=True),
        'rows': [row.wire() for row in rows]}


def safe_impact(value, operation):
    if not isinstance(value, dict):
        raise ValueError()
    keys = ({'previous_client_id', 'new_client_id', 'previous_capture', 'new_capture', 'existing_batches', 'existing_observations', 'existing_results', 'moves_history', 'worker_warning'}
        if operation == 'source_mapping' else
        {'rows', 'new_leads', 'updated_leads', 'unchanged_leads', 'older_observations', 'unresolved_identity', 'coverage', 'source_has_worker'})
    if not keys <= set(value):
        raise ValueError()
    # CRM may add fields; only the known, validated projection reaches the agent.
    value = {key: value[key] for key in keys}
    counts = keys - {'previous_client_id', 'new_client_id', 'previous_capture', 'new_capture', 'moves_history', 'worker_warning', 'coverage', 'source_has_worker'}
    if any(type(value[k]) is not int or value[k] < 0 for k in counts):
        raise ValueError()
    if operation == 'source_mapping':
        for k in ('previous_client_id', 'new_client_id'):
            if value[k] is not None and (not isinstance(value[k], str) or re.fullmatch(r'cl_[0-9a-hjkmnp-tv-z]{26}', value[k]) is None):
                raise ValueError()
        if type(value['moves_history']) is not bool:
            raise ValueError()
        previous, new = value['previous_capture'], value['new_capture']
        if (new not in ('manual', 'crmnav')
                or (value['previous_client_id'] is None and (previous is not None or new != 'manual'))
                or (value['previous_client_id'] is not None and previous not in ('manual', 'crmnav'))):
            raise ValueError()
        moved = value['previous_client_id'] is not None and value['previous_client_id'] != value['new_client_id']
        changed_capture = previous is not None and previous != new
        if value['moves_history'] != moved or value['worker_warning'] != ('crmnav_requires_reconfiguration' if moved or changed_capture else None):
            raise ValueError()
    else:
        if type(value['source_has_worker']) is not bool:
            raise ValueError()
        coverage = value['coverage']
        if not isinstance(coverage, dict):
            raise ValueError()
        value = {**value, 'coverage': Coverage.model_validate(
            {key: coverage[key] for key in ('complete', 'scope', 'since', 'until')}).model_dump(mode='json')}
    return value


def safe_response(value, operation, client_id, source, key=None):
    try:
        if not isinstance(value, dict) or value.get('client_id') != client_id:
            raise ValueError()
        if operation == 'sources':
            if value.get('schema') != 'oiksys-crm.fuentes-escritura.v1' or not isinstance(value.get('sources'), list) or len(value['sources']) > 10000:
                raise ValueError()
            sources, invalid_sources = [], []
            for row in value['sources']:
                source_id = row['source_id']
                if str(UUID(source_id)) != source_id or type(row['revision']) is not int or row['revision'] < 0:
                    raise ValueError()
                # Validate identity separately so malformed identifiers still fail closed.
                identity = {k: row[k] for k in ('provider', 'external_source_id')}
                Source.model_validate({**identity, 'source_name': 'Fuente', 'timezone_name': 'UTC'})
                try:
                    info = Source.model_validate({**identity, 'source_name': row.get('source_name'), 'timezone_name': row.get('timezone_name')})
                except ValidationError:
                    invalid_sources.append({'source_id': source_id, 'reason': 'invalid_source'})
                    continue
                item = {'source_id': source_id, **source_value(info), 'revision': row['revision']}
                if row.get('capture') in ('manual', 'crmnav'):
                    item['capture'] = row['capture']
                sources.append(item)
            return {'schema': value['schema'], 'client_id': client_id, 'sources': sources,
                    'invalid_sources': invalid_sources, 'complete': not invalid_sources}
        if value.get('operation') != operation:
            raise ValueError()
        impact = safe_impact(value['impact'], operation)
        if key is None:
            source_field = 'source' if operation == 'source_mapping' else 'source_id'
            if (value.get('schema') != 'oiksys-crm.preview.v1' or value.get(source_field) != source
                    or type(value.get('expires_in')) is not int or not 0 < value['expires_in'] <= 300
                    or not isinstance(value.get('confirm_token'), str) or not re.fullmatch(r'[A-Za-z0-9_-]{16,4096}', value['confirm_token'])):
                raise ValueError()
            result = {k: value[k] for k in ('schema', 'operation', 'client_id', source_field, 'expires_in', 'confirm_token')}
            if operation == 'import':
                if not isinstance(value.get('rows_sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', value['rows_sha256']):
                    raise ValueError()
                result['rows_sha256'] = value['rows_sha256']
        else:
            if (value.get('schema') != 'oiksys-crm.write-receipt.v1' or value.get('request_id') != key
                    or value.get('state') not in ('applied', 'unchanged')):
                raise ValueError()
            ids = ('source_id', 'change_id') + (('batch_id',) if operation == 'import' else ())
            for name in ids:
                if str(UUID(value[name])) != value[name]:
                    raise ValueError()
            result = {k: value[k] for k in ('schema', 'operation', 'request_id', 'client_id', 'state', *ids)}
        return {**result, 'impact': impact}
    except (KeyError, ValueError, TypeError, AttributeError):
        raise ToolError('CRM response could not be verified. If an apply was sent, retry only the same request and idempotency key.') from None


async def request(bridge, path, client_id, *, body=None, key=None, operation, source=None):
    call = bridge.check(permissions.crm_area(), 'write')
    authorization = crm_person.get()
    if not authorization or not bridge._crm_http:
        raise ToolError('CRM service unavailable')
    person, expires = authorization
    current = await bridge.principal(call)
    if current != person or monotonic() >= expires:
        raise ToolError('Permission denied')
    headers = {'X-Oiksys-Actuante': person.user_id}
    if key is not None:
        if str(UUID(key)) != key:
            raise ToolError('Invalid idempotency key')
        headers['Idempotency-Key'] = key
    if body is not None and len(json.dumps(body, ensure_ascii=True, separators=(',', ':'), allow_nan=False).encode()) > 1024 * 1024:
        raise ToolError('CRM request exceeds the 1 MiB limit')
    try:
        response = await bridge._crm_http.request('GET' if body is None else 'POST',
            '/api/crm/servicio/v1/' + path, params={'client_id': client_id} if body is None else None,
            headers=headers, json=body, timeout=10.0, follow_redirects=False)
        if len(response.content) > 1024 * 1024:
            raise ValueError()
        value = response.json()
    except (httpx.HTTPError, ValueError, TypeError):
        raise ToolError('CRM service unavailable. If an apply was sent, retry only the same request and idempotency key.') from None
    if response.status_code != 200:
        error = value.get('error') if isinstance(value, dict) else None
        code = error.get('code') if isinstance(error, dict) else None
        if code == 'observation_in_future':
            raise ToolError('CRM: observation_in_future. La fecha de la captura está en el futuro; corrígela y solicita otra vista previa.')
        if code == 'identity_not_robust':
            raise ToolError('CRM: identity_not_robust. La identidad de esta fuente no es suficientemente fiable; no se puede aplicar la captura.')
        if code == 'source_is_manual':
            raise ToolError('CRM: source_is_manual. La fuente está en modo manual y crmnav no puede ingerirla.')
        raise ToolError('CRM: ' + (code if isinstance(code, str) and code in ERRORS else 'unavailable'))
    result = safe_response(value, operation, client_id, source, key)
    if operation == 'source_mapping' and (result['impact']['new_client_id'] != client_id
            or result['impact']['previous_client_id'] != body['expected']['client_id']):
        raise ToolError('CRM response could not be verified. If an apply was sent, retry only the same request and idempotency key.')
    if operation == 'source_mapping' and body.get('capture') is not None and result['impact']['new_capture'] != body['capture']:
        raise ToolError('CRM response could not be verified. If an apply was sent, retry only the same request and idempotency key.')
    if operation == 'source_mapping' and key is None:
        result['warnings'] = [WORKER_WARNING] if result['impact']['worker_warning'] else []
        if result['impact']['previous_client_id'] is None and result['impact']['new_capture'] == 'manual':
            result['warnings'].append(MANUAL_WARNING)
    return result


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def list_crm_service_sources(client_id: Client) -> dict[str, Any]:
        """List sources and their revisions for one authorized CRM client. Invalid source names or timezones are omitted and listed by source_id in invalid_sources; complete=false means the list is incomplete. Requires analysis write consent and CRM edit permission. No CRM dealer credentials are used."""
        return await request(bridge, 'sources', client_id, operation='sources')

    # CRM persists a preview token hash and snapshot even though it does not apply the change.
    @server.tool(structured_output=True, annotations=WRITE)
    async def preview_crm_source_mapping(client_id: Client, source: Source, expected: Expected, capture: Literal['manual', 'crmnav'] | None = None) -> dict[str, Any]:
        """Preview associating a source to a client or changing its capture mode. Omit capture to preserve the current mode; new sources default to manual. For a move, list the origin first and use its client and revision in expected. Show the full impact and warnings, including interruptions to crmnav, and obtain explicit human approval. Never confirm on the person's behalf; both clients require edit permission."""
        return await request(bridge, 'sources/mapping/preview', client_id, body=mapping_body(client_id, source, expected, capture), operation='source_mapping', source=source_value(source))

    @server.tool(structured_output=True, annotations=CONFIRM)
    async def apply_crm_source_mapping(client_id: Client, source: Source, expected: Expected, confirm_token: Confirmation, idempotency_key: CanonicalUUID, capture: Literal['manual', 'crmnav'] | None = None, acknowledge_worker_warning: Flag = False) -> dict[str, Any]:
        """Apply only after showing the entire preview, including any crmnav interruption warning, and obtaining explicit human approval. Never confirm on the person's behalf. For a transfer or an explicitly supplied capture mode on an existing source, set acknowledge_worker_warning=true only after showing the preview. Repeat the same arguments, confirmation and UUID idempotency_key after an uncertain response."""
        needs_ack = expected.client_id is not None and (expected.client_id != client_id or capture is not None)
        if needs_ack and not acknowledge_worker_warning:
            raise ToolError('Show the preview and any crmnav interruption warning to the person and obtain approval before setting acknowledge_worker_warning=true.')
        body = {**mapping_body(client_id, source, expected, capture), 'confirm_token': confirm_token}
        if needs_ack:
            body['acknowledge_worker_warning'] = True
        return await request(bridge, 'sources/mapping/apply', client_id, body=body, key=idempotency_key, operation='source_mapping', source=source_value(source))

    @server.tool(structured_output=True, annotations=WRITE)
    async def preview_crm_capture(client_id: Client, source_id: CanonicalUUID, observed_at: ObservedAt, coverage: Coverage, rows: Rows) -> dict[str, Any]:
        """Preview a manual capture for an existing source. Only provide crm_lead_id from the provider's technical ID field when identity_robust is true and unit is lead; use null if its origin is uncertain or for weak identities and customer records. Never substitute names, contacts or credentials. CRM calculates the lead hash. amount is decimal text or null; unknown fields are null, never false or zero. Show all impact and coverage and obtain explicit approval before apply."""
        body = capture_body(client_id, source_id, observed_at, coverage, rows)
        return await request(bridge, 'imports/preview', client_id, body=body, operation='import', source=source_id)

    @server.tool(structured_output=True, annotations=CONFIRM)
    async def apply_crm_capture(client_id: Client, source_id: CanonicalUUID, observed_at: ObservedAt, coverage: Coverage, rows: Rows, confirm_token: Confirmation, idempotency_key: CanonicalUUID) -> dict[str, Any]:
        """Publish the exact approved preview with its confirm_token. Use one UUID idempotency_key per intent; after a lost response retry only the identical body, token and key. Never send dealer CRM credentials."""
        listing = await request(bridge, 'sources', client_id, operation='sources')
        source = next((item for item in listing['sources'] if item['source_id'] == source_id), None)
        if not source:
            raise ToolError('CRM: source_unavailable. No se puede verificar la fuente; no se envió la carga.')
        if source['provider'] in ('fidelity', 'motorflash') and source.get('capture') != 'manual':
            raise ToolError('CRM: identity_not_robust. La identidad de esta fuente no es suficientemente fiable; no se puede aplicar la captura.')
        if source['provider'] == 'walcu' and source.get('capture') != 'manual' and any(
                row.crm_lead_id is not None and not re.fullmatch(r'[0-9a-fA-F]{24}', row.crm_lead_id) for row in rows):
            raise ToolError('CRM: identity_not_robust. La identidad de esta fuente no es suficientemente fiable; no se puede aplicar la captura.')
        body = {**capture_body(client_id, source_id, observed_at, coverage, rows), 'confirm_token': confirm_token}
        return await request(bridge, 'imports/apply', client_id, body=body, key=idempotency_key, operation='import', source=source_id)
