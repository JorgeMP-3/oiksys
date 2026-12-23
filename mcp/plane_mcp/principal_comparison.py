"""Compare existing Plane connections with the person reader; output counts only."""
import asyncio
from contextlib import closing
import json
import logging
from pathlib import Path
import sqlite3
from urllib.parse import quote

import httpx

from plane_mcp.config import get_settings
from plane_mcp.oiksys_identity import IdentityClient
from plane_mcp.oiksys_permissions import PermissionClient, _uuid


REASONS = ('401', 'scope_forbidden', 'proxy_403', '404', '5xx', 'timeout', 'malformed', 'unavailable')


def _counts():
    counts = dict.fromkeys(('total', 'compared', 'match', 'mismatch_link', 'inactive', 'reader_error',
                            'legacy_unresolved', 'invalid_legacy_subject', 'nothing_compared', 'internal_error'), 0)
    counts.update({f'{reader}_{reason}': 0 for reader in ('reader', 'permissions') for reason in REASONS})
    return counts


class _Observed:
    def __init__(self, http):
        self.http = http
        self.status = None
        self.reason = 'unavailable'
        self.explicit_inactive = False

    async def get(self, *args, **kwargs):
        self.status, self.reason, self.explicit_inactive = None, 'unavailable', False
        try:
            response = await self.http.get(*args, **kwargs)
        except httpx.TimeoutException:
            self.reason = 'timeout'
            raise
        except httpx.HTTPError:
            raise
        self.status = response.status_code
        if response.status_code == 200:
            # The clients validate the entire contract; a rejected 200 is malformed.
            self.reason = 'malformed'
            try:
                if len(response.content) <= 4096:
                    body = response.json()
                    self.explicit_inactive = (isinstance(body, dict)
                        and body.get('schema_version') == 'oiksys.mcp-person.v1'
                        and body.get('status') == 'inactive'
                        and _uuid(body.get('user_id')) is not None
                        and str(args[0]).endswith('/' + _uuid(body['user_id']) + '/mcp'))
            except (ValueError, TypeError, RecursionError):
                pass
        elif response.status_code == 401:
            self.reason = '401'
        elif response.status_code == 403:
            self.reason = 'proxy_403'
            try:
                if len(response.content) <= 4096:
                    body = response.json()
                    if isinstance(body, dict) and isinstance(body.get('error'), dict) and body['error'].get('code') == 'scope_forbidden':
                        self.reason = 'scope_forbidden'
            except (ValueError, TypeError, RecursionError):
                pass
        elif response.status_code == 404:
            self.reason = '404'
        elif 500 <= response.status_code <= 599:
            self.reason = '5xx'
        return response


async def compare(path, http):
    counts = _counts()
    uri = 'file:' + quote(str(Path(path).resolve()), safe='/') + '?mode=ro'
    # A single read transaction fixes the connection set without changing a live SQLite database.
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute('BEGIN')
        rows = db.execute("SELECT user_id FROM agentconnection WHERE user_id IS NULL OR substr(user_id, 1, 7) != 'person:'").fetchall()
    observed = _Observed(http)
    identity, permissions = IdentityClient(observed), PermissionClient(observed)
    for (plane_user,) in rows:
        counts['total'] += 1
        plane_user = _uuid(plane_user)
        if not plane_user:
            counts['invalid_legacy_subject'] += 1
            continue
        legacy = await identity.resolve(plane_user, fresh=True)
        if not legacy:
            if observed.status == 404:
                counts['legacy_unresolved'] += 1
            else:
                counts['reader_error'] += 1
                counts['internal_error'] += 1  # The legacy bridge could not be resolved.
            continue
        counts['compared'] += 1
        person = await identity.person(legacy.user_id, fresh=True)
        if not person:
            if observed.explicit_inactive:
                counts['inactive'] += 1
            else:
                counts['reader_error'] += 1
                counts['reader_' + observed.reason] += 1
            continue
        if person.plane_user_id != plane_user or person.generation != legacy.generation:
            counts['mismatch_link'] += 1
            continue
        if await permissions.snapshot(legacy.user_id) is None:
            counts['reader_error'] += 1
            counts['permissions_' + observed.reason] += 1
            continue
        counts['match'] += 1
    counts['nothing_compared'] = int(counts['compared'] == 0)
    return counts


def _passed(counts):
    return (counts['compared'] > 0 and counts['match'] == counts['compared'] == counts['total']
            and all(counts[key] == 0 for key in ('mismatch_link', 'inactive', 'reader_error',
                                                  'legacy_unresolved', 'invalid_legacy_subject', 'internal_error')))


def main():
    logging.getLogger('httpx').disabled = True
    logging.getLogger('httpcore').disabled = True
    try:
        settings = get_settings()
        if not settings.database_url.startswith('sqlite:///') or not settings.oiksys_bff_url or not settings.oiksys_bff_token:
            raise ValueError('missing configuration')
        path = settings.database_url.removeprefix('sqlite:///')
        async def run():
            async with httpx.AsyncClient(base_url=settings.oiksys_bff_url,
                    headers={'Authorization': 'Bearer ' + settings.oiksys_bff_token}, trust_env=False) as http:
                return await compare(path, http)
        counts = asyncio.run(run())
        print(json.dumps(counts, sort_keys=True))
        return int(not _passed(counts))
    except Exception:
        counts = _counts()
        counts.update(reader_error=1, internal_error=1, nothing_compared=1)
        print(json.dumps(counts, sort_keys=True))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
