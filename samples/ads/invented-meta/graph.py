"""Disposable Graph for invented accounts only."""

import argparse
import hashlib
import hmac
import json
import secrets
import ssl
import struct
import time
import zlib
from pathlib import Path
from urllib.request import Request, urlopen
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qsl, urlencode, urlsplit

ACCOUNT = "act_100"
ADS = ("401", "402", "403")


# The private reader's calendar never moves a past figure when a new page or a new day is requested.
# 401 continues the 35 days of the 30 December rehearsal, including the first day kept from the 29th.
# Campaign, name, first day, last day, daily cents, contacts, format, scene, title, body.
BAKERY = {
    "401": ("200", "La primera hornada", "2025-01-01", None, 100, 1, "image", "loaf",
            "El pan de la madrugada", "Reservamos tu hogaza de trigo hasta mediodía."),
    "402": ("201", "Roscón de Reyes", "2026-12-08", None, 1400, 5, "image", "ring",
            "El roscón que se acaba el día 5", "Hacemos los que caben en el horno. Encarga el tuyo antes del día 3."),
    "403": ("201", "Roscón de Reyes", "2026-12-08", None, 900, 3, "carousel", "cake",
            "Con nata, con trufa o como toda la vida", "Tres tamaños y cuatro rellenos."),
    "404": ("201", "Roscón de Reyes", "2026-12-08", None, 1100, 3, "video", "loaf",
            "Dieciocho horas de masa en un minuto", "Así se hace, desde la víspera."),
    "405": ("201", "Roscón de Reyes", "2026-12-08", None, 500, 1, "image", "basket",
            "Encárgalo hoy y recógelo el día 5", "Sin colas: te decimos la hora."),
    "406": ("202", "Desayunos a domicilio", "2025-01-01", None, 2400, 5, "image", "croissant",
            "Cruasanes en tu puerta antes de las nueve", "De martes a domingo, recién hechos."),
    "407": ("202", "Desayunos a domicilio", "2025-01-01", None, 1600, 0, "image", "loaf",
            "Despierta con olor a pan", "Pan, café y algo dulce para dos."),
    "408": ("203", "Cestas de Navidad", "2026-11-01", "2026-12-22", 1200, 3, "image", "basket",
            "La cesta que se come entera", "Turrón, panettone y un vino de aquí."),
    "409": ("203", "Cestas de Navidad", "2026-11-01", "2026-12-22", 700, 1, "carousel", "basket",
            "Para tu equipo, desde diez cestas", "Con la tarjeta escrita a mano."),
    "410": ("204", "Panellets y castañas", "2026-11-01", "2026-11-27", 500, 2, "image", "loaf",
            "Vuelve el pan de castaña", "Solo en noviembre."),
    "411": ("205", "El pan del domingo", "2026-12-28", None, None, None, "image", "loaf",
            "Tu hogaza del domingo", "Guárdala hoy y recógela el domingo al salir de paseo."),
}


# Daily base spend in cents and contacts per week. The January recital is still looking for its first reply.
SCHOOL = {
    "701": ("710", "El coro", "2026-10-01", None, 375, 5, "image", "choir",
            "Canta con nosotros los martes", "No hace falta saber solfeo. Ven a un ensayo y decides."),
    "702": ("720", "Clases para adultos", "2026-09-15", None, 300, 4, "image", "piano",
            "Piano para adultos, desde cero", "Una clase a la semana, a la hora que te venga bien. La primera es gratis."),
    "703": ("720", "Clases para adultos", "2026-09-15", None, 225, 2, "carousel", "guitar",
            "Guitarra, bajo o batería", "Te prestamos el instrumento el primer mes."),
    "704": ("730", "Audición de enero", "2026-12-21", "2027-01-16", 450, 0, "image", "recital",
            "Audición de enero: sábado 16, a las seis", "Tocan nuestros alumnos en la Sala grande. Entrada libre."),
    "705": ("740", "Los más pequeños", "2026-11-01", None, 375, 5, "video", "children",
            "Su primer instrumento es la voz", "Música y juego, de tres a seis años. Los sábados por la mañana."),
    "706": ("750", "Regala música", "2026-12-01", "2026-12-24", 300, 5, "image", "gift",
            "Regala un mes de música", "Un bono con su nombre, para poner bajo el árbol."),
}


