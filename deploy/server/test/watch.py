#!/usr/bin/env python3
"""The notice when the server falls, with an invented company and a stand-in for Healthchecks that writes down each call.

It needs neither root, nor Docker, nor the network: `python3 deploy/server/test/watch.py`.
"""
import argparse
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
import fcntl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import StringIO
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SERVER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER))
sys.dont_write_bytecode = True
import watch

KEY = "hcw_" + "k" * 32
FIRST, SECOND = (f"00000000-0000-4000-8000-00000000000{n}" for n in (1, 2))
SERVICES = ("postgres", "login", "portal", "proxy")
GIGABYTE = 1024 ** 3
# Made once: each one reads all the certificates of the system.
OPENER = watch.request.build_opener(watch.Straight)


class Place(BaseHTTPRequestHandler):
    """What this needs of Healthchecks: its API to make checks, and its calls."""
    # Each answer in one piece. In several, each call waits 40 ms.
    wbufsize = -1

    def do_GET(self):
        self.answer()

    def do_POST(self):
        self.answer()

    def answer(self):
        place = self.server.place
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        if place.redirect:
            self.send_response(302)
            self.send_header("Location", place.redirect)
            self.end_headers()
            return
        code, value = 200, "OK"
        if self.path.startswith("/api/"):
            place.keys.append(self.headers.get("X-Api-Key"))
            if self.headers.get("X-Api-Key") != KEY:
                code, value = 401, {"error": "wrong api key"}
            elif self.path == "/api/v3/channels/":
                value = {"channels": place.channels}
            else:
                spec = json.loads(body)
                place.checks[spec["slug"]] = spec
                value = {"ping_url": f"{place.address}/ping/secret-{spec['slug']}"}
        elif place.down:
            code = 503
        elif place.ignores:
            value = "OK (rate limited)"
        else:
            place.calls.append((self.path.split("/")[2], not self.path.endswith("/fail"), body))
            place.agents.add(self.headers["User-Agent"])
        self.send_response(code)
        self.end_headers()
        self.wfile.write((value if isinstance(value, str) else json.dumps(value)).encode())

    def log_message(self, *_):
        pass


