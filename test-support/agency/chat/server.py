"""Two listeners in the lab. Only the page and OAuth are forwarded to the browser."""
import json
import sqlite3
import ssl
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

import oauth
import views
from chat import ACTIONS, DATA, PEOPLE, call, put, setting, tool, transaction

VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26")


def rpc(db, person, request):
    method = request.get("method")
    params = request.get("params", {})
    reply = dict(jsonrpc="2.0", id=request.get("id"))
    if request.get("jsonrpc") != "2.0" or not isinstance(method, str) or not isinstance(params, dict):
        reply.update(error=dict(code=-32600, message="Invalid request"))
    elif "id" not in request:
        return 202, None
    elif method == "initialize":
        version = params.get("protocolVersion")
        reply.update(result=dict(protocolVersion=version if version in VERSIONS else VERSIONS[0],
                                 serverInfo=dict(name="Canales", version="1.0"), capabilities=dict(tools={})))
    elif method == "ping":
        reply.update(result={})
    elif method == "tools/list":
        reply.update(result=dict(tools=[tool(db, name) for name in ACTIONS]))
    elif method == "tools/call" and isinstance(params.get("name"), str) and params["name"] in ACTIONS:
        if setting(db, "rate"):
            return 429, dict(error="rate_limited")
        name = params["name"]
        data = call(db, person, name, params.get("arguments", {}))
        if name == "slack_send_message" and "error" not in data and setting(db, "drop"):
            put(db, "drop", "")
            return 0, None
        reply.update(result=dict(isError="error" in data, content=[dict(type="text", text=json.dumps(data))]))
    elif method == "tools/call":
        reply.update(error=dict(code=-32602, message="Unknown tool"))
    else:
        reply.update(error=dict(code=-32601, message="Method not found"))
    return 200, reply


def form(data):
    pairs = parse_qsl(data, keep_blank_values=True, max_num_fields=32, errors="strict")
    if len(dict(pairs)) != len(pairs):
        raise ValueError
    return dict(pairs)


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *_):
        pass  # Even a request line can carry an authorization code.

    def answer(self, status, body=None, mime="text/html; charset=utf-8", **headers):
        if not status:
            self.close_connection = True  # The transaction already committed.
            return
        if isinstance(body, dict):
            body, mime = json.dumps(body), "application/json"
        if isinstance(body, str):
            body = body.encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(body or b"")))
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in headers.items():
            self.send_header(key, value)
        self.end_headers()
        if body:
            self.wfile.write(body)

    def mcp(self, body):
        if self.headers.get("Origin") not in (None, "https://mcp.canales.tejado.test:18499"):
            return self.answer(403)
        if self.command != "POST":
            return self.answer(405, Allow="POST")
        if self.headers.get_content_type() != "application/json":
            return self.answer(415)
        if self.headers.get("MCP-Protocol-Version", VERSIONS[0]) not in VERSIONS:
            return self.answer(400)
        auth = self.headers.get("Authorization", "")
        try:
            request = json.loads(body)
        except ValueError:
            return self.answer(400, dict(jsonrpc="2.0", id=None, error=dict(code=-32700, message="Parse error")))
        if not isinstance(request, dict):
            raise ValueError
        with transaction() as db:
            delay = setting(db, "slow") if request.get("method") == "tools/call" else ""
        if delay:
            time.sleep(int(delay))
        with transaction() as db:
            row = db.execute("SELECT person FROM tokens WHERE access=? AND expires>?",
                             (auth[7:] if auth.startswith("Bearer ") else "", time.time())).fetchone()
            if row:
                status, reply = rpc(db, row["person"], request)
        if not row:
            metadata = oauth.MCP.removesuffix("/mcp") + "/.well-known/oauth-protected-resource"
            return self.answer(401, **{"WWW-Authenticate": f'Bearer resource_metadata="{metadata}"'})
        self.answer(status, reply, **({"Retry-After": "30"} if status == 429 else {}))

    def route(self):
        url = urlsplit(self.path)
        path, query = url.path, form(url.query)
        private = self.server.server_port == 18499
        host = self.headers.get("Host", "")
        if private and host not in ("mcp.canales.tejado.test:18499", "canales.tejado.test:18499"):
            return self.answer(403)
        post = self.command == "POST"
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 <= size <= 65536 or self.headers.get("Transfer-Encoding"):
            return self.answer(413)
        body = self.rfile.read(size).decode() if post else ""
        if path == "/mcp" and private and host.startswith("mcp."):
            return self.mcp(body)
        with transaction() as db:
            origin = setting(db, "origin")
            if not post and path in ("/.well-known/oauth-protected-resource",
                                     "/.well-known/oauth-protected-resource/mcp"):
                return 200, dict(resource=oauth.MCP, authorization_servers=[origin])
            if not post and path == "/.well-known/oauth-authorization-server":
                return 200, oauth.metadata(origin)
            if path == oauth.TOKEN and post and not host.startswith("mcp."):
                return oauth.token(db, form(body), self.headers.get("Authorization"))
            if private:
                return 404, None
            if post and path == "/consent" and self.headers.get("Origin", origin) == origin:
                return 303, None, "text/plain", {"Location": oauth.consent(db, form(body))}
            if not post:
                if path == oauth.AUTHORIZE:
                    return 200, views.choose(oauth.authorize(db, query))
                if path == "/style.css":
                    return 200, views.CSS, "text/css"
                if path in views.FACES:
                    return 200, views.FACES[path], "image/png"
                if path == "/":
                    if query.get("as") in PEOPLE:
                        return views.conversation(db, query["as"], query.get("channel"))
                    return 200, views.choose()
        return 404, None

    def do_GET(self):
        try:
            result = self.route()
            if result:
                self.answer(*result[:3], **(result[3] if len(result) > 3 else {}))
        except sqlite3.Error:
            self.answer(503)
        except (ValueError, KeyError, RecursionError):
            self.answer(400, views.page(views.S["invalid"]))

    do_POST = do_GET


class Server(ThreadingHTTPServer):
    request_queue_size = 32

    def handle_error(self, *_):
        # A browser closing a connection is ordinary. Never dump a request.
        pass


if __name__ == "__main__":
    page = Server(("127.0.0.1", 28499), Handler)
    api = Server(("172.17.0.1", 18499), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(DATA / "server.crt", DATA / "server.key")
    api.socket = context.wrap_socket(api.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=page.serve_forever, daemon=True).start()
    api.serve_forever()
