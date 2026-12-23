"""Link metadata is crawler-owned; a user title and URL still participate in undo."""
from plane_mcp.tools._common import compact


def link_content(value, automatic_title=False):
    result = dict(value)
    metadata = result.pop('metadata', None)
    result.pop('favicon', None)
    title = result.get('title')
    if automatic_title and (not title or isinstance(metadata, dict) and title == metadata.get('title')):
        result.pop('title', None)
    return result


def link_result(value, detail):
    omitted = []

    def strip(entry, path=''):
        if isinstance(entry, dict):
            result = {}
            for key, child in entry.items():
                name = path + '.' + key if path else key
                if key == 'favicon':
                    omitted.append(name)
                else:
                    result[key] = strip(child, name)
            return result
        if isinstance(entry, list):
            return [strip(child, path) for child in entry]
        return entry

    result = compact(strip(value), detail)
    if omitted:
        result['omitted_fields'] = omitted
    return result