class Watch(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work = Path(work.name)
        self.state = self.work / "oiksys"
        self.state.mkdir()
        self.settings(LAB="1")
        self.owner(FIRST)
        for name in ("units", "copies", "seen"):
            (self.work / name).mkdir()
        self.place = SimpleNamespace(calls=[], checks={}, keys=[], agents=set(), redirect=None, down=False, ignores=False,
                                     channels=[{"id": "mail-1", "kind": "email"}, {"id": "phone", "kind": "sms"}])
        server = ThreadingHTTPServer(("127.0.0.1", 0), Place)
        server.place = self.place
        self.place.address = f"http://127.0.0.1:{server.server_address[1]}"
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

        self.minutes, self.up, self.free = 0, set(SERVICES), 100 * GIGABYTE
        self.answers = lambda: None
        self.docker = True
        self.owner_reads, self.heard = "UP", 0
        self.start = datetime.now(timezone.utc).replace(microsecond=0)
        self.host = watch.Host(self.state, SERVER.parents[1], self.work / "lock", lambda: self.answers())
        for target, name, value in (
                (watch, "FOLDER", self.work / "watch"), (watch, "SEEN", self.work / "seen"),
                (watch, "UNITS", self.work / "units"), (watch, "RETRY", ()), (watch, "TRIAL", 0),
                (watch, "uptime", lambda: self.minutes * 60),
                (watch.time, "time", lambda: self.start.timestamp() + self.minutes * 60),
                (watch.shutil, "disk_usage", lambda _: SimpleNamespace(free=self.free)),
                (watch.nightly, "FOLDER", self.work / "copies"), (watch.getpass, "getpass", lambda _: self.key),
                (watch.sys.stdin, "isatty", lambda: True), (watch.request, "build_opener", lambda _: OPENER)):
            change = patch.object(target, name, value)
            change.start()
            self.addCleanup(change.stop)
        self.key = KEY
        self.systemctl = []
        change = patch.object(watch.subprocess, "run", self.command)
        change.start()
        self.addCleanup(change.stop)

    def settings(self, **values):
        (self.state / "settings.json").write_text(json.dumps(values))

    def owner(self, *ids):
        """Who owns the company that is in this server now."""
        (self.state / "secrets").mkdir(exist_ok=True)
        (self.state / "secrets/owners").write_text(json.dumps(ids))

    def starts(self):
        """What a start of the company says."""
        with redirect_stderr(StringIO()) as said:
            watch.after_start(self.state, self.host.release)
        return said.getvalue()

    def command(self, command, **_):
        if command[0] == "systemctl":
            self.systemctl.append(command[1:])
            code = 0
            if command[1] == "start":
                with redirect_stdout(StringIO()):
                    code = 1 if self.refuses(watch.run, self.host) else 0
            return subprocess.CompletedProcess(command, code)
        if not self.docker:
            raise subprocess.TimeoutExpired(command, 20)
        lines = [f"oiksys-{name}-1 Up 2 hours ({'healthy' if name in self.up else 'unhealthy'})" for name in SERVICES]
        return subprocess.CompletedProcess(command, 0, "\n".join(lines), "")

    def refuses(self, action, *args):
        try:
            action(*args)
        except SystemExit as end:
            return str(end.code)

    def order(self, *words):
        parser = argparse.ArgumentParser()
        watch.arguments(parser.add_subparsers(dest="action"))
        output = StringIO()
        with redirect_stdout(output):
            said = self.refuses(watch.main, self.host, parser.parse_args(["watch", *words]))
        return output.getvalue() + (said or "")

    def ready(self):
        self.assertIn("127.0.0.1 escribe al dueño", self.order("set", self.place.address))
        self.id = watch.read(watch.FOLDER, "settings.json")["id"]
        self.owner_reads, self.heard = "UP", self.minutes
        self.place.calls.clear()

    def after(self, minutes, name="works"):
        """What the timer says of one of the three while so many minutes go by, and at which one it first says no."""
        said, first = [], None
        for _ in range(0, minutes, 2):
            self.minutes += 2
            self.place.calls.clear()
            self.order("run")
            for slug, well, text in self.place.calls:
                if slug == f"secret-oiksys-{self.id}-{name}":
                    said.append(well)
                    self.text = text
                    if not well and first is None:
                        first = len(said) * 2
        return said, first

    # The owner hears

    def test_what_is_wrong_is_told_after_five_minutes_and_that_it_is_back_at_once(self):
        self.ready()
        for broken, text in ((lambda: self.up.discard("postgres"), "la base de datos no contesta"),
                             (lambda: self.up.discard("login"), "no se puede iniciar sesión"),
                             (lambda: self.up.discard("portal"), "el portal no contesta"),
                             (lambda: self.up.discard("proxy"), "el portal no contesta"),
                             (lambda: setattr(self, "docker", False), "Docker no contesta"),
                             (lambda: setattr(self, "answers", lambda: 1 / 0), "no contesta bien")):
            with self.subTest(text):
                broken()
                said, first = self.after(10)
                self.assertEqual(said, [True, True, True, False, False])
                self.assertIn(text, " ".join(self.text.split()))
                # The first look is up to two minutes after the fall, and five minutes later come three more.
                self.assertEqual(first, 8)
                self.up, self.docker, self.answers = set(SERVICES), True, lambda: None
                self.assertEqual(self.after(2)[0], [True])
                # Another one within the hour would not be the first.
                self.after(62)

    def test_a_full_disk_is_a_fall_though_everything_answers(self):
        self.ready()
        self.free = 0
        self.assertEqual(self.after(10)[1], 8)
        self.assertIn("nadie puede iniciar sesión", " ".join(self.text.split()))
        self.assertIn("No reinicies el servidor", self.text)
        self.free = GIGABYTE
        self.assertEqual(self.after(2)[0], [True])
        self.assertEqual(self.after(2, "disk")[0], [False], "there is little left, and people can enter")

    def test_what_the_installer_closes_on_purpose_is_not_told_until_half_an_hour(self):
        self.ready()
        with open(self.host.lock, "w") as installer:
            fcntl.flock(installer, fcntl.LOCK_EX)
            self.up.discard("portal")
            self.assertEqual(self.after(30)[1], None)
            self.assertIn("no contesta desde hace poco", " ".join(self.text.split()))
            self.assertEqual(self.after(4)[1], 2)
            self.assertIn("media hora", self.text)

    # What comes and goes

    def mails(self, minutes, state):
        """The mails about the company that so many minutes bring, and at which one. `state` says how the server is at each
        look: "well", "broken", "closed" by the installer, or "off"."""
        sent = []
        for minute in range(2, minutes + 1, 2):
            self.minutes += 2
            now = state(minute)
            if self.owner_reads == "UP" and self.minutes - self.heard >= 10:
                self.owner_reads = "DOWN"
                sent.append(("DOWN", minute))
            if now == "off":
                self.restart(0)
                continue
            self.up = set(SERVICES) if now == "well" else {"postgres", "login", "proxy"}
            self.place.calls.clear()
            with open(self.host.lock, "w") as installer:
                if now == "closed":
                    fcntl.flock(installer, fcntl.LOCK_EX)
                self.order("run")
            for slug, well, text in self.place.calls:
                if slug.endswith("-works"):
                    self.heard, self.text, word = self.minutes, text, "UP" if well else "DOWN"
                    if word != self.owner_reads:
                        self.owner_reads = word
                        sent.append((word, minute))
        return sent

    def test_what_comes_and_goes_is_told_once_and_that_it_is_back_when_it_lasts(self):
        for name, state in (("the portal, six minutes down and two up", lambda minute: "broken" if minute % 8 else "well"),
                            ("a server that restarts and never opens", lambda minute: "broken" if minute % 6 else "off"),
                            ("a server that restarts and opens each time", lambda minute: "off" if minute % 8 else "well")):
            with self.subTest(name):
                self.ready()
                (self.word, first), *more = self.mails(120, state)
                self.assertEqual((self.word, more), ("DOWN", []))
                self.assertTrue(18 <= first <= 30, first)
                self.assertIn("una y otra vez", " ".join(self.text.split()))
                (self.word, back), *more = self.mails(120, lambda _: "well")
                self.assertEqual((self.word, more), ("UP", []))
                self.assertTrue(14 <= back <= 18, back)

    def test_a_restart_an_update_and_a_copy_within_an_hour_bring_no_mail(self):
        self.ready()
        hour = {**dict.fromkeys((2, 4, 6), "off"), **dict.fromkeys((8, 10), "broken"),
                **dict.fromkeys((20, 22, 24, 26), "closed"), 28: "broken", **dict.fromkeys((40, 42), "closed"), 44: "broken"}
        for _ in range(3):
            self.assertEqual(self.mails(60, lambda minute: hour.get(minute, "well")), [])

    def test_only_the_second_fall_within_an_hour_waits_to_say_that_it_is_back(self):
        self.ready()
        fall = lambda minute: "broken" if minute <= 20 else "well"
        self.assertEqual(self.mails(40, fall), [("DOWN", 8), ("UP", 22)])
        self.assertEqual(self.mails(120, fall), [("DOWN", 8), ("UP", 36)])
        self.assertEqual(self.mails(40, fall), [("DOWN", 8), ("UP", 22)])
        # Longer falls, one after another, are not a mail each.
        self.mails(62, lambda _: "well")
        self.assertEqual(self.mails(180, lambda minute: "broken" if minute % 10 else "well"),
                         [("DOWN", 8), ("UP", 10), ("DOWN", 18)])

    def test_the_restart_that_the_mail_asks_for_is_answered_at_once(self):
        self.ready()
        self.assertEqual(self.mails(40, lambda minute: "well" if minute > 34 else "off" if minute in (28, 30) else "broken"),
                         [("DOWN", 8), ("UP", 36)])

    def test_an_operation_that_was_cut_does_not_keep_the_longer_wait(self):
        self.ready()
        with open(self.host.lock, "w") as installer:
            fcntl.flock(installer, fcntl.LOCK_EX)
            self.up.discard("portal")
            self.after(8)
        self.assertEqual(self.after(10)[1], 8)

    def test_looking_never_holds_back_the_installer(self):
        with open(self.host.lock, "w") as installer:
            self.assertFalse(watch.busy(self.host.lock))
            fcntl.flock(installer, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.assertTrue(watch.busy(self.host.lock))

    def test_a_disk_at_the_edge_writes_once_and_not_all_day(self):
        self.ready()
        self.free = int(2.9 * GIGABYTE)
        said, first = self.after(10, "disk")
        self.assertEqual((said, first), ([False, False], 2))
        self.assertIn("Quedan 2,9 GB", self.text)
        self.free = int(3.1 * GIGABYTE)
        self.assertEqual(self.after(4, "disk")[0], [False, False])
        self.free = int(4.1 * GIGABYTE)
        self.assertEqual(self.after(2, "disk")[0], [True])
        # What an update or a copy takes for some minutes and gives back is not told.
        self.free = 2 * GIGABYTE
        self.assertEqual(self.after(4, "disk")[0], [])
        self.free = 100 * GIGABYTE
        self.assertEqual(self.after(2, "disk")[0], [True])

    def test_room_is_asked_for_before_the_nightly_copy_has_none(self):
        self.ready()
        self.copy(hours=1, size=5 * GIGABYTE)
        needed = 2 * 2 * 5 * GIGABYTE + watch.nightly.MARGIN
        self.free = needed + GIGABYTE
        self.assertEqual(self.after(10, "disk")[1], 2)

    def test_the_room_of_the_copy_that_is_being_made_is_not_missing(self):
        self.ready()
        size = int(1.9 * GIGABYTE)
        ago = lambda hours: (datetime.fromtimestamp(watch.time.time(), timezone.utc) - timedelta(hours=hours)).isoformat()
        self.free = 12 * GIGABYTE
        self.copy(20, size, began=ago(20), ended=ago(19))
        self.assertEqual(self.after(4, "disk")[0], [True, True])
        self.free = int(10.1 * GIGABYTE)
        self.copy(20, size, began=ago(0), ended=None)
        self.assertEqual(self.after(60, "disk")[0], [True] * 30)
        self.free = 12 * GIGABYTE
        self.copy(0, size, began=ago(1), ended=ago(0))
        self.assertEqual(self.after(10, "disk")[0], [True] * 5)
        # A disk that is really short is told, before the copy, meanwhile and after one that was cut.
        self.free = int(10.1 * GIGABYTE)
        self.assertEqual(self.after(10, "disk")[1], 2)
        self.copy(20, size, began=ago(0), ended=None)
        self.assertEqual(self.after(10, "disk")[0], [False] * 5, "the copy does not mend it")
        self.free = 12 * GIGABYTE
        self.assertEqual(self.after(2, "disk")[0], [True])
        self.free = int(2.9 * GIGABYTE)
        self.assertEqual(self.after(10, "disk")[1], 2)
        self.free = 12 * GIGABYTE
        self.after(2, "disk")
        self.free = int(10.1 * GIGABYTE)
        self.copy(20, size, began=ago(7), ended=None)
        self.assertEqual(self.after(10, "disk")[1], 2)

    def copy(self, hours, size=1, owners=(), **night):
        taken = (datetime.fromtimestamp(watch.time.time(), timezone.utc) - timedelta(hours=hours)).isoformat()
        (watch.nightly.FOLDER / "settings.json").write_text(json.dumps({"on": True, "owners": owners}))
        (watch.nightly.FOLDER / "last.json").write_text(json.dumps({"good": {"taken": taken, "bytes": size}, **night}))

    def test_a_copy_is_late_when_status_says_so_and_hides_nothing_else(self):
        self.ready()
        self.assertEqual(self.after(4, "copy")[0], [], "nobody asked for copies")
        self.copy(hours=25)
        self.assertEqual(self.after(2, "copy")[0], [True])
        self.copy(hours=27)
        self.assertEqual(self.after(2, "copy")[0], [False])
        self.assertIn("27 horas", " ".join(self.text.split()))
        self.assertEqual(self.after(2)[0], [True])
        self.up.discard("postgres")
        self.assertEqual(self.after(10)[1], 8)

    def test_a_copy_with_a_date_to_come_is_not_a_good_one(self):
        self.ready()
        self.copy(hours=-48)
        self.assertEqual(self.after(2, "copy")[0], [False])
        self.assertIn("todavía no ha llegado", " ".join(self.text.split()))
        self.copy(hours=0)
        self.assertEqual(self.after(2, "copy")[0], [True])

    def test_copies_asked_for_that_never_come_are_told_too(self):
        self.ready()
        (watch.nightly.FOLDER / "settings.json").write_text('{"on": true}')
        self.assertEqual(self.after(2, "copy")[0], [True])
        self.minutes += 27 * 60
        self.assertEqual(self.after(2, "copy")[0], [False])

    # Restarts

    def restart(self, minutes):
        self.minutes += minutes
        for file in watch.SEEN.iterdir():
            file.unlink()

    def test_a_restart_is_not_told_and_what_came_before_it_does_not_count(self):
        self.ready()
        self.after(4)
        self.up.discard("portal")
        self.after(4)
        self.restart(4)
        self.assertEqual(self.after(4)[0], [True, True])
        self.up.add("portal")
        self.assertEqual(self.after(2)[0], [True])

    def test_after_a_long_silence_nobody_says_that_it_is_back_until_it_is(self):
        self.ready()
        self.after(2)
        self.restart(20)
        self.up.discard("portal")
        self.assertEqual(self.after(4)[0], [])
        self.up.add("portal")
        self.assertEqual(self.after(2)[0], [True])

    def test_a_restart_does_not_say_that_it_is_back_while_it_is_still_broken(self):
        self.ready()
        self.up.discard("postgres")
        self.after(10)
        self.restart(2)
        self.assertEqual(self.after(4)[0], [False, False])

    def test_the_mail_of_a_long_restore_says_not_to_restart(self):
        # The program that calls is moved away. The company was well, had just stopped, or had already fallen.
        for before, minutes, mails in (("well", 2, [("DOWN", 10)]), ("broken", 4, [("DOWN", 10)]), ("broken", 20, [])):
            with self.subTest((before, minutes)):
                self.ready()
                self.mails(minutes, lambda _: before)
                self.place.calls.clear()
                watch.before_restore()
                (_, well, text), = self.place.calls
                self.assertEqual(well, self.owner_reads == "UP", "nobody hears that it is back")
                self.assertIn("No reinicies el servidor", text)
                self.heard = self.minutes
                self.assertEqual(self.mails(14, lambda _: "off"), mails)
                # When its data is back the calls go on, with the company still closed, and one says that it works.
                said = self.mails(80, lambda minute: "closed" if minute < 6 else "well")
                self.assertEqual([word for word, _ in said], ["UP"])
        self.place.down = True
        watch.before_restore()
        self.place.calls.clear()
        with patch.object(watch, "FOLDER", self.work / "another-server"):
            watch.before_restore()
        self.assertEqual(self.place.calls, [], "another server calls nobody")

    # Whoever breaks

    def test_a_call_that_does_not_arrive_is_seen_in_status_without_its_address(self):
        self.ready()
        self.after(2)
        self.assertIn("La última llamada llegó hace 0 min", self.status())
        self.place.down = True
        self.minutes += 2
        said = self.order("run") + self.status()
        self.assertIn("Atención", said)
        self.assertIn("503", said)
        self.assertNotIn("secret", said)
        self.place.down, self.place.ignores = False, True
        self.minutes += 2
        self.assertIn("no ha hecho caso", self.order("run"))
        self.place.ignores = False
        self.after(2)
        self.minutes += 11
        self.assertIn("Mira systemctl status", self.status())

    def test_the_call_leaves_also_when_the_disk_is_full(self):
        self.ready()
        real = Path.replace

        def full(path, target):
            if path.parent == watch.FOLDER:
                raise OSError(28, "No space left on device")
            return real(path, target)

        with patch.object(Path, "replace", full):
            with self.assertRaises(OSError):
                self.after(2)
        self.assertTrue(self.place.calls)
        self.assertEqual(watch.remembered()["looked"], watch.time.time(), "what was seen is not lost")

    def status(self):
        output = StringIO()
        with redirect_stdout(output):
            watch.status(self.state)
        return output.getvalue()

    def test_after_an_update_the_calls_go_on_or_the_command_says_that_they_do_not(self):
        with redirect_stderr(StringIO()) as said:
            watch.after_start(self.state, self.host.release)
        self.assertEqual((said.getvalue(), self.systemctl), ("", []), "nobody asked for it")
        self.ready()
        self.systemctl.clear()
        for down, release, text in ((False, self.host.release, ""), (True, self.host.release, "503"),
                                    (False, self.work, "no sabe llamar")):
            self.place.down = down
            with redirect_stderr(StringIO()) as said:
                watch.after_start(self.state, release)
            self.assertIn(text, said.getvalue())
            self.assertEqual(bool(text), bool(said.getvalue()))
            self.assertNotIn("secret", said.getvalue())
        self.assertIn(["restart", "oiksys-watch.timer"], self.systemctl)
        self.assertEqual(len(self.place.calls), 2)

    # What leaves the server, and where to

    def test_a_restored_company_calls_nobody(self):
        self.ready()
        # A copy carries the installation and nothing else.
        self.assertEqual(sorted(os.listdir(self.state)), ["secrets", "settings.json"])
        with patch.object(watch, "FOLDER", self.work / "another-server"):
            self.assertIn("no se avisa a nadie", self.order("run"))
            watch.after_start(self.state, self.host.release)
            self.assertIn("no se avisa a nadie", self.status())
            self.assertEqual(self.place.calls, [])
            self.order("set", self.place.address)
        self.assertEqual(len(self.place.checks), 6, "each server has its own three")

    def test_another_company_on_the_same_server_calls_nobody_until_it_is_turned_on(self):
        self.ready()
        self.copy(hours=40, size=50 * GIGABYTE, owners=[FIRST])
        self.owner(SECOND)
        self.systemctl.clear()
        self.assertEqual(self.starts(), watch.TEXT["off"] + "\n")
        self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-watch.timer"]])
        for said in (self.status(), self.order("run"), self.order("test")):
            self.assertIn("no se avisa a nadie", said)
        # Neither when it is this one that is restored.
        watch.before_restore()
        self.assertEqual(self.place.calls, [])
        self.assertIn("127.0.0.1 escribe al dueño", self.order("set", self.place.address))
        self.assertEqual(len(self.place.checks), 6, "the three of the first company stay as they were")
        self.assertEqual({slug.split("-")[-1] for slug, _, _ in self.place.calls}, {"works", "disk"}, "it has no copies")
        self.assertTrue(all(well for _, well, _ in self.place.calls), "nor needs the room of those of the first company")

    def test_the_first_company_calls_again_when_it_comes_back(self):
        self.ready()
        self.owner(SECOND)
        self.starts()
        self.owner(FIRST)
        self.assertEqual(self.starts(), "")
        self.assertEqual({slug for slug, _, _ in self.place.calls}, {f"secret-oiksys-{self.id}-{name}" for name in ("works", "disk")})
        self.assertIn(["--quiet", "enable", "oiksys-watch.timer"], self.systemctl)
        self.assertIn("La última llamada llegó hace 0 min", self.status())
        for owners in ([FIRST, SECOND], [SECOND]):
            self.owner(*owners)
            self.assertEqual(self.starts(), "", "a second owner, and then without the first one")

    def test_what_an_earlier_release_turned_on_is_of_the_company_that_is_there(self):
        self.ready()
        file = watch.FOLDER / "settings.json"
        place = json.loads(file.read_text())
        self.assertEqual(place.pop("owners"), [FIRST])
        watch.keep(place)
        self.order("run")
        self.assertEqual(len(self.place.calls), 2, "also before the first start")
        self.assertEqual(self.starts(), "")
        self.assertEqual(json.loads(file.read_text()), {**place, "owners": [FIRST]})
        self.assertEqual(file.stat().st_mode & 0o777, 0o400)
        self.owner(SECOND)
        self.assertIn("no se avisa a nadie", self.starts())

    def test_a_company_that_is_installed_does_not_take_what_an_earlier_release_turned_on(self):
        self.ready()
        place = watch.read(watch.FOLDER, "settings.json")
        del place["owners"]
        watch.keep(place)
        self.owner(SECOND)
        watch.disown()
        for start in ("the first one", "any other"):
            self.systemctl.clear()
            self.assertEqual(self.starts(), watch.TEXT["off"] + "\n", start)
            self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-watch.timer"]], start)
            self.assertIn("no se avisa a nadie", self.order("run"))
        self.assertEqual(self.place.calls, [])
        watch.keep({**place, "owners": [FIRST]})
        watch.disown()
        self.assertEqual(watch.read(watch.FOLDER, "settings.json"), {**place, "owners": [FIRST]})

    def test_without_a_list_of_owners_nothing_is_turned_on_and_what_was_on_goes_on(self):
        self.ready()
        file = watch.FOLDER / "settings.json"
        before = file.read_text()
        for text in ("", "null", "[]", "[1]", "{}", json.dumps([FIRST, None]), json.dumps(FIRST)):
            (self.state / "secrets/owners").write_text(text)
            self.assertEqual(self.starts(), "", text)
            self.assertIn("no se puede leer quién es propietario", self.order("set", self.place.address), text)
            self.assertEqual(file.read_text(), before)
        self.assertEqual(len(self.place.checks), 3)

    def test_a_company_that_lost_its_files_is_told_and_not_taken_for_another(self):
        self.ready()
        (self.state / "secrets/owners").unlink()
        (self.state / "settings.json").unlink()
        self.assertEqual(self.after(10)[1], 8)

    def test_only_fixed_texts_and_two_figures_leave(self):
        self.settings(LAB="1", PORTAL="portal.workshop.test", FIRST_ADMIN="owner@workshop.test")
        self.ready()
        self.copy(hours=30)
        self.free = GIGABYTE
        self.up.clear()
        self.after(10)
        texts = [*watch.TEXT["well"].values(), *watch.TEXT["troubles"].values()]
        for _, _, text in self.place.calls:
            self.assertTrue(text in texts or text in (
                watch.TEXT["troubles"]["disk"].format(free="1,0", needed="3,0"),
                watch.TEXT["troubles"]["copy"].format(hours=30)), text)
        self.assertEqual(self.place.agents, {"OikSys"})
        self.assertNotIn("workshop", json.dumps(self.place.checks))

    def test_a_line_of_what_the_server_says_fits_in_a_phone(self):
        # The mail shows it without folding its lines.
        for text in (*watch.TEXT["well"].values(), *watch.TEXT["troubles"].values(), watch.TEXT["trial"]):
            self.assertLessEqual(max(map(len, text.splitlines())), 40, text)

    def test_the_steps_of_the_mail_do_not_call_a_fall_a_false_alarm(self):
        well, troubles = watch.TEXT["well"], watch.TEXT["troubles"]
        said = {**troubles, "waiting": well["waiting"], "restoring": well["restoring"], "trial": watch.TEXT["trial"]}
        # The steps look for these words, and the mail shows each line apart.
        self.assertIn("todo funciona", well["works"])
        self.assertEqual([name for name, text in said.items() if "todo funciona" in " ".join(text.split())], [])
        self.assertEqual({name for name, text in said.items() if "No reinicies el servidor" in text},
                         {"missing", "full", "restoring", "long", "unsteady"})

    def test_the_page_of_the_owner_has_the_steps_of_the_mail(self):
        page = (SERVER.parents[1] / "docs/fall-notice.md").read_text().replace("**", "")
        for name in ("works", "disk"):
            for step in watch.TEXT["checks"][name]["todo"][3:]:
                self.assertIn(f"> {step}\n", page)

    # Turning it on

    def test_the_place_is_told_by_mail_only_and_only_the_first_speaks_by_its_silence(self):
        self.ready()
        checks = {slug.split("-")[-1]: spec for slug, spec in self.place.checks.items()}
        self.assertEqual({name: (check["timeout"] + check["grace"], check["channels"]) for name, check in checks.items()},
                         {"works": (600, "mail-1"), "disk": (2 * watch.YEAR, "mail-1"), "copy": (2 * watch.YEAR, "mail-1")})
        self.order("set", self.place.address)
        self.assertEqual(len(self.place.checks), 3)
        file = watch.FOLDER / "settings.json"
        self.assertEqual((file.stat().st_mode & 0o777, watch.FOLDER.stat().st_mode & 0o777), (0o400, 0o700))
        self.assertNotIn(KEY, file.read_text())

    def test_turning_it_on_while_nothing_works_says_that_nobody_would_be_told(self):
        self.ready()
        self.after(2)
        self.up.discard("portal")
        self.assertIn("puede que no se avise a nadie", self.order("set", self.place.address))

    def test_what_cannot_work_is_said_and_nothing_is_kept(self):
        for change, text in ((dict(key="x" * 32), "no acepta esa clave"), (dict(key="a b"), "no tiene la forma"),
                             (dict(channels=[]), "ningún correo"), (dict(redirect="http://127.0.0.1:1/"), "302")):
            with self.subTest(text):
                before = self.key, dict(vars(self.place))
                self.key = change.pop("key", KEY)
                vars(self.place).update(change)
                self.assertIn(text, self.order("set", self.place.address))
                self.key = before[0]
                vars(self.place).update(before[1])
        self.assertIn("no contesta como Healthchecks", self.order("set", self.place.address + "/ping/x"))
        for address in ("workshop.example", "ftp://workshop.example", "https://a:b@workshop.example", "https://"):
            self.assertIn("empezando por https", self.order("set", address))
        self.settings(LAB="0")
        self.assertIn("empezando por https", self.order("set", self.place.address))
        self.assertFalse(watch.FOLDER.exists())
        self.assertEqual(self.systemctl, [])

    def test_the_trial_sends_both_mails_and_only_when_all_is_well(self):
        self.ready()
        self.order("test")
        self.assertEqual([well for _, well, _ in self.place.calls], [False, True])
        self.up.discard("portal")
        self.after(10)
        self.place.calls.clear()
        self.assertIn("Ahora no se puede probar", self.order("test"))
        self.assertEqual(self.place.calls, [])

    def test_off_says_that_the_place_will_write(self):
        self.ready()
        self.assertIn("pausa allí ese aviso", self.order("off"))
        self.assertIn(["--quiet", "disable", "--now", "oiksys-watch.timer"], self.systemctl)
        self.assertIn("no se avisa a nadie", self.order("run"))
        self.assertEqual(self.place.calls, [])


if __name__ == "__main__":
    unittest.main()
