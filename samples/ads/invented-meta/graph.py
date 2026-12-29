"""Disposable Graph. The optional company reader serves only the invented account."""

import argparse
import hashlib
import hmac
import json
import secrets
import ssl
import struct
import time
import zlib
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qsl, urlencode, urlsplit

ACCOUNT = "act_100"
ADS = ("401", "402", "403")


def insights(since, until, mode):
    """One EUR row per ad and day. The oldest of 35 days has index zero."""
    rows = []
    for index in range(35):
        day = (until - timedelta(days=34 - index)).isoformat()
        if day < since or (mode == "gap" and index == 12):
            continue
        for number, ad in enumerate(ADS, 1):
            corrected = mode == "corrected" and index == 5 and ad == "402"
            rows.append(dict(
                account_id="100", ad_id=ad, date_start=day, date_stop=day,
                impressions="500", clicks="25", action_values=[dict(action_type="purchase", value="12.50")],
                spend="9.99" if corrected else f"{number}.{index:02}",
                actions=[dict(action_type="lead", value="7" if corrected else str(number))],
            ))
    return rows


def loaf():
    """A round loaf on a board in the morning. RGB PNG, drawn once."""
    def chunk(name, body):
        return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))

    pixels = bytearray()
    for y in range(400):
        pixels.append(0)
        for x in range(400):
            colour = "f9e3be" if y < 267 else "e5b380"
            if (x - 201)**2 + (y - 184)**2 < 147**2:
                colour = "f7b041"
            if 53 < x < 348 and 279 < y < 300:
                colour = "783818"
            if 65 < x < 334 and 300 <= y < 309:
                colour = "b56130"
            if (x - 200)**2 + 1.26 * (y - 249)**2 < 126**2 and y < 280:
                colour = "ba5626" if y > 235 else "dd732a"
                if (x - 200)**2 + 1.5 * (y - 234)**2 < 112**2 and y < 219:
                    colour = "ef9240"
                if any((x - n + .52 * (y - 186))**2 + .09 * (y - 186)**2 < 105 for n in (152, 200, 248)):
                    colour = "ffe7a4"
            pixels.extend(bytes.fromhex(colour))
    header = struct.pack(">2I5B", 400, 400, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b"")


