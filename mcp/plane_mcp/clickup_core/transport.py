"""Small HTTP boundary: no credentials in errors, redirects, or download requests."""
from __future__ import annotations

import json
import http.client
import time
import copy
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


class ImportFailure(Exception):
    def __init__(self, code, status=None):
        self.code, self.status = code, status
        super().__init__(code)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def token_file(path):
    p = Path(path)
    if p.is_symlink() or p.stat().st_mode & 0o077:
        raise ImportFailure('token_permissions')
    value = p.read_text().strip()
    if not value or '\n' in value or '\r' in value:
        raise ImportFailure('invalid_token')
    return value


def origin(url):
    p = urllib.parse.urlsplit(url)
    if p.scheme not in ('http', 'https') or not p.hostname or p.username or p.password:
        raise ImportFailure('invalid_origin')
    return p.scheme, p.hostname, p.port or (443 if p.scheme == 'https' else 80)


class HTTP:
    def __init__(self, base, token='', *, source=False, interval=None,
                 opener=None, sleep=time.sleep, now=time.time):
        self.base = base.rstrip('/')
        self.origin = origin(base)
        if source and self.base != 'https://api.clickup.com/api/v2':
            raise ImportFailure('clickup_origin')
        self.source, self.token = source, token
        self.interval = interval if interval is not None else (0.65 if source else 1.05)
        self.sleep, self.now = sleep, now
        self.last = None
        self.opener = opener or urllib.request.build_opener(NoRedirect())
        self.metrics = {'requests': 0, 'network_seconds': 0.0, 'throttle_wait_seconds': 0.0,
                        'by_route': {}, 'observed_limit_per_minute': None}

    def request(self, method, path, data=None, query=None, *, accept=(200, 201, 204)):
        if self.source and method != 'GET':
            raise ImportFailure('clickup_read_only')
        if not path.startswith('/') or path.startswith('//') or '..' in path.split('/'):
            raise ImportFailure('invalid_api_path')
        url = self.base + path
        if origin(url) != self.origin:
            raise ImportFailure('cross_origin')
        if query:
            url += '?' + urllib.parse.urlencode(query, doseq=True)
        headers = {'Accept': 'application/json'}
        if self.token:
            headers['Authorization' if self.source else 'X-API-Key'] = self.token
        raw = None if data is None else json.dumps(data).encode()
        if raw is not None:
            headers['Content-Type'] = 'application/json'
        for attempt in range(6):
            if self.last is not None:
                self.sleep(max(0, self.interval - (self.now() - self.last)))
            self.last = self.now()
            route = ('task_comments' if path.endswith('/comment') else
                     'task_replies' if path.endswith('/reply') else
                     'task_detail' if path.startswith('/task/') else
                     'task_pages' if path.startswith('/list/') and path.endswith('/task') else
                     'changed_tasks' if path.startswith('/team/') and path.endswith('/task') else
                     'discovery' if self.source else 'plane_api')
            self.metrics['requests'] += 1
            self.metrics['by_route'][route] = self.metrics['by_route'].get(route, 0) + 1
            started = time.monotonic()
            try:
                response = self.opener.open(urllib.request.Request(url, raw, headers, method=method), timeout=90)
            except urllib.error.HTTPError as exc:
                response = exc
            except (OSError, ValueError):
                # Never retry an ambiguous write. Reconcile external IDs on next run.
                raise ImportFailure('http_transport') from None
            with response:
                status = response.code
                self.metrics['network_seconds'] += time.monotonic() - started
                try:
                    self.metrics['observed_limit_per_minute'] = int(response.headers['X-RateLimit-Limit'])
                except (KeyError, TypeError, ValueError):
                    pass
                if status == 429:
                    if attempt == 5:
                        raise ImportFailure('rate_limit', status)
                    try:
                        wait = max(float(response.headers.get('Retry-After', 0)),
                                   float(response.headers.get('X-RateLimit-Reset', 0)) - self.now(), 2 ** attempt)
                    except ValueError:
                        wait = 2 ** attempt
                    self.metrics['throttle_wait_seconds'] += max(0, wait)
                    self.sleep(max(0, wait))
                    continue
                if status not in accept:
                    # Do not echo server bodies, URLs, task names, or tokens.
                    raise ImportFailure('http_status', status)
                body = response.read()
                if not body:
                    return {}
                try:
                    return json.loads(body)
                except (ValueError, UnicodeError):
                    raise ImportFailure('invalid_json') from None

    def get(self, path, **query):
        return self.request('GET', path, query=query)


class CachedSourceHTTP(HTTP):
    """One process-wide source boundary per credential; never cache OAuth decisions.

    The lock covers throttling, retries and cache misses, so concurrent MCP calls
    and imports share the same <100/minute budget. Cache is bounded and volatile.
    """
    def __init__(self, token, *, ttl=30, **kwargs):
        super().__init__('https://api.clickup.com/api/v2', token, source=True, **kwargs)
        self.ttl, self.cache, self.lock = ttl, {}, threading.Lock()

    def request(self, method, path, data=None, query=None, *, accept=(200, 201, 204), use_cache=True):
        if method != 'GET':
            raise ImportFailure('clickup_read_only')
        key = (path, json.dumps(query or {}, sort_keys=True))
        with self.lock:
            cached = self.cache.get(key)
            if use_cache and cached and self.now() - cached[0] < self.ttl:
                return copy.deepcopy(cached[1])
            result = super().request(method, path, data, query, accept=accept)
            if len(self.cache) >= 256:
                self.cache.pop(next(iter(self.cache)))
            self.cache[key] = (self.now(), copy.deepcopy(result))
            return result


