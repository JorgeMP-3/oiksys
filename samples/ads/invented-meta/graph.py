"""Loopback-only subset of Meta Graph for a disposable database. No authentication."""

import json
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qsl, urlsplit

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
                impressions="500", clicks="25",
                spend="9.99" if corrected else f"{number}.{index:02}",
                actions=[dict(action_type="lead", value="7" if corrected else str(number))],
            ))
    return rows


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
            status, result = self.server.fixture.request(method, resource, fields)
        except (KeyError, ValueError, TypeError):
            status, result = 400, {"error": {"code": 100, "message": "Invalid fixture request"}}
        payload = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.server.fixture.cut:
            self.server.fixture.cut = False
            self.close_connection = True
            payload = payload[:len(payload) // 2]
        self.wfile.write(payload)


class Fixture:
    def __init__(self):
        self.ads = {}
        self.reports = {}
        self.writes = []
        self.mode = "complete"
        self.interrupt = ""
        self.cut = False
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
                if mode not in ("complete", "gap", "corrected") or interrupt not in ("", "create", "status"):
                    raise ValueError
                self.mode, self.interrupt = mode, interrupt
            return 200, dict(mode=self.mode, writes=self.writes, reports=len(self.reports))

        if method == "POST":
            if path == ACCOUNT + "/insights":
                window = json.loads(fields["time_range"])
                report = str(800 + len(self.reports))
                self.reports[report] = insights(window["since"], date.fromisoformat(window["until"]), self.mode)
                print("Report", report, window, len(self.reports[report]), flush=True)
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


def server(port=8090):
    httpd = HTTPServer(("127.0.0.1", port), Graph)
    httpd.fixture = Fixture()
    return httpd


if __name__ == "__main__":
    server().serve_forever()