class Graph(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Never log query strings, headers or raw bodies.

    def do_GET(self):
        self.respond("GET")

    def do_POST(self):
        self.respond("POST")

    def respond(self, method):
        url = urlsplit(self.path)
        path = url.path.strip("/").split("/")
        if path[0].startswith("v") and path[0][1:].replace(".", "").isdigit():
            path.pop(0)
        resource = "/".join(path)
        fields = dict(parse_qsl(url.query))
        if method == "POST":
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            fields.update(parse_qsl(body.decode()))
        try:
            if self.server.digest and (resource != "fixture" or not self.server.controls):
                status, result = self.reader(method, resource, fields)
            else:
                status, result = self.server.fixture.request(method, resource, fields)
        except (KeyError, ValueError, TypeError):
            status, result = 400, {"error": {"code": 100, "message": "Invalid fixture request"}}
        picture = isinstance(result, bytes)
        payload = result if picture else json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "image/png" if picture else "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.server.fixture.cut:
            self.server.fixture.cut = False
            self.close_connection = True
            payload = payload[:len(payload) // 2]
        self.wfile.write(payload)


    def reader(self, method, path, fields):
        fixture = self.server.fixture
        auth = self.headers.get("Authorization", "")
        if method != "GET" or "access_token" in fields:
            return 403, {}
        if path.startswith("pictures/"):
            if auth or path != fixture.picture or time.time() >= fixture.expires:
                return 403, {}
            fixture.pictures += 1
            return 200, self.server.image
        key = auth.removeprefix("Bearer ")
        if key == auth or not hmac.compare_digest(hashlib.sha256(key.encode()).hexdigest(), self.server.digest):
            return 401, {}
        if fixture.mode == "expired":
            return 400, {"error": {"code": 190}}
        fixture.reads += 1
        if path == ACCOUNT:
            return 200, dict(id=ACCOUNT, account_id="100", currency="USD" if fixture.mode == "dollars" else "EUR")
        if path == ACCOUNT + "/ads":
            fixture.picture = f"pictures/{secrets.token_hex(16)}.png"
            fixture.expires = time.time() + 60
            creative = dict(id="500", title="El pan de la madrugada", body="Reservamos tu hogaza de trigo hasta mediodía.",
                            image_url=f"{self.server.origin}/{fixture.picture}")
            return 200, {"data": [{**fixture.ads["401"], "campaign": dict(id="200", name="La primera hornada"), "creative": creative}]}
        if path == ACCOUNT + "/insights":
            window = json.loads(fields["time_range"])
            rows = insights(window["since"], date.fromisoformat(window["until"]), fixture.mode)
            start = int(fields.get("after", 0))
            stop = start + int(fields["limit"])
            result = {"data": rows[start:stop]}
            if start and fixture.interrupt == "read":
                fixture.cut, fixture.interrupt = True, ""
            if stop < len(rows):
                # A hostile continuation: the reader must discard it, including the credential.
                query = urlencode({**fields, "after": stop, "access_token": key})
                result["paging"] = {"cursors": {"after": str(stop)}, "next": f"{self.server.origin}/{path}?{query}"}
            return 200, result
        return 404, {}


class Fixture:
    def __init__(self):
        self.ads = {}
        self.reports = {}
        self.writes = []
        self.mode = "complete"
        self.interrupt = ""
        self.cut = False
        self.reads = self.pictures = self.expires = 0
        self.picture = None
        for ad in ADS:
            self.add(ad, "ACTIVE", "300", "500")

    def add(self, ad, status, adset, creative):
        self.ads[ad] = dict(
            id=ad, name=f"Sample {ad}", account_id="100", campaign_id="200",
            adset_id=adset, creative={"id": creative}, metadata={"type": "ad"},
            status=status, effective_status=status,
        )

    def record(self, action, ad):
        self.cut = self.interrupt == action
        if self.cut:
            self.interrupt = ""
        row = self.ads[ad]
        self.writes.append(dict(
            action=action, ad=ad, status=row["status"], adset=row["adset_id"],
            creative=row["creative"]["id"], cut=self.cut,
        ))

    def request(self, method, path, fields):
        if path == "fixture":
            if method == "POST":
                mode = fields.get("mode", self.mode)
                interrupt = fields.get("interrupt", "")
                if mode not in ("complete", "gap", "corrected", "dollars", "expired") or interrupt not in ("", "create", "status", "read"):
                    raise ValueError
                self.mode, self.interrupt = mode, interrupt
            return 200, dict(mode=self.mode, writes=self.writes, reports=len(self.reports), reads=self.reads, pictures=self.pictures)

        if method == "POST":
            if path == ACCOUNT + "/insights":
                window = json.loads(fields["time_range"])
                report = str(800 + len(self.reports))
                self.reports[report] = insights(window["since"], date.fromisoformat(window["until"]), self.mode)
                return 200, {"report_run_id": report}
            if path in self.ads and fields["status"] in ("PAUSED", "ACTIVE"):
                self.ads[path].update(status=fields["status"], effective_status=fields["status"])
                self.record("status", path)
                return 200, {"success": True}
            if path == ACCOUNT + "/ads":
                ad = str(401 + len(self.ads))
                self.add(ad, fields["status"], fields["adset_id"], json.loads(fields["creative"])["creative_id"])
                self.ads[ad]["name"] = fields["name"]
                self.record("create", ad)
                return 200, {"id": ad}
        elif path == ACCOUNT:
            return 200, dict(id=ACCOUNT, currency="EUR", timezone_name="UTC")
        elif path == ACCOUNT + "/campaigns":
            return 200, {"data": [dict(id="200", account_id="100", name="Sample campaign")]}
        elif path in ("300/ads", ACCOUNT + "/ads"):
            return 200, {"data": list(self.ads.values())}
        elif path in self.ads:
            return 200, self.ads[path]
        elif not path and "ids" in fields:
            return 200, {ad: self.ads[ad] for ad in fields["ids"].split(",")}
        elif path in self.reports:
            return 200, dict(id=path, async_status="Job Completed", async_percent_completion=100)
        elif path.endswith("/insights") and path.split("/")[0] in self.reports:
            return 200, {"data": self.reports[path.split("/")[0]]}
        return 404, {"error": {"code": 100, "message": "Unknown fixture resource"}}


def server(port=8090, *, digest=None, origin=None, host="127.0.0.1"):
    httpd = HTTPServer((host, port), Graph)
    httpd.digest = digest
    httpd.controls = host == "127.0.0.1"
    httpd.origin = origin or f"http://127.0.0.1:{httpd.server_port}"
    httpd.image = loaf() if digest else None
    httpd.fixture = Fixture()
    return httpd


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--reader", action="store_true", help="read the SHA-256 of an invented word from stdin")
    args.add_argument("--host", default="127.0.0.1")
    args.add_argument("--origin")
    args.add_argument("--certificate", help="PEM certificate chain for the private fixture")
    args.add_argument("--private-key", help="TLS key of the private fixture")
    args.add_argument("--port", type=int, default=8090)
    config = args.parse_args()
    digest = input().strip() if config.reader else None
    if (config.reader and len(digest) != 64) or (config.host != "127.0.0.1" and not (digest and config.origin)):
        args.error("A private listener needs --reader and --origin")
    httpd = server(config.port, digest=digest, origin=config.origin, host=config.host)
    if config.certificate or config.private_key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(config.certificate, config.private_key)
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    print(httpd.server_port, flush=True)
    httpd.serve_forever()
