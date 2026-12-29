#!/usr/bin/env python3
"""Browsers that go away before the answer, or never finish asking, must not leave other people without theirs.

Only on a disposable lab.

Usage, as root: cancel.py [SECONDS] [BROWSERS]
                cancel.py --night   report slow answers, require every page and a healthy login worker
"""
from contextlib import suppress
from http.client import HTTPException, HTTPSConnection
import json
import os
from pathlib import Path
import random
import socket
import ssl
import subprocess
import sys
from threading import Thread
import time

night = sys.argv[1:] == ["--night"]
seconds = float(sys.argv[1]) if len(sys.argv) > 1 and not night else 60
browsers = int(sys.argv[2]) if len(sys.argv) > 2 else 4
LIMIT, GIVE_UP, HALVES = 5, 60, 10
config = json.loads(Path("/var/lib/oiksys/settings.json").read_text())
assert config["LAB"] == "1"
host, _, port = config["LOGIN"].partition(":")
PATH = "/api/v3/flows/executor/company-login/?query="
context = ssl.create_default_context()
if not port:
    context.load_verify_locations("/var/lib/oiksys/caddy/caddy/pki/authorities/local/root.crt")
since = f"{time.time():.6f}"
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


def half():
    """Send a request whose body never ends, as a phone that loses its signal."""
    connection = Lab(host, timeout=GIVE_UP)
    connection.connect()
    connection.sock.sendall(f"POST {PATH} HTTP/1.1\r\nHost: {config['LOGIN']}\r\nContent-Type: application/json\r\n"
                            "Content-Length: 1000000\r\n\r\n{".encode())
    return connection


def waiting(connection):
    """Tell whether nobody has answered it or closed it."""
    connection.sock.settimeout(0.1)
    try:
        connection.sock.recv(1)
    except TimeoutError:
        return True
    except OSError:
        pass
    return False


halves = [half() for _ in range(HALVES)]
# Somebody else arrives every second, whether or not the one before has an answer.
threads = [Thread(target=leave) for _ in range(browsers)]
for thread in threads:
    thread.start()
while time.monotonic() < end:
    threads.append(Thread(target=person))
    threads[-1].start()
    for connection in halves:
        # Caddy 2.11.9 closes a body that stops arriving for a minute. One that goes on slowly is worse.
        with suppress(OSError):
            connection.sock.sendall(b" ")
    time.sleep(1)
held = sum(waiting(connection) for connection in halves)
for thread in threads:
    thread.join()
for connection in halves:
    connection.close()

late = sum(wait > LIMIT for wait in waits)
wrong = [answer for answer in answers if answer != 200]
print(f"{len(cancelled)} requests cancelled, {held} never finished. {len(waits)} people asked: slowest {max(waits):.1f} s, "
      f"{late} over {LIMIT} s, {len(wrong)} without the page {sorted(set(map(str, wrong)))}")
if night:
    # Inspect only this minute. Both streams belong to the service and must stay out of the report.
    logs = subprocess.check_output(["docker", "logs", "--since", since, "oiksys-login-1"], stderr=subprocess.STDOUT)
    timeouts, aborts = logs.count(b"WORKER TIMEOUT"), logs.count(b"SIGABRT")
    load = os.getloadavg()[0]
    print(f"Login worker: {timeouts} WORKER TIMEOUT, {aborts} SIGABRT, load {load:.2f}")
    if load > 32 and late:
        print("Repeat sign-ins when idle")
    assert not timeouts and not aborts, "A login worker stopped"
    assert answers and not wrong, "Somebody was left without the sign-in page"
else:
    assert len(cancelled) > seconds, "Too few cancelled requests to prove anything"
    assert held == HALVES, "The unfinished requests did not last, so they prove nothing"
    assert not late and not wrong, "Somebody was left without the sign-in page"