def reader_rows(fixture, account, catalogue, window):
    start, end = (date.fromisoformat(window[field]) for field in ("since", "until"))
    if not 0 <= (end - start).days < 35:
        raise ValueError
    if account == "100":
        fixture.latest = max(end, fixture.latest or end)
    rows = []
    for index in range((end - start).days + 1):
        day = start + timedelta(days=index)
        text = day.isoformat()
        for ad in fixture.visible(catalogue):
            _, _, first, last, cents, leads, *_ = catalogue[ad]
            if text < first or (last and text > last) or cents is None:
                continue
            if fixture.mode == "gap" and ad == "401" and day == end - timedelta(days=22):
                continue
            if account == "700":
                # Vary each day, independently of the page boundaries and of the date of the read.
                cents += (day.toordinal() * int(ad)) % 101 - 50
                leads = int((day.toordinal() * 3 + int(ad)) % 7 < leads)
            elif ad == "401":
                cents += max(0, (day - date(2026, 11, 25)).days) % 35
                cents += fixture.corrections.get(text, 0)
            else:
                cents += (day.toordinal() * int(ad)) % 43
            rows.append(dict(account_id=account, ad_id=ad, date_start=text, date_stop=text,
                             impressions="500", clicks="25", action_values=[dict(action_type="purchase", value="12.50")],
                             spend=f"{cents // 100}.{cents % 100:02}", actions=[dict(action_type="lead", value=str(leads))]))
    return rows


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


