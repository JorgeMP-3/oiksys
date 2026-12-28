#!/usr/bin/env python3
"""Browsers that go away before the answer must not leave other people without theirs. Only on a disposable lab.

Usage, as root: cancel.py [SECONDS] [BROWSERS]
"""
from http.client import HTTPException, HTTPSConnection
import json
from pathlib import Path
import random
import socket
import ssl
import sys
from threading import Thread
import time

seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 60
browsers = int(sys.argv[2]) if len(sys.argv) > 2 else 4
LIMIT, GIVE_UP = 5, 60
config = json.loads(Path("/var/lib/oiksys/settings.json").read_text())
assert config["LAB"] == "1"
host, _, port = config["LOGIN"].partition(":")
PATH = "/api/v3/flows/executor/company-login/?query="
context = ssl.create_default_context()
if not port:
    context.load_verify_locations("/var/lib/oiksys/caddy/caddy/pki/authorities/local/root.crt")
end = time.monotonic() + seconds
cancelled, answers, waits = [], [], []


class Lab(HTTPSConnection):
    def connect(self):
        # The proxy of a Tailscale lab listens without TLS on the host.
        sock = socket.create_connection(("127.0.0.1", int(port or 443)), timeout=self.timeout)
        self.sock = sock if port else context.wrap_socket(sock, server_hostname=host)


def ask(patience):
    """Return the status, or None when the browser went away first."""
    connection = Lab(host, timeout=GIVE_UP)
    try:
        connection.connect()
        connection.request("GET", PATH, headers={"Host": config["LOGIN"], "Accept": "application/json"})
        connection.sock.settimeout(patience)
        return connection.getresponse().status
    except TimeoutError:
        return None
    finally:
        connection.close()


def leave():
    # An answer takes about 0.4 s, so they go away at any point of it.
    while time.monotonic() < end:
        try:
            if ask(random.uniform(0.002, 0.4)) is None:
                cancelled.append(1)
        except (OSError, HTTPException):
            pass
        time.sleep(0.15)


def person():
    started = time.monotonic()
    try:
        status = ask(GIVE_UP)
    except (OSError, HTTPException) as error:
        status = type(error).__name__
    answers.append(status)
    waits.append(time.monotonic() - started)


# Somebody else arrives every second, whether or not the one before has an answer.
threads = [Thread(target=leave) for _ in range(browsers)]
for thread in threads:
    thread.start()
while time.monotonic() < end:
    threads.append(Thread(target=person))
    threads[-1].start()
    time.sleep(1)
for thread in threads:
    thread.join()

late = sum(wait > LIMIT for wait in waits)
wrong = [answer for answer in answers if answer != 200]
print(f"{len(cancelled)} requests cancelled. {len(waits)} people asked: slowest {max(waits):.1f} s, "
      f"{late} over {LIMIT} s, {len(wrong)} without the page {sorted(set(map(str, wrong)))}")
assert len(cancelled) > seconds, "Too few cancelled requests to prove anything"
assert not late and not wrong, "Somebody was left without the sign-in page"
