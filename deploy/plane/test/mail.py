"""Disposable STARTTLS mailboxes. No messages, codes or credentials on disk."""
import base64
import os
from pathlib import Path
import queue
import re
import secrets
import socketserver
import ssl
import subprocess
import threading

codes = queue.Queue()
addresses = ("owner@example.test", "member@example.test")
password = secrets.token_urlsafe(32)
cert = Path("/run/plane-relay.crt")


class Session(socketserver.StreamRequestHandler):
    def send(self, value):
        self.wfile.write(value + b"\r\n")

    def handle(self):
        self.request.settimeout(20)
        self.send(b"220 relay.example.test")
        tls = auth = False
        recipient = None
        while line := self.rfile.readline(4096):
            verb = line.split()[0].upper()
            if verb == b"EHLO":
                self.send(b"250-relay.example.test")
                self.send(b"250 AUTH PLAIN" if tls else b"250 STARTTLS")
            elif verb == b"STARTTLS" and not tls:
                self.send(b"220 Ready")
                self.request = self.server.context.wrap_socket(self.request, server_side=True)
                self.setup()
                tls = True
            elif verb == b"AUTH" and tls:
                auth = base64.b64decode(line.split()[2]) == b"\0plane@example.test\0" + password.encode()
                self.send(b"235 OK" if auth else b"535 No")
            elif verb == b"QUIT":
                self.send(b"221 Bye")
                return
            elif not auth:
                self.send(b"530 Authenticate first")
            elif verb == b"RCPT":
                recipient = next((address for address in addresses if f"<{address}>".encode() in line), None)
                self.send(b"250 OK" if recipient else b"550 Unknown mailbox")
            elif verb == b"DATA" and recipient:
                self.send(b"354 Ready")
                body = []
                while chunk := self.rfile.readline(65536):
                    if chunk == b".\r\n":
                        break
                    body.append(chunk)
                match = re.search(rb"Subject: Your unique Plane login code is (\d{8})", b"".join(body))
                if match:
                    codes.put((recipient, match[1].decode()))
                self.send(b"250 Delivered")
                recipient = None
            else:
                self.send(b"250 OK")


class MailServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def start(port=587):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    fd = os.memfd_create("ephemeral")
    try:
        key = "/proc/self/fd/" + str(fd)
        subprocess.run(["openssl", "req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
                        "-subj", "/CN=relay.example.test", "-addext", "subjectAltName=DNS:relay.example.test",
                        "-keyout", key, "-out", cert], pass_fds=(fd,), stderr=subprocess.DEVNULL, check=True)
        context.load_cert_chain(cert, key)
    finally:
        os.close(fd)
    server = MailServer(("127.0.0.1", port), Session)
    server.context = context
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