class FreshSourceHTTP:
    """Import snapshots must reread the source before consuming confirmation."""
    source = True

    def __init__(self, shared):
        self.shared = shared

    @property
    def token(self):
        return self.shared.token

    def request(self, method, path, data=None, query=None, *, accept=(200, 201, 204)):
        return self.shared.request(method, path, data, query, accept=accept, use_cache=False)

    def get(self, path, **query):
        return self.request('GET', path, query=query)


def plane_attachment_limit(base_url, fallback=5242880, *, http_factory=HTTP):
    """Public instance configuration needs no API key; older instances may omit it."""
    try:
        value = http_factory(base_url.rstrip('/').removesuffix('/v1')).get('/instances/')
        limit = value.get('config', {}).get('file_size_limit')
        if isinstance(limit, (int, float)) and not isinstance(limit, bool) and 0 < limit == int(limit):
            return int(limit), 'instance'
    except (ImportFailure, ValueError, TypeError, AttributeError, OverflowError):
        pass
    return fallback, 'parameter'


class Files:
    """Opaque transfers only; no API headers and validate every redirect."""
    def __init__(self, storage_origins=(), max_bytes=100 * 1024 * 1024, opener=None, *, storage_base_url=None):
        self.storage = {origin(u) for u in storage_origins}
        self.storage_base = urllib.parse.urlsplit(storage_base_url) if storage_base_url else None
        if self.storage_base:
            if self.storage_base.path not in ('', '/') or self.storage_base.query or self.storage_base.fragment:
                raise ImportFailure('invalid_storage_base_url')
            if origin(storage_base_url) not in self.storage:
                raise ImportFailure('storage_origin')
        self.max_bytes = max_bytes
        self.opener = opener or urllib.request.build_opener(NoRedirect())

    @staticmethod
    def download_allowed(url):
        scheme, host, port = origin(url)
        return scheme == 'https' and port == 443 and (
            host == 'attachments.clickup.com' or host.endswith('.attachments.clickup.com')
            or host.endswith('.clickup-attachments.com')
            or host == 't123.clickup.com' or host.endswith('.amazonaws.com'))

    def download(self, url, target, *, expected_mime=None):
        for _ in range(6):
            if not self.download_allowed(url):
                raise ImportFailure('attachment_origin')
            try:
                response = self.opener.open(urllib.request.Request(url, method='GET'), timeout=90)
            except urllib.error.HTTPError as exc:
                response = exc
            except (OSError, ValueError):
                raise ImportFailure('download_transport') from None
            with response:
                if response.code in (301, 302, 303, 307, 308):
                    url = urllib.parse.urljoin(url, response.headers.get('Location', ''))
                    continue
                if response.code != 200:
                    raise ImportFailure('download_status', response.code)
                length = response.headers.get('Content-Length')
                if length is None:
                    raise ImportFailure('attachment_length_missing')
                try:
                    length = int(length)
                    if length < 0:
                        raise ValueError()
                except (ValueError, TypeError):
                    raise ImportFailure('attachment_length_invalid') from None
                if length > self.max_bytes:
                    raise ImportFailure('attachment_too_large')
                mime = response.headers.get('Content-Type', '').split(';', 1)[0].strip().casefold()
                if expected_mime and mime != expected_mime.split(';', 1)[0].strip().casefold():
                    raise ImportFailure('attachment_type_mismatch')
                size = 0
                while True:
                    try:
                        chunk = response.read(1024 * 1024)
                    except (OSError, http.client.IncompleteRead):
                        raise ImportFailure('attachment_length_mismatch') from None
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > self.max_bytes:
                        raise ImportFailure('attachment_too_large')
                    target.write(chunk)
                if size != length:
                    raise ImportFailure('attachment_length_mismatch')
                target.seek(0)
                return size
        raise ImportFailure('download_redirects')

    def upload(self, upload_data, stream, size, mime):
        import uuid
        url = upload_data['url']
        if origin(url) not in self.storage:
            raise ImportFailure('storage_origin')
        if self.storage_base:
            parsed = urllib.parse.urlsplit(url)
            url = urllib.parse.urlunsplit(parsed._replace(scheme=self.storage_base.scheme,
                netloc=self.storage_base.netloc))
        boundary = 'clickup-' + uuid.uuid4().hex
        # Spool on disk, avoiding a second full-size in-memory copy.
        import tempfile
        with tempfile.TemporaryFile() as body:
            for key, value in upload_data['fields'].items():
                if any(c in str(key) + str(value) for c in ('\r', '\n', '"')):
                    raise ImportFailure('invalid_upload_fields')
                body.write(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
            body.write(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="attachment"\r\nContent-Type: {mime}\r\n\r\n'.encode())
            import shutil
            stream.seek(0)
            shutil.copyfileobj(stream, body)
            body.write(f'\r\n--{boundary}--\r\n'.encode())
            length = body.tell()
            body.seek(0)
            req = urllib.request.Request(url, body, {'Content-Type': f'multipart/form-data; boundary={boundary}', 'Content-Length': str(length)}, method='POST')
            try:
                with self.opener.open(req, timeout=180) as response:
                    if response.code not in (200, 201, 204):
                        raise ImportFailure('upload_status', response.code)
            except urllib.error.HTTPError as exc:
                raise ImportFailure('upload_status', exc.code) from None
            except OSError:
                raise ImportFailure('upload_transport') from None