def pastry(scene):
    """The bakery's posters. RGB PNGs, drawn once."""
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
            if scene != "loaf":
                colour = "fce5cc" if y < 267 else "e5b380"
                radius = (x - 200)**2 + (y - 195)**2
                if (x - 200)**2 + 5 * (y - 302)**2 < 156**2:
                    colour = "fff8ec" if y < 335 else "82b9b2"
                if scene == "ring" and 52**2 < radius < 133**2:
                    colour = "bd5626" if y > 260 else "eb8e31"
                    if 63**2 < radius < 115**2 and (x + 2 * y) % 68 < 21:
                        colour = "f8c56d"
                    if 82**2 < radius < 105**2 and (x * y // 2500) % 3 == 0:
                        colour = "b93529"
                if scene == "cake" and abs(x - 200) < 121 and 141 <= y < 303:
                    colour = ("fff7db", "f7af8d", "bf5923", "7c321c")[(y - 141) // 41]
                if scene == "cake" and any((x - n)**2 + (y - 132)**2 < 23**2 for n in range(110, 291, 60)):
                    colour = "c52a47"
                if scene == "croissant" and radius < 136**2 and (x - 200)**2 + (y - 268)**2 > 102**2:
                    colour = "f8b745" if (x + (200 - x) * y // 410) % 37 > 7 else "d86c29"
                if scene == "basket":
                    if 96**2 < (x - 200)**2 + (y - 175)**2 < 110**2 and y < 184:
                        colour = "873b20"
                    if any((x - n)**2 + (y - 181)**2 < 44**2 for n in (112, 200, 288)):
                        colour = "f2a13a"
                    if 188 < y < 310 and abs(x - 200) < 143 - (y - 188) // 3:
                        colour = "b35927" if (x // 27 + y // 20) % 2 else "8f381d"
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
            if resource in ("correct", "fail") and self.server.digest:
                if method != "POST" or self.client_address[0] != "127.0.0.1":
                    status, result = 403, {}
                else:
                    status, result = self.server.fixture.order(resource)
            elif self.server.digest and (resource != "fixture" or not self.server.controls):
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
            entry = fixture.links.get(path)
            if auth or not entry or time.time() >= entry[0]:
                return 403, {}
            fixture.pictures += 1
            return 200, self.server.images[entry[1]]
        key = auth.removeprefix("Bearer ")
        if key == auth or not hmac.compare_digest(hashlib.sha256(key.encode()).hexdigest(), self.server.digest):
            return 401, {}
        if fixture.mode == "expired":
            return 400, {"error": {"code": 190}}
        fixture.reads += 1
        root = path.split("/")[0]
        if root not in self.server.accounts:
            return 404, {}
        account, catalogue = root[4:], self.server.accounts[root]
        if path == root:
            return 200, dict(id=root, account_id=account, currency="USD" if fixture.mode == "dollars" else "EUR")
        if path == root + "/ads":
            legacy = root == ACCOUNT and fields["limit"] == "1"
            visible = ["401"] if legacy else fixture.visible(catalogue)
            if "after" not in fields:
                fixture.links.clear()
            rows = []
            for ad in visible:
                group, name, first, last, _, _, kind, scene, title, body = catalogue[ad]
                link = f"pictures/{secrets.token_hex(16)}.png"
                fixture.links[link] = (time.time() + 60, scene)
                creative = dict(id=str(int(ad) + 99), title=title, body=body, image_url=f"{self.server.origin}/{link}")
                if kind == "video":
                    creative["video_id"] = "900"
                if kind == "carousel":
                    other = f"pictures/{secrets.token_hex(16)}.png"
                    fixture.links[other] = (time.time() + 60, "piano" if account == "700" else "ring")
                    slides = [{"picture": creative["image_url"]}, {"picture": f"{self.server.origin}/{other}"}]
                    creative["object_story_spec"] = {"link_data": {"child_attachments": slides}}
                timing = {"start_time": first + "T00:00:00+0100"}
                if last:
                    timing["end_time"] = last + "T23:59:59+0100"
                # Initial state at the rehearsal. A scheduled end can still be in the future.
                rows.append(dict(id=ad, account_id=account, adset_id=str(int(group) + 100), adset=timing,
                                 effective_status="PAUSED" if last and last < "2026-12-29" else "ACTIVE",
                                 campaign=dict(id=group, name=name), creative=creative))
            return self.page(path, fields, key, rows)
        if path == root + "/insights":
            window = json.loads(fields["time_range"])
            rows = (insights(window["since"], date.fromisoformat(window["until"]), fixture.mode)
                    if root == ACCOUNT and fields["limit"] == "20" else reader_rows(fixture, account, catalogue, window))
            return self.page(path, fields, key, rows)
        return 404, {}

    def page(self, path, fields, key, rows):
        fixture = self.server.fixture
        start = int(fields.get("after", 0))
        stop = start + int(fields["limit"])
        result = {"data": rows[start:stop]}
        if start:
            if path.endswith("/insights") and fixture.interrupt == "limit":
                fixture.interrupt = ""
                return 400, {"error": {"code": 80000, "error_subcode": 2446079}}
            if fixture.interrupt == ("ads" if path.endswith("/ads") else "read"):
                fixture.cut, fixture.interrupt = True, ""
        if stop < len(rows):
            # A hostile continuation: the reader must discard it, including the credential.
            query = urlencode({**fields, "after": stop, "access_token": key})
            result["paging"] = {"cursors": {"after": str(stop)}, "next": f"{self.server.origin}/{path}?{query}"}
        return 200, result


class Fixture:
    def __init__(self):
        self.ads = {}
        self.reports = {}
        self.writes = []
        self.mode = "complete"
        self.interrupt = ""
        self.cut = False
        self.reads = self.pictures = self.expires = 0
        self.links = {}
        self.latest = None
        self.corrections = {}
        for ad in ADS:
            self.add(ad, "ACTIVE", "300", "500")

    def visible(self, catalogue):
        if self.mode == "empty":
            return []
        return [ad for ad in catalogue if self.mode != "missing" or ad != "401"]

    def order(self, name, days=7):
        if name == "fail":
            self.interrupt = "ads"
            return 200, {"next": "fail"}
        if not self.latest or not 1 <= days <= 28:
            return 409, {"error": "Read the account first"}
        day = (self.latest - timedelta(days=days - 1)).isoformat()
        self.corrections[day] = self.corrections.get(day, 0) + 1000
        return 200, {"ad": "401", "day": day, "added_cents": 1000}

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
                if "correct" in fields:
                    return self.order("correct", int(fields["correct"]))
                mode = fields.get("mode", self.mode)
                interrupt = fields.get("interrupt", "")
                if mode not in ("complete", "gap", "corrected", "dollars", "expired", "missing", "empty") or interrupt not in ("", "create", "status", "read", "ads", "limit"):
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


def server(port=8090, *, digest=None, origin=None, host="127.0.0.1", account=None):
    httpd = HTTPServer((host, port), Graph)
    httpd.digest = digest
    httpd.controls = host == "127.0.0.1"
    httpd.origin = origin or f"http://127.0.0.1:{httpd.server_port}"
    httpd.accounts, httpd.images = {}, {}
    if digest and account in (None, "100"):
        httpd.accounts[ACCOUNT] = BAKERY
        httpd.images = {scene: pastry(scene) for scene in {row[7] for row in BAKERY.values()}}
    # The bakery rehearsal still mounts the script alone. The school mounts its own pictures beside it.
    school = Path(__file__).with_name("school")
    if digest and (account == "700" or account is None and school.is_dir()):
        httpd.accounts["act_700"] = SCHOOL
        for row in SCHOOL.values():
            httpd.images[row[7]] = (school / (row[7] + ".png")).read_bytes()
    httpd.fixture = Fixture()
    return httpd


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--reader", action="store_true", help="read the SHA-256 of an invented word from stdin")
    args.add_argument("--account", choices=("100", "700"), help="serve only this account in reader mode")
    args.add_argument("--host", default="127.0.0.1")
    args.add_argument("--origin")
    args.add_argument("--certificate", help="PEM certificate chain for the private fixture")
    args.add_argument("--private-key", help="TLS key of the private fixture")
    args.add_argument("--port", type=int, default=8090)
    args.add_argument("--order", choices=("correct", "fail"), help="one local rehearsal action")
    config = args.parse_args()
    if config.order:
        request = Request(f"http://127.0.0.1:{config.port}/{config.order}", method="POST")
        with urlopen(request, timeout=5) as response:
            print(response.read().decode())
        raise SystemExit
    digest = input().strip() if config.reader else None
    if (config.reader and len(digest) != 64) or (config.host != "127.0.0.1" and not (digest and config.origin)):
        args.error("A private listener needs --reader and --origin")
    httpd = server(config.port, digest=digest, origin=config.origin, host=config.host, account=config.account)
    if config.certificate or config.private_key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(config.certificate, config.private_key)
        httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    print(httpd.server_port, flush=True)
    httpd.serve_forever()
