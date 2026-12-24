"""Exact designer data: oversized sections become references, never ellipses."""
import json

SECTION_BYTES = 12000
PACK_BYTES = 65536


def byte_size(value):
    return len(json.dumps(value, ensure_ascii=False).encode())


def with_section_reads(pack, arguments):
    from ._common import uuid

    result = dict(pack)
    project = {key: arguments[key] for key in ('workspace_slug', 'project_id')}
    for name in ('briefing', 'kit', 'resources'):
        section = pack.get(name)
        if not isinstance(section, dict) or section.get('value') is not None or section.get('omitted') != 'size_limit':
            continue
        if name == 'briefing':
            result['briefing_read'] = {'tool': 'get_grapheus_briefing',
                                      'arguments': {**arguments, 'detail': True}}
        elif name == 'kit':
            version = uuid(section['reference'].rstrip('/').rsplit('/', 1)[-1])
            result['kit_read'] = {'tool': 'get_grapheus_resource_kit',
                                 'arguments': {**project, 'version_id': version, 'detail': True}}
        else:
            result['resources_read'] = [{'tool': 'get_grapheus_resource',
                'arguments': {**project, 'version_id': uuid(ref['version_id']), 'detail': True}}
                for ref in section['reference']]
    return result


def with_offer(pack, offer, work_item_id, arguments):
    pack = with_section_reads(pack, arguments)
    reference = {'tool': 'get_offer_sheet', 'arguments': arguments}
    checks = offer.get('checks') or offer.get('calculations', {}).get('checks')
    warnings = [{'code': item} if isinstance(item, str) else item for item in pack.get('warnings', [])]
    result = {**pack, 'offer': offer,
        'offer_ref': {'work_item_id': work_item_id, 'revision': offer['revision'],
                      'schema_version': offer['schema_version']},
        'warnings': warnings + ([{'code': 'offer_requires_review', 'legal_status': offer.get('legal_status'),
                      'has_checks': bool(checks), 'has_doubts': bool(offer.get('doubt_fields'))}]
            if offer.get('legal_status') not in ('generado', 'aportado') or checks or offer.get('doubt_fields') else [])}
    if byte_size(offer) > SECTION_BYTES:
        result.update(offer=None, offer_read=reference)
        result['warnings'].append({'code': 'offer_omitted_size_limit'})
    # Many resource references can exhaust the total budget even when each inline
    # section fits. Replace whole sections with executable reads, preserving every ID.
    for name in sorted(('briefing', 'kit', 'resources', 'offer'),
                       key=lambda key: byte_size(result.get(key)), reverse=True):
        if byte_size(result) <= PACK_BYTES:
            break
        if name == 'offer' and result.get(name) is not None:
            result.update(offer=None, offer_read=reference)
            result['warnings'].append({'code': 'offer_omitted_size_limit'})
        elif name != 'offer':
            section = result.get(name)
            if isinstance(section, dict) and section.get('value') is not None and section.get('reference') is not None:
                result[name] = {**section, 'value': None, 'omitted': 'size_limit'}
                result = with_section_reads(result, arguments)
    if byte_size(result) > PACK_BYTES:
        from mcp.server.mcpserver.exceptions import ToolError
        raise ToolError('Campaign pack exceeds 65536 bytes; read the individual briefing, offer and kit tools')
    return result
