"""Bounded external-master envelopes and exact download references."""
import time
from typing import Annotated, Literal
from urllib.parse import urlsplit
from typing_extensions import TypedDict, NotRequired
from pydantic import ConfigDict, Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.tools._common import Id

Sha256 = Annotated[str, Field(pattern=r'^[a-f0-9]{64}$')]
ShortText = Annotated[str, Field(min_length=1, max_length=120)]


class Provenance(TypedDict):
    __pydantic_config__ = ConfigDict(extra='forbid')
    human_actor_id: Id
    agent: ShortText
    tool: Literal['Illustrator', 'Figma', 'Canva', 'svg', 'Inkscape', 'Affinity']


class Candidate(TypedDict):
    __pydantic_config__ = ConfigDict(extra='forbid')
    source_asset_id: Id
    source_sha256: Sha256
    kit_version_id: Id
    resource_version_ids: Annotated[list[Id], Field(min_length=1, max_length=19)]
    format_key: Annotated[str, Field(pattern=r'^(1080x1080|1080x1350|1080x1920|Reels1080x1920|1505x788|2000x821)$')]
    provenance: Provenance
    level0_binding: NotRequired[dict]


def download_reference(value, slug, project_id, version_id, public_url):
    expected = f'/api/workspaces/{slug}/projects/{project_id}/grapheus/resources/{version_id}/download/'
    path = value.get('download_path', '')
    parts = urlsplit(path)
    expires = value.get('expires_at')
    if (value.get('version_id') != version_id or parts.path != expected or parts.scheme or parts.netloc
            or parts.fragment or not parts.query.startswith('token=') or len(path) > 4096
            or type(expires) is not int or not time.time() < expires <= time.time() + 120
            or value.get('expires_in') != 120):
        raise ToolError('Invalid or expired resource download reference; request a new URL')
    # Preserve every signature character; the general compact projection shortens URLs.
    return {key: value[key] for key in ('schema_version', 'version_id', 'expires_at', 'expires_in', 'sha256', 'bytes', 'mime')} | {
        'url': public_url.rstrip('/') + path}


