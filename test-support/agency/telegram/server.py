"""Private Bot API on the Docker bridge. The forwarded page has no API routes."""
import json
import re
import sqlite3
import ssl
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, unquote, urlsplit

import bot
import views
from bot import BOT, DATA, GROUP, PEOPLE, S, Refused, get, put, transaction

INBOX = bot.Inbox()
API_HOST = "telegram.tejado.test:18500"


def api(path, args):
    match = re.fullmatch(r"/bot([^/]+)/([^/]+)", path)
    if not match:
        raise Refused(404, "Not Found")
    token, method = unquote(match[1]), match[2].lower()
    with transaction() as db:
        bot.authenticate(db, token)
        fault = get(db, "fault") if get(db, "method") == method else ""
        seconds = int(get(db, "seconds") or 0)
    if fault == "slow":
        time.sleep(seconds)
    if fault == "rate":
        raise Refused(429, f"Too Many Requests: retry after {seconds}", parameters=dict(retry_after=seconds))
    if fault == "fail":
        raise Refused(500, "Internal Server Error")
    if fault == "echo":
        raise Refused(500, f"Request failed at https://{API_HOST}{path}")
    if method == "getupdates":
        return INBOX.poll(token, args)
    with transaction() as db:
        bot.authenticate(db, token)
        if method == "getme":
            return dict(**BOT, can_join_groups=True, can_read_all_group_messages=True, supports_inline_queries=False)
        if method != "sendmessage":
            raise Refused(404, "Not Found")
        try:
            chat = bot.number(args["chat_id"])
        except (ValueError, KeyError):
            raise Refused(400, "Bad Request: chat not found") from None
        try:
            sent = bot.post(db, BOT, chat, args.get("text", ""), args.get("parse_mode"))
        except ValueError:
            raise Refused(400, "Bad Request: can't parse entities") from None
        if get(db, "fault") == "drop":
            put(db, "fault", "")
            return None  # The transaction commits before the connection closes.
        return sent


def fields(source):
    pairs = parse_qsl(source, keep_blank_values=True, max_num_fields=48, errors="strict")
    if len(dict(pairs)) != len(pairs):
        raise ValueError
    return dict(pairs)


def phone(db, path, query, payload, origin):
    writing = payload is not None
    if writing and origin != get(db, "origin"):
        return 403, ""
    if path == "/admin":
        return 200, views.admin(db, bot.issue(db) if writing else None)
    if path.lower() not in ("/", "/" + BOT["username"].lower()):
        return 404, ""
    start = query.get("start", "")
    if "start" in query and not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", start):
        raise ValueError
    key = query.get("as")
    if not writing and (not key or not get(db, "created")):
        return 200, views.choose(db, start)
    user = PEOPLE[key]
    group = query.get("group") == "1"
    chat = GROUP["id"] if group else user["id"]
    if not writing:
        if query.get("messages"):
            return 200, views.bubbles(db, chat, user)
        return 200, views.phone(db, key, group, start)
    if not get(db, "created"):
        raise ValueError
    target = "/?as=" + key + ("&group=1" if group else "")
    match query.get("do"):
        case "block" | "unblock" if not group:
            bot.block(db, user, query["do"] == "block")
            if start:
                target += "&start=" + start
        case "add" if group and not bot.started(db, chat):
            bot.post(db, user, chat)
        case "start" if start and not group:
            bot.post(db, user, chat, "/start " + start)
        case "send":
            bot.post(db, user, chat, payload["text"])
        case _:
            raise ValueError
    return 303, target


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *_):
        pass  # The Bot API path itself contains the credential.

    def answer(self, status, body, mime="text/html; charset=utf-8"):
        self.send_response(status)
        if status == 303:
            self.send_header("Location", body)
            body = ""
        if isinstance(body, dict):
            body, mime = json.dumps(body), "application/json"
        if isinstance(body, str):
            body = body.encode()
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def serve(self, private):
        url = urlsplit(self.path)
        query = fields(url.query)
        payload = None
        if self.command == "POST":
            size = int(self.headers.get("Content-Length", 0))
            if self.headers.get("Transfer-Encoding") or not 0 <= size <= 131072:
                raise ValueError
            source = self.rfile.read(size).decode()
            payload = json.loads(source) if source and self.headers.get_content_type() == "application/json" else fields(source)
            if not isinstance(payload, dict):
                raise ValueError
        if private:
            if self.headers.get("Host") != API_HOST:
                raise Refused(403, "Forbidden")
            if url.path == "/health":
                return self.answer(200, {"ok": True})
            result = api(url.path, {**query, **(payload or {})})
            if result is None:
                self.close_connection = True
                return
            return self.answer(200, dict(ok=True, result=result))
        if url.path in views.ASSETS:
            mime, data = views.ASSETS[url.path]
            return self.answer(200, data, mime)
        with transaction() as db:
            status, body = phone(db, url.path, query, payload, self.headers.get("Origin"))
        if status == 303:
            INBOX.wake()
        self.answer(status, body)

    def do_GET(self):
        private = self.server.server_port == 18500
        try:
            self.serve(private)
            return
        except Refused as error:
            status, body = error.status, error.body
        except (ValueError, KeyError, TypeError, RecursionError):
            status, body = 400, Refused(400, "Bad Request").body
        except sqlite3.Error:
            status, body = 500, Refused(500, "Internal Server Error").body
        if not private:
            body = views.page(f'<main class="pick">{S["problem"]}<a class="exit" href="/">{S["pick"]}</a></main>')
        self.answer(status, body)

    do_POST = do_GET


class Server(ThreadingHTTPServer):
    request_queue_size = 32

    def handle_error(self, *_):
        # No request dump on broken connections, even in the lab.
        pass


if __name__ == "__main__":
    page = Server(("127.0.0.1", 28500), Handler)
    service = Server(("172.17.0.1", 18500), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(DATA / "server.crt", DATA / "server.key")
    service.socket = context.wrap_socket(service.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=page.serve_forever, daemon=True).start()
    service.serve_forever()
