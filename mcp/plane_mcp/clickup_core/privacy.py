"""PII projection for archive reads.

Reuses the portable MASKS from plane.utils.plane_jev, vendored here
because the standalone MCP image does not contain Django/Plane. A parity test
keeps those rules aligned. Additional CIF and typed-field rules cover ClickUp.
"""
import html
import re
import unicodedata
from urllib.parse import unquote

# Same ordered MASKS as plane/overlay-api/.../utils/plane_jev.py.
MASKS = (
    (re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+'), '[correo]'),
    (re.compile(r'\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b'), '[IBAN]'),
    (re.compile(r'\b(?:\d{4}[ -]?){3}\d{4}\b'), '[tarjeta]'),
    (re.compile(r'\b[XYZxyz][ -]?\d{7}[ -]?[A-Za-z]\b'), '[NIE]'),
    (re.compile(r'\b\d{8}[ -]?[A-Za-z]\b'), '[DNI]'),
    (re.compile(r'(?<![\w,])(?<!\d\.)(?:(?:\+34|0034)\s*)?[6789](?:[ .-]*\d){8}(?!\w)'), '[teléfono]'),
    (re.compile(r'(?<![\w/.-])(?:\+|00)\d{1,3}[ .-]?\d(?:[ .-]?\d){7,11}\b'), '[teléfono]'),
)
CIF = re.compile(r'\b[ABCDEFGHJNPQRSUVW][ -]?\d{7}[ -]?[0-9A-J]\b', re.I)
IBAN = re.compile(r'\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){3,7}(?:[\s-]?[A-Z0-9]{1,3})?\b', re.I)
INTERNATIONAL_PHONE = re.compile(r'(?<!\w)(?:\+|00)\d{1,3}[ .()-]*\d(?:[ .()-]*\d){7,12}(?!\w)')
PRIVATE_KEYS = {'email', 'phone', 'telephone', 'dni', 'nie', 'cif', 'iban', 'password',
                'token', 'access_token', 'authorization', 'profilepicture', 'profile_picture',
                'initials', 'color'}
PERSON_KEYS = {'user', 'creator', 'assignee', 'assigned_by', 'resolved_by', 'author'}


def mask(text, secret=''):
    text = unicodedata.normalize('NFKC', html.unescape(unquote(text)))
    if secret:
        text = text.replace(secret, '[credencial]')
    text = IBAN.sub('[IBAN]', text)
    text = INTERNATIONAL_PHONE.sub('[teléfono]', text)
    for pattern, replacement in MASKS:
        text = pattern.sub(replacement, text)
    return CIF.sub('[CIF]', text)


def person(value):
    if not isinstance(value, dict):
        return None
    return {'name': value.get('username') or value.get('display_name') or value.get('name') or ''}


def attachment(row):
    # Never expose signed download URLs or provider payloads in archive listings.
    return {key: value for key, value in row.items()
            if key in ('id', 'title', 'name', 'extension', 'size', 'mimetype')}


def sanitize(value, *, secret='', detail=False):
    if isinstance(value, str):
        clean = mask(value, secret)
        return clean if detail else clean[:500]
    if isinstance(value, list):
        return [sanitize(row, secret=secret, detail=detail) for row in value]
    if not isinstance(value, dict):
        return value
    if value.get('type') in ('email', 'phone'):
        value = {**value, 'value': '[enmascarado]'}
    if 'value' in value and re.search(r'\b(email|correo|tel[eé]fono|phone|dni|nie|cif|iban)\b', str(value.get('name', '')), re.I):
        value = {**value, 'value': '[enmascarado]'}
    if value.get('type') in ('users', 'people'):
        value = {**value, 'value': [person(row) for row in (value.get('value') or []) if isinstance(row, dict)]}
    result = {}
    for key, child in value.items():
        if key.casefold() in PRIVATE_KEYS:
            continue
        if key in PERSON_KEYS:
            child = person(child)
        elif key in ('assignees', 'watchers', 'mentioned_users') and isinstance(child, list):
            child = [person(row) for row in child]
        if key in ('id', 'parent', 'project_id', 'space_id', 'folder_id', 'external_id', 'next_start', 'next_start_id') and isinstance(child, str) and re.fullmatch(r'[a-zA-Z0-9_-]+', child):
            # Numeric source IDs/cursors are opaque identities, not phone numbers.
            result[key] = '[credencial]' if secret and secret in child else child
        elif key == 'url' and isinstance(child, str) and child.startswith('https://app.clickup.com/'):
            result[key] = child.replace(secret, '[credencial]') if secret else child
        else:
            result[mask(key, secret)] = sanitize(child, secret=secret, detail=detail)
    return result
