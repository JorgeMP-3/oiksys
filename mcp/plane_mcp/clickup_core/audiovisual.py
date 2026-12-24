"""Map the three confirmed AV source fields without additional ClickUp reads."""
from ipaddress import ip_address
import json
from pathlib import Path
import re
import stat
from urllib.parse import urlsplit
from uuid import UUID

from .transport import ImportFailure

RECORDING = 'df4bad03-93cf-4dee-a742-f063f6fe3f8e'
PLATFORMS = '8ff34dec-889b-4336-8b6a-44ee422382f4'
SHAREPOINT = 'f69305fd-7951-4bfa-bce1-2ddf5547e8aa'
FIELDS = {RECORDING: 'recording_assignment', PLATFORMS: 'platforms', SHAREPOINT: 'sharepoint_url'}
EMPTY = {'recording_assignment': None, 'platforms': [], 'sharepoint_url': ''}
PLATFORM_NAMES = {
    'instagram': 'instagram', 'facebook': 'facebook', 'tiktok': 'tiktok',
    'youtube': 'youtube', 'web': 'web', 'meta ads': 'meta_ads',
    'google ads': 'google_ads', 'whatsapp': 'whatsapp',
    'pantalla concesionario': 'dealer_screen',
}


def recording_map(mapping):
    config = mapping.get('audiovisual', {})
    if not isinstance(config, dict) or set(config) - {'recording_members'}:
        raise ImportFailure('invalid_audiovisual_mapping')
    values = config.get('recording_members', {})
    if not isinstance(values, dict):
        raise ImportFailure('invalid_audiovisual_mapping')
    try:
        if any(not isinstance(key, str) or not key for key in values):
            raise ValueError()
        return {key: str(UUID(value)) for key, value in values.items()}
    except (ValueError, TypeError, AttributeError):
        raise ImportFailure('invalid_audiovisual_mapping')


def mapping_file(path, *, private=False):
    if not path:
        return {}
    path = Path(path)
    try:
        mode = path.stat().st_mode
        outside_git = not any((parent / '.git').exists() for parent in path.resolve().parents)
        if path.is_symlink() or not stat.S_ISREG(mode) or (private and (mode & 0o077 or not outside_git)):
            raise ImportFailure('audiovisual_mapping_requires_private_file_outside_git')
        value = json.loads(path.read_text())
        if not isinstance(value, dict):
            raise ImportFailure('invalid_audiovisual_mapping')
        members = recording_map(value)
        if members and (mode & 0o077 or not outside_git):
            raise ImportFailure('audiovisual_mapping_requires_private_file_outside_git')
        return value
    except (OSError, ValueError, UnicodeError):
        raise ImportFailure('audiovisual_mapping_file_unavailable') from None


def reconciliation(current, desired):
    if not isinstance(current, dict) or set(current) != set(EMPTY):
        raise ImportFailure('audiovisual_response_invalid')
    changes, actions = {}, {}
    for field, value in desired.items():
        if value == current[field]:
            actions[field] = 'unchanged'
        elif current[field] in (None, '', []):
            actions[field] = 'fill' if value not in (None, '', []) else 'unchanged'
            if actions[field] == 'fill':
                changes[field] = value
        else:
            actions[field] = 'preserve'
    return changes, actions


def option(field, value):
    config = field.get('type_config') or {}
    options = config.get('options', []) if isinstance(config, dict) else []
    if not isinstance(options, list):
        return None
    matches = [entry for entry in options if isinstance(entry, dict) and
        (str(entry.get('id')) == str(value) or (field.get('type') == 'drop_down' and
         str(entry.get('orderindex')) == str(value)))]
    return matches[0] if len(matches) == 1 else None


def link_value(value):
    if not isinstance(value, str):
        raise ValueError()
    value = value.strip()
    if not value or len(value) > 2048 or any(char.isspace() or ord(char) < 32 for char in value):
        raise ValueError()
    parsed = urlsplit(value)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username is not None or parsed.password is not None:
        raise ValueError()
    parsed.port  # Reject malformed or out-of-range ports before the first write.
    host = parsed.hostname.encode('idna').decode('ascii')
    try:
        ip_address(host)
    except ValueError:
        if host != 'localhost' and not re.fullmatch(
                r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})\.?', host):
            raise ValueError()
    return value


def extract(task, members, workspace_members, project_members, issue):
    payload, seen = {}, set()
    tid = str(task['id'])
    for field in task.get('custom_fields') or []:
        fid = str(field.get('id'))
        if fid not in FIELDS:
            continue
        if fid in seen:
            issue('audiovisual_field_duplicate', task_id=tid, source_id=fid)
            continue
        seen.add(fid)
        value = field.get('value')
        if value in (None, '', []):
            continue  # Source absence never clears a field already edited in Plane.
        expected = {RECORDING: 'drop_down', PLATFORMS: 'labels', SHAREPOINT: 'url'}[fid]
        if field.get('type') != expected:
            issue('audiovisual_field_type_invalid', task_id=tid, source_id=fid)
            continue
        if fid == SHAREPOINT:
            try:
                payload['sharepoint_url'] = link_value(value)
            except (ValueError, UnicodeError):
                issue('audiovisual_link_invalid', task_id=tid, source_id=fid)
            continue
        values = value if isinstance(value, list) else [value]
        if (fid == RECORDING and isinstance(value, (list, dict, bool))) or not values:
            issue('audiovisual_option_invalid', task_id=tid, source_id=fid)
            continue
        choices = [option(field, entry) for entry in values]
        if any(choice is None for choice in choices):
            issue('audiovisual_option_unmapped', task_id=tid, source_id=fid)
            continue
        if fid == PLATFORMS:
            codes = [PLATFORM_NAMES.get(str(choice.get('label', choice.get('name', ''))).strip().casefold())
                for choice in choices]
            if any(code is None for code in codes):
                issue('audiovisual_platform_unmapped', task_id=tid, source_id=fid)
            else:
                payload['platforms'] = list(dict.fromkeys(codes))
            continue
        choice = choices[0]
        if str(choice.get('name', choice.get('label', ''))).strip().casefold() == 'otros':
            payload['recording_assignment'] = {'kind': 'other'}
            continue
        target = members.get(str(choice.get('id')))
        eligible = target and any(str(person.get('id')) == target and person.get('is_active', True) is True
            for person in workspace_members) and any(
                str(row['member'].get('id') if isinstance(row.get('member'), dict) else row.get('member')) == target
                and row.get('is_active', True) is True and row.get('role') in (15, 20)
                for row in project_members)
        payload['recording_assignment'] = {'kind': 'member', 'member_id': target} if eligible else None
        if not eligible:
            issue('audiovisual_recording_left_unassigned', task_id=tid, source_id=fid,
                  option_id=str(choice.get('id')))
    return payload