def kit_download_reference(value, slug, project_id, version_id, public_url):
    """Validate the complete manifest and preserve every capability character."""
    import hashlib
    import json
    import re
    from uuid import UUID
    from urllib.parse import parse_qs

    def fail():
        raise ValueError('invalid download manifest')

    def keys(obj, expected):
        if not isinstance(obj, dict) or set(obj) != set(expected.split()):
            fail()

    def identity(v):
        if not isinstance(v, str) or str(UUID(v)) != v:
            fail()

    def sha(v):
        if not isinstance(v, str) or not re.fullmatch('[a-f0-9]{64}', v):
            fail()

    def canonical(v):
        return json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()

    try:
        keys(value, 'schema_version download_id issued_at expires_at expires_in manifest manifest_sha256 downloads')
        identity(value['download_id'])
        if (value['schema_version'] != 'grapheus.resource-kit-download.v1'
                or type(value['issued_at']) is not int or type(value['expires_at']) is not int
                or type(value['expires_in']) is not int or value['expires_in'] != 120
                or value['expires_at'] != value['issued_at'] + 120
                or not time.time() < value['expires_at'] <= time.time() + 120):
            fail()
        manifest = value['manifest']
        keys(manifest, 'schema_version policy_version scope kit members offline_complete')
        if (manifest['schema_version'] != value['schema_version'] or manifest['policy_version'] != 'grapheus.resource-export.v1'
                or manifest['scope'] != {'workspace_slug': slug, 'project_id': project_id}):
            fail()
        kit = manifest['kit']
        keys(kit, 'kit_id version_id title client_ref brand_ref status resource_set_hash')
        identity(kit['kit_id'])
        if kit['version_id'] != version_id or kit['status'] != 'approved':
            fail()
        sha(kit['resource_set_hash'])
        if any(not isinstance(kit[k], str) or len(kit[k]) > bound for k, bound in [('title', 160), ('client_ref', 120), ('brand_ref', 120)]):
            fail()
        members = manifest['members']
        if not isinstance(members, list) or not 1 <= len(members) <= 80:
            fail()
        versions, downloadable = [], set()
        for member in members:
            from_font = member.get('kind') == 'font' or str(member.get('mime', '')).lower().startswith('font/') or str(member.get('mime', '')).lower() in {
                'application/font-sfnt', 'application/font-woff', 'application/vnd.ms-fontobject',
                'application/x-font-ttf', 'application/x-font-opentype', 'application/x-font-woff'}
            restricted_font = from_font and member.get('distribution') == 'server_only'
            keys(member, 'version_id title kind status sha256 bytes mime allowed_uses distribution reason label' + (' font_family' if restricted_font else ''))
            identity(member['version_id'])
            sha(member['sha256'])
            versions.append(member['version_id'])
            if (member['status'] != 'approved' or type(member['bytes']) is not int or not 0 < member['bytes'] <= 25_000_000
                    or any(not isinstance(member[k], str) or not member[k] or len(member[k]) > bound
                           for k, bound in [('title', 160), ('kind', 40), ('mime', 255)])
                    or not isinstance(member['allowed_uses'], list) or len(member['allowed_uses']) > 20
                    or any(not isinstance(use, str) or len(use) > 80 for use in member['allowed_uses'])):
                fail()
            uses = member['allowed_uses']
            reason = ('render_internal' if 'render_internal' in uses else
                      'font_install_permission_missing' if from_font and 'install_local' not in uses else
                      'export_permission_missing' if not from_font and 'campaign' not in uses else None)
            if (member['reason'] != reason or member['distribution'] != ('server_only' if reason else 'downloadable')
                    or member['label'] != ('solo en el servidor' if reason else None)):
                fail()
            if restricted_font and member['font_family'] is not None and (not isinstance(member['font_family'], str) or len(member['font_family']) > 255):
                fail()
            if not reason:
                downloadable.add(member['version_id'])
        if versions != sorted(set(versions)) or type(manifest['offline_complete']) is not bool or manifest['offline_complete'] != (len(downloadable) == len(members)):
            fail()
        if hashlib.sha256(canonical(sorted([[m['version_id'], m['sha256']] for m in members]))).hexdigest() != kit['resource_set_hash']:
            fail()
        if hashlib.sha256(canonical(manifest)).hexdigest() != value['manifest_sha256']:
            fail()
        sha(value['manifest_sha256'])
        downloads = value['downloads']
        if not isinstance(downloads, list) or len(downloads) != len(downloadable):
            fail()
        seen, projected = set(), []
        for entry in downloads:
            keys(entry, 'version_id download_path expires_at expires_in')
            resource = entry['version_id']
            if resource not in downloadable or resource in seen or type(entry['expires_at']) is not int or entry['expires_at'] != value['expires_at'] or type(entry['expires_in']) is not int or entry['expires_in'] != 120:
                fail()
            seen.add(resource)
            path = entry['download_path']
            if not isinstance(path, str) or len(path) > 8192:
                fail()
            parts = urlsplit(path)
            expected = f'/api/workspaces/{slug}/projects/{project_id}/grapheus/resources/{resource}/download/'
            params = parse_qs(parts.query, keep_blank_values=True)
            if (parts.scheme or parts.netloc or parts.fragment or parts.path != expected
                    or set(params) != {'token', 'kit'} or params['kit'] != ['1']
                    or len(params['token']) != 1 or not params['token'][0]):
                fail()
            projected.append({k: entry[k] for k in ('version_id', 'expires_at', 'expires_in')} | {'url': public_url.rstrip('/') + path})
        if len(canonical(value)) > 2_800_000:
            fail()
        return {**value, 'downloads': projected}
    except (ValueError, TypeError, KeyError, AttributeError):
        raise ToolError('Invalid or expired resource kit download manifest; request a new manifest') from None
