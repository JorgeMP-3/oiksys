"""Simple view filters → the native v1.3.1 rich-filter representation.

Mappings/operators follow plane.utils.filters.converters.LegacyToRichFiltersConverter.
Dates and advanced operators use explicit rich_filters rather than a lossy conversion.
"""
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.tools._common import uuid

UUID_FIELDS = dict(state='state_id', labels='label_id', cycle='cycle_id', module='module_id',
    assignees='assignee_id', mentions='mention_id', created_by='created_by_id', project='project_id')
CHOICES = {'priority': {'urgent', 'high', 'medium', 'low', 'none'},
    'state_group': {'backlog', 'unstarted', 'started', 'completed', 'cancelled'}}


def view_fields(fields):
    result = dict(fields)
    if 'rich_filters' in result and not isinstance(result['rich_filters'], dict):
        raise ToolError('rich_filters must be a native filter object.')
    if 'filters' not in result:
        return result
    if 'rich_filters' in result:
        raise ToolError('Supply filters or rich_filters, not both.')
    simple = result['filters']
    if not isinstance(simple, dict):
        raise ToolError('filters must be an object. Use rich_filters for advanced filters.')
    conditions = []
    for key, value in simple.items():
        if key not in UUID_FIELDS and key not in CHOICES:
            raise ToolError(f'Unsupported simple filter: {key}. Use native rich_filters for dates or advanced filters.')
        if value is None or value == []:
            continue
        values = value if isinstance(value, list) else [value]
        if key in UUID_FIELDS:
            if any(not isinstance(v, str) for v in values):
                raise ToolError(f'Filter {key} requires a UUID or a list of UUIDs.')
            values = [uuid(v) for v in values]
        elif any(not isinstance(v, str) or v not in CHOICES[key] for v in values):
            raise ToolError(f'Invalid value for filter {key}.')
        native = UUID_FIELDS.get(key, key)
        conditions.append({native + ('__in' if isinstance(value, list) else '__exact'):
            ','.join(values) if isinstance(value, list) else values[0]})
    result['rich_filters'] = ({'and': conditions} if len(conditions) > 1 else conditions[0]) if conditions else {}
    return result
