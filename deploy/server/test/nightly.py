#!/usr/bin/env python3
"""The copy of every night, with the real age and a real SSH server that only offers SFTP, and an invented company.

Run it as root on a machine for tests, with the packages `age` and `openssh-server`. It needs no Docker: the portal
is a stand-in that writes down when it closes and opens.
"""
from contextlib import contextmanager, redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SERVER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER))
sys.dont_write_bytecode = True
import nightly

SECRETS = b"every key of the company " * 40000
FIRST, SECOND = (f"00000000-0000-4000-8000-00000000000{n}" for n in (1, 2))


class Night(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work = Path(work.name)
        self.there = self.work / "other-machine"
        self.there.mkdir()
        self.state = self.work / "oiksys"
        (self.state / "site").mkdir(parents=True)
        (self.state / "settings.json").write_text("{}")
        (self.state / "data").write_bytes(SECRETS)
        (self.state / "secrets").mkdir()
        self.owner(FIRST)
        self.zone("Europe/Madrid")
        (self.work / "units").mkdir()
        self.events = []
        self.running = True
        self.host = SimpleNamespace(state=self.state, release=SERVER.parents[1], lock=self.work / "lock", closed=self.closed,
                                    repair=lambda: self.events.append("repaired"), revision=lambda: "a" * 40,
                                    say=lambda step: None)
        for name, value in dict(FOLDER=self.work / "nightly", UNITS=self.work / "units", REACH=(0,), SEND=(0, 0), BUSY=0,
                                MARGIN=1024 ** 2, is_open=lambda: self.running).items():
            self.change(nightly, name, value)
        self.change(nightly.cold, "pack", lambda root, output: (output.write(SECRETS), output.flush()))
        self.systemctl = []
        real = subprocess.run
        self.change(nightly.subprocess, "run", lambda command, *args, **options: (
            self.systemctl.append(command[1:]) or subprocess.CompletedProcess(command, 0)
            if command[0] == "systemctl" else real(command, *args, **options)))
        self.key = self.work / "owner.txt"
        real(["age-keygen", "-o", self.key], check=True, stderr=subprocess.DEVNULL)
        self.public = re.search("age1[0-9a-z]+", self.key.read_text())[0]
        self.serve()

    def change(self, target, name, value):
        change = patch.object(target, name, value)
        change.start()
        self.addCleanup(change.stop)

    def zone(self, name):
        (self.state / "site/site.json").write_text(json.dumps({"installation": {"timeZone": name}}))

    def owner(self, *ids):
        """Who owns the company that is in this server now."""
        (self.state / "secrets/owners").write_text(json.dumps(ids))

    def starts(self):
        """What a start of the company says."""
        self.systemctl.clear()
        with redirect_stderr(StringIO()) as said:
            nightly.after_start(self.state, self.host.release)
        return said.getvalue()

    def closed(self, write):
        self.assertTrue(self.locked())
        marker = self.state / "maintenance"
        marker.write_text("backup")
        self.events.append("closed")
        try:
            write()
        finally:
            self.events.append("open")
            marker.unlink()

    def locked(self):
        """Whether the run has the lock of the installer now. Another opening of the file cannot share it."""
        with open(self.host.lock, "a") as other:
            try:
                nightly.fcntl.flock(other, nightly.fcntl.LOCK_EX | nightly.fcntl.LOCK_NB)
                return False
            except BlockingIOError:
                return True

    def serve(self):
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            self.port = free.getsockname()[1]
        for name in ("host", "stranger"):
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", self.work / name], check=True)
        self.authorised = self.work / "authorized_keys"
        self.authorised.touch()
        self.start("host")

    def start(self, key):
        self.sshd = self.machine(key, self.port, self.authorised)

    def machine(self, key, port, authorised):
        """Another machine, which only gives SFTP and opens in the folder of the copies."""
        config = self.work / f"sshd_config-{port}"
        config.write_text(f"Port {port}\nListenAddress 127.0.0.1\nHostKey {self.work / key}\nPidFile none\n"
                          f"AuthorizedKeysFile {authorised}\nStrictModes no\nUsePAM no\nPermitRootLogin yes\n"
                          f"PasswordAuthentication no\nPerSourcePenalties no\nSubsystem sftp internal-sftp\n"
                          f"ForceCommand internal-sftp -d {self.there}\n")
        Path("/run/sshd").mkdir(exist_ok=True)
        sshd = subprocess.Popen([shutil.which("sshd") or "/usr/sbin/sshd", "-D", "-f", config], stderr=subprocess.DEVNULL)
        self.addCleanup(lambda: (sshd.kill(), sshd.wait()))
        for _ in range(100):
            with socket.socket() as probe:
                if not probe.connect_ex(("127.0.0.1", port)):
                    return sshd
            time.sleep(0.05)
        self.fail("The SSH server did not start")

    def stop(self):
        self.sshd.kill()
        self.sshd.wait()

    def order(self, *words):
        import argparse
        parser = argparse.ArgumentParser()
        nightly.arguments(parser.add_subparsers(dest="action"))
        output = StringIO()
        try:
            with redirect_stdout(output):
                nightly.main(self.host, parser.parse_args(["nightly", *words]))
            return output.getvalue()
        except SystemExit as end:
            return output.getvalue() + str(end.code or "")

    def choose(self, *more, key=None, at="03:30", fingerprint=None):
        if fingerprint is None:
            fingerprint = nightly.fingerprint((self.work / "host.pub").read_text().split()[1])
        return self.order("set", "root@127.0.0.1", "--port", str(self.port), "--key", key or self.public, "--at", at,
                          "--fingerprint", fingerprint, *more)

    def ready(self):
        self.choose()
        self.authorised.write_text((self.work / "nightly/ssh-key.pub").read_text())
        self.assertIn("Cada noche a las 03:30 (Europe/Madrid)", self.choose())
        self.id = nightly.read("settings.json")["id"]

    def names(self):
        return sorted(os.listdir(self.there / "oiksys"))

    def arrived(self, name):
        """The next copy arrived a minute after the one before, by the clock of the other machine."""
        self.arrivals = getattr(self, "arrivals", 0) + 1
        moment = time.time() - 9000 + 60 * self.arrivals
        os.utime(self.there / "oiksys" / name, (moment, moment))

    def night(self, *date):
        """A whole night on that date, by the clock of this server."""
        before = set(self.names())
        with patch.object(nightly, "now", return_value=nightly.datetime(*date, 3, tzinfo=nightly.timezone.utc)):
            self.assertIn("ha llegado entera", self.order("run"))
        new, = set(self.names()) - before
        self.arrived(new)
        return new

    def fill(self, count):
        """As many good copies as that, of earlier nights."""
        names = [f"oiksys-202612{day:02}T023000Z-{'b' * 12}-{self.id}.tar.gz.age" for day in range(1, count + 1)]
        for name in names:
            (self.there / "oiksys" / name).write_text(name)
            self.arrived(name)
        return names

    def status(self):
        output = StringIO()
        with redirect_stdout(output):
            nightly.status(self.state)
        return output.getvalue()

    def nothing_in_the_clear(self):
        for folder in (self.work / "nightly", self.there):
            for directory, _, files in os.walk(folder):
                for file in files:
                    self.assertNotIn(SECRETS[:25], (Path(directory) / file).read_bytes(), file)

    # What a night does

    def test_the_owner_opens_what_a_night_left_there_and_nobody_else(self):
        self.ready()
        self.assertEqual(self.names(), [])
        self.assertIn("todavía no ha salido ninguna", self.status())
        self.assertIn("La copia ha llegado entera", self.order("run"))
        name, = self.names()
        self.assertRegex(name, rf"^oiksys-\d{{8}}T\d{{6}}Z-a{{12}}-{self.id}\.tar\.gz\.age$")
        opened = subprocess.run(["age", "-d", "-i", self.key, self.there / "oiksys" / name], stdout=subprocess.PIPE, check=True)
        self.assertEqual(opened.stdout, SECRETS)
        other = self.work / "other.txt"
        subprocess.run(["age-keygen", "-o", other], check=True, stderr=subprocess.DEVNULL)
        self.assertNotEqual(subprocess.run(["age", "-d", "-i", other, self.there / "oiksys" / name],
                                           capture_output=True).returncode, 0)
        self.assertEqual(self.events, ["closed", "open"])
        self.nothing_in_the_clear()
        self.assertIn("Última copia buena", self.status())
        self.assertIn(name, self.status())
        self.assertNotIn("no salió", self.status())

    def test_the_fifteenth_takes_away_only_the_oldest(self):
        self.ready()
        earlier = self.fill(14)
        others = ["oiksys-20250101T023000Z-" + "b" * 12 + "-ffffff.tar.gz.age", "a letter.txt", "oiksys-ffffff.part"]
        for name in others:
            (self.there / "oiksys" / name).write_text("of somebody else")
        self.order("run")
        new, = set(self.names()) - {*earlier, *others}
        self.assertEqual(set(self.names()), {*earlier[1:], new, *others})
        time.sleep(1.1)  # the name says the second
        self.order("run")
        self.assertEqual(len(set(self.names()) - set(others)), 14)
        self.assertNotIn(earlier[1], self.names())

    def test_another_company_on_the_same_server_sends_nothing_and_never_deletes_those_of_the_first(self):
        self.ready()
        self.fill(13)
        self.night(2026, 12, 14)
        first = self.names()
        self.owner(SECOND)
        self.events.clear()
        self.assertEqual(self.starts(), nightly.TEXT["off"] + "\n")
        self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-nightly.timer"]])
        for said in (self.status(), self.order("run"), self.order("now")):
            self.assertIn("Ninguna copia sale de este servidor", said)
        self.assertEqual((self.names(), self.events), (first, []), "nor did its portal close")
        # Turned on for the same place, it has a name of its own there, and knows nothing of the last copy of the first.
        self.assertIn("Cada noche a las 03:30", self.choose())
        self.assertIn("todavía no ha salido ninguna copia", self.status())
        for day in range(15, 31):
            self.night(2026, 12, day)
        self.assertEqual([name for name in self.names() if self.id in name], first)
        self.assertEqual(len(self.names()), 28)

    def test_the_first_company_goes_on_with_its_copies_when_it_comes_back(self):
        self.ready()
        names = self.fill(14)
        self.owner(SECOND)
        self.starts()
        self.owner(FIRST)
        self.assertEqual(self.starts(), "")
        self.assertIn(["--quiet", "enable", "--now", "oiksys-nightly.timer"], self.systemctl)
        new = self.night(2026, 12, 15)
        self.assertEqual(self.names(), [*names[1:], new])
        for owners in ([FIRST, SECOND], [SECOND]):
            self.owner(*owners)
            self.assertEqual(self.starts(), "", "a second owner, and then without the first one")

    def test_what_an_earlier_release_turned_on_is_of_the_company_that_is_there(self):
        self.ready()
        place = nightly.read("settings.json")
        self.assertEqual(place.pop("owners"), [FIRST])
        nightly.write("settings.json", place)
        self.night(2026, 12, 1)
        self.assertEqual(self.starts(), "")
        self.assertEqual(nightly.read("settings.json"), {**place, "owners": [FIRST]})
        self.owner(SECOND)
        self.assertIn("Ninguna copia sale", self.starts())

    def test_a_company_that_is_installed_does_not_take_what_an_earlier_release_turned_on(self):
        self.ready()
        names = self.fill(14)
        place = nightly.read("settings.json")
        del place["owners"]
        nightly.write("settings.json", place)
        self.owner(SECOND)
        self.events.clear()
        nightly.disown()
        for start in ("the first one", "any other"):
            self.assertEqual(self.starts(), nightly.TEXT["off"] + "\n", start)
            self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-nightly.timer"]], start)
            self.assertIn("Ninguna copia sale", self.order("run"))
        self.assertEqual((self.names(), self.events), (names, []))
        # What says whose it is stays as it was, and what cannot be read does not stop the installation.
        for text in (json.dumps({**place, "owners": [FIRST]}), "{"):
            nightly.path("settings.json").write_text(text)
            nightly.disown()
            self.assertEqual(nightly.path("settings.json").read_text(), text)

    def test_a_night_that_waits_while_another_company_takes_the_place_of_the_first_sends_nothing(self):
        self.ready()
        own = nightly.read("settings.json")
        names, there, hold = self.fill(14), nightly.there, nightly.hold

        def replaced():
            self.owner(SECOND)
            self.starts()

        def turned_on():
            replaced()
            nightly.write("settings.json", {**own, "id": "bbbbbb", "owners": [SECOND]})
            nightly.write("last.json", {"good": None})

        def waits_for_the_storage(place):
            found = there(place)
            change()
            return found

        def waits_for_the_lock(lock, patience=0):
            change()
            return hold(lock, patience)

        for step in (dict(there=waits_for_the_storage), dict(hold=waits_for_the_lock)):
            for change in (replaced, turned_on):
                with self.subTest(waits=list(step), change=change.__name__):
                    self.owner(FIRST)
                    nightly.write("settings.json", own)
                    self.events.clear()
                    with patch.multiple(nightly, **step):
                        said = self.order("run")
                    self.assertEqual((self.names(), self.events), (names, []))
                    self.assertEqual(said, nightly.TEXT["off"])
                    if change is turned_on:
                        self.assertEqual(nightly.read("last.json"), {"good": None})

    def test_the_installer_is_free_while_it_sends_and_the_name_has_the_version_that_was_copied(self):
        self.ready()
        real, seen = nightly.deliver, []

        def deliver(*args):
            seen.append(self.locked())
            self.host.revision = lambda: "c" * 40
            return real(*args)

        with patch.object(nightly, "deliver", deliver), patch.object(nightly, "encrypt", lambda *args, real=nightly.encrypt: (
                setattr(self.host, "revision", lambda: "c" * 40), real(*args))[1]):
            self.order("run")
        self.assertEqual(seen, [False])
        self.assertIn("a" * 12, self.names()[0])
        with nightly.hold(self.host.lock):
            self.assertIn("Otra operación del instalador", self.order("run"))
        self.assertEqual(self.events, ["closed", "open"])

    def test_nights_with_the_clock_behind_delete_nothing_also_once_it_is_right_until_somebody_mends_it(self):
        self.ready()
        everything = self.fill(14)
        wrong = [self.night(2020, 1, day) for day in range(1, 6)]
        self.assertRegex(self.status(), "(?s)última copia buena.*no se han borrado todas.*ya hay 19. Comprueba la hora de las dos máquinas")
        right = [self.night(2027, 1, day) for day in range(1, 15)]
        self.assertEqual(self.names(), sorted([*everything, *wrong, *right]))
        self.assertIn("ya hay 33", self.status())
        # The owner does what status says: all that arrived before the fourteen new ones. The rest goes on by itself.
        for name in [*everything, *wrong]:
            (self.there / "oiksys" / name).unlink()
        new = self.night(2027, 1, 15)
        self.assertEqual(self.names(), [*right[1:], new])
        self.assertNotIn("no se han borrado todas", self.status())

    def test_nights_with_the_clock_ahead_do_not_push_out_the_ones_that_come_after(self):
        self.ready()
        earlier = self.fill(14)
        # Meanwhile the dates go in order, and the oldest are the right ones to delete.
        ahead = [self.night(2028, 1, day) for day in range(1, 7)]
        self.assertEqual(self.names(), [*earlier[6:], *ahead])
        self.assertIn("Atención: la última copia buena dice ser del 06/01/2028 04:00", self.status())
        self.assertNotRegex(self.status(), "hace -")
        right = [self.night(2027, 1, day) for day in range(1, 13)]
        self.assertEqual(self.names(), sorted([*earlier[6:], *ahead, *right]))
        self.assertIn("ya hay 26", self.status())
        # Also when that date has come, and those names no longer say anything strange by themselves.
        after = self.night(2028, 1, 7)
        self.assertEqual(len(self.names()), 27)
        for name in ahead:
            (self.there / "oiksys" / name).unlink()
        last = self.night(2028, 1, 8)
        self.assertEqual(self.names(), [*right, after, last])

    def test_a_date_that_does_not_fit_is_seen_also_if_the_other_machine_says_no_order(self):
        names = [f"oiksys-202701{day:02}T030000Z-{'b' * 12}-abcdef.tar.gz.age" for day in range(1, 17)]
        self.assertEqual(nightly.surplus(names, "abcdef", names[-1]), names[:2])
        for new in (names[0], names[7]):
            with self.assertRaisesRegex(nightly.Failure, "No se borra ninguna"):
                nightly.surplus(names, "abcdef", new)
        self.assertEqual(nightly.surplus(names[:14], "abcdef", names[0]), [])

    def test_beginning_to_move_to_another_machine_does_not_stop_the_copies_to_this_one(self):
        self.ready()
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
        known = self.work / "known-there"
        known.touch()
        self.machine("stranger", port, known)

        def move():
            return self.order("set", "root@127.0.0.1", "--port", str(port), "--folder", "second", "--key", self.public, "--at", "05:00",
                              "--fingerprint", nightly.fingerprint((self.work / "stranger.pub").read_text().split()[1]))

        self.assertIn("no ha dejado entrar", move())
        self.assertEqual(nightly.read("settings.json")["port"], self.port)
        self.assertIn("ha llegado entera", self.order("run"))
        self.assertEqual(len(self.names()), 1)
        known.write_text((self.work / "nightly/ssh-key.pub").read_text())
        self.assertIn("Cada noche a las 05:00", move())
        self.assertIn("ha llegado entera", self.order("run"))
        self.assertEqual((len(self.names()), len(os.listdir(self.there / "second"))), (1, 1))

    def test_without_the_other_machine_the_portal_does_not_close_and_the_last_good_one_is_still_known(self):
        self.ready()
        self.order("run")
        good = nightly.read("last.json")["good"]
        self.events.clear()
        self.stop()
        self.assertRegex(self.order("run"), "No se ha podido llegar a 127.0.0.1 .*Connection refused")
        self.assertEqual(self.events, [])
        self.assertRegex(self.status(), "La copia del .* no salió. No se ha podido llegar a 127.0.0.1")
        self.assertIn(good["name"], self.status())
        self.assertEqual(nightly.read("last.json")["good"], good)

    def cut_after_closing(self, times):
        """The network goes when the portal has already closed, and comes back after that many attempts."""
        real, failed = nightly.deliver, []

        def deliver(*args):
            if len(failed) < times:
                failed.append(1)
                self.stop()
                try:
                    return real(*args)
                finally:
                    self.start("host")
            return real(*args)
        return patch.object(nightly, "deliver", deliver)

    def test_a_network_that_comes_back_gets_the_copy_through_and_one_that_does_not_deletes_nothing(self):
        self.ready()
        earlier = self.fill(14)
        with self.cut_after_closing(2):
            self.assertIn("ha llegado entera", self.order("run"))
        kept = self.names()
        self.assertEqual(kept[:13], earlier[1:])
        self.events.clear()
        with self.cut_after_closing(9):
            self.assertIn("No se ha podido llegar", self.order("run"))
        self.assertEqual(self.events, ["closed", "open"])
        self.assertEqual(self.names(), kept)
        self.assertIn("no salió", self.status())

    def test_what_does_not_arrive_whole_is_not_a_copy_and_deletes_nothing(self):
        self.ready()
        earlier = self.fill(14)
        real = nightly.sftp

        def damage(place, *orders):
            if any(order.startswith("get ") for order in orders):
                real(place, *orders[:2])
                part = self.there / "oiksys" / f"oiksys-{self.id}.part"
                part.write_bytes(part.read_bytes()[:-1])
                return real(place, orders[2])
            return real(place, *orders)

        with patch.object(nightly, "sftp", damage):
            self.assertIn("no es igual que lo que se envió", self.order("run"))
        self.assertEqual(self.names(), sorted([*earlier, f"oiksys-{self.id}.part"]))
        # The piece that stayed is written over by the next one, and does not add up.
        self.order("run")
        self.assertEqual(len(self.names()), 14)

    def test_a_copy_that_arrived_is_good_also_when_the_oldest_cannot_be_taken_away(self):
        self.ready()
        self.fill(14)
        real = nightly.sftp

        def no_deleting(place, *orders):
            if orders[0].startswith("rm "):
                raise nightly.Failure("rejected", host="127.0.0.1", detail="Permission denied")
            return real(place, *orders)

        with patch.object(nightly, "sftp", no_deleting):
            self.assertIn("ha llegado entera", self.order("run"))
        self.assertEqual(len(self.names()), 15)
        self.assertIn("no se han borrado todas las que sobran", self.status())
        time.sleep(1.1)
        self.order("run")
        self.assertEqual(len(self.names()), 14)
        self.assertNotIn("las que sobran", self.status())

    def test_no_room_or_a_portal_that_somebody_stopped_leaves_it_as_it_was(self):
        self.ready()
        with patch.object(nightly, "MARGIN", 1024 ** 5):
            self.assertRegex(self.order("run"), r"Falta espacio en este servidor: hay \d+ MB libres")
        self.running = False
        self.assertIn("El portal estaba parado", self.order("run"))
        self.running = True
        (self.state / "maintenance").write_text("update")
        self.assertIn("se quedó a medias", self.order("run"))
        self.assertEqual(self.events, [])
        self.assertEqual((self.state / "maintenance").read_text(), "update")

    def test_the_space_is_reckoned_with_the_copy_of_the_night_before(self):
        self.ready()
        raw = nightly.size(self.state)
        disk = SimpleNamespace(f_bavail=nightly.MARGIN + raw, f_frsize=1)
        with patch.object(nightly.os, "statvfs", return_value=disk):
            with self.assertRaises(nightly.Failure):
                nightly.check_space(self.state, None)
            nightly.check_space(self.state, {"bytes": raw // 4})

    def test_a_company_that_fails_while_it_is_closed_opens_and_says_why(self):
        self.ready()
        for error, said in ((nightly.subprocess.CalledProcessError(1, "docker"), "Ha fallado una orden del instalador"),
                            (OSError(28, "No space left on device"), "No space left")):
            def broken(root, output):
                raise error
            with patch.object(nightly.cold, "pack", broken):
                self.assertIn(said, self.order("run"))
            self.assertIn(said, self.status())
            self.assertEqual(self.names(), [])
        self.assertEqual(self.events, ["closed", "open"] * 2)

    def test_another_machine_in_its_place_gets_nothing(self):
        self.ready()
        self.stop()
        self.start("stranger")
        self.assertIn("no ha enseñado la huella de siempre", self.order("run"))
        self.assertEqual((self.names(), self.events), ([], []))

    # A cut

    @contextmanager
    def killed_at(self, point):
        """A run in its own process, stopped at that point, that dies there without a chance to tidy up."""
        ready, waiting = os.pipe()
        pid = os.fork()
        if not pid:
            def stop(*_, **__):
                os.write(waiting, b"x")
                time.sleep(60)
            target, name = point
            setattr(target, name, stop)
            os.dup2(os.open(os.devnull, os.O_WRONLY), 1)
            try:
                nightly.run(self.host)
            finally:
                os._exit(1)
        os.close(waiting)
        self.assertEqual(os.read(ready, 1), b"x", point[1])
        os.close(ready)
        try:
            yield pid
        finally:
            os.kill(pid, signal.SIGKILL)
            os.waitpid(pid, 0)

    def test_killed_at_any_step_nothing_is_left_in_the_clear_and_the_portal_opens_again(self):
        self.ready()
        earlier = self.fill(14)
        full = nightly.cold.pack

        def pack_and_wait(root, output):
            full(root, output)
            nightly.hang()

        nightly.hang = None
        self.addCleanup(lambda: delattr(nightly, "hang"))
        for name, point, interrupted in (("reach", (nightly, "there"), False), ("space", (nightly, "check_space"), False),
                                         ("archive written", (nightly, "hang"), True), ("encrypt", (nightly, "encrypt"), False),
                                         ("send", (nightly, "deliver"), False), ("delete", (nightly, "surplus"), False)):
            with self.subTest(name), patch.object(nightly.cold, "pack", pack_and_wait if interrupted else full):
                self.events.clear()
                before = nightly.read("last.json")
                with self.killed_at(point):
                    self.assertIn("Hay una copia en marcha", self.status())
                self.assertEqual((self.state / "maintenance").exists(), interrupted)
                self.assertIn("Se cortó a medias", self.status())
                self.nothing_in_the_clear()
                self.assertTrue(set(earlier) <= set(self.names()))
                self.order("reopen")
                self.assertEqual(self.events, ["repaired"] if interrupted else [])
                (self.state / "maintenance").unlink(missing_ok=True)
                if name != "delete":
                    self.assertEqual((before or {}).get("good"), nightly.read("last.json").get("good"))
        # The last one was cut when its copy had already arrived.
        self.assertEqual(len(self.names()), 15)
        time.sleep(1.1)
        self.order("run")
        self.assertEqual(len(self.names()), 14)

    def test_only_a_cut_copy_opens_the_portal_by_itself(self):
        for left, repairs in (("backup", 1), ("", 1), ("update", 0), ("application-update", 0)):
            self.events.clear()
            (self.state / "maintenance").write_text(left)
            self.order("reopen")
            self.assertEqual(len(self.events), repairs, left)

    # What the operator chooses

    def test_without_a_list_of_owners_nothing_is_turned_on_and_what_was_on_goes_on(self):
        lists = ("", "null", "[]", "[1]", "{}", json.dumps([FIRST, None]), json.dumps(FIRST))
        for text in lists:
            (self.state / "secrets/owners").write_text(text)
            self.assertIn("no se puede leer quién es propietario", self.choose(), text)
        self.assertEqual((nightly.read("settings.json"), self.systemctl), (None, []))
        self.owner(FIRST)
        self.ready()
        before = nightly.read("settings.json")
        for text in lists:
            (self.state / "secrets/owners").write_text(text)
            self.assertEqual(self.starts(), "", text)
            self.assertIn("no se puede leer quién es propietario", self.choose(), text)
            self.assertEqual(nightly.read("settings.json"), before)

    def test_choosing_tells_what_is_wrong_before_any_night(self):
        secret = re.search("AGE-SECRET-KEY-1[0-9A-Z]+", self.key.read_text())[0]
        said = self.choose(key=secret)
        self.assertIn("Esa es la clave secreta", said)
        self.assertNotIn(secret, said)
        for key in ("age1" + "q" * 58, self.public[:-1], "ssh-ed25519"):
            self.assertIn("no sirve para cifrar", self.choose(key=key))
        self.assertIn("esa hora no existe", self.choose(at="02:30"))
        self.zone("America/Mexico_City")
        self.assertNotIn("esa hora no existe", self.choose(at="02:30"))
        for at in ("24:00", "3:30", "03:30:00"):
            self.assertIn("Escribe la hora", self.choose(at=at))
        for place in ("127.0.0.1", "-oProxyCommand=x@127.0.0.1", "root@-x", "root@127.0.0.1/x"):
            self.assertIn("usuario@maquina", self.order("set", "--key", self.public, "--at", "03:30", "--", place))
        for folder in ("../x", "/x", "a b", "a\nrm b", "-x"):
            self.assertIn("usuario@maquina", self.choose("--folder=" + folder))
        right = nightly.fingerprint((self.work / "host.pub").read_text().split()[1])
        (self.work / "nightly/known_hosts").unlink()
        self.assertIn(right, self.choose(fingerprint="SHA256:" + "A" * 43))
        self.assertFalse((self.work / "nightly/known_hosts").exists())
        # The right machine that does not know this server yet.
        said = self.choose()
        self.assertIn("no ha dejado entrar", said)
        self.assertIn((self.work / "nightly/ssh-key.pub").read_text().strip(), said)
        self.stop()
        said = self.choose()
        self.assertIn("No se ha podido llegar", said)
        self.assertNotIn("ssh-ed25519", said)
        self.assertEqual((nightly.read("settings.json"), self.systemctl), (None, []))
        self.assertIn("Ninguna copia sale de este servidor", self.status())

    def test_the_timer_runs_in_the_time_of_the_company_and_follows_it(self):
        self.ready()
        self.assertEqual(os.listdir(self.there / "oiksys"), [])
        timer = self.work / "units/oiksys-nightly.timer"
        self.assertIn("OnCalendar=*-*-* 03:30:00 Europe/Madrid\n", timer.read_text())
        self.assertEqual([order for order in self.systemctl if "timer" in order[-1]],
                         [["restart", "oiksys-nightly.timer"], ["--quiet", "enable", "--now", "oiksys-nightly.timer"]])
        # Each failed run starts it. With a limit, the sixth one of an hour left the portal closed.
        self.assertIn("\nStartLimitIntervalSec=0\n", (self.work / "units/oiksys-reopen.service").read_text())
        for unit in (self.work / "units").iterdir():
            checked = subprocess.run(["systemd-analyze", "verify", "--man=no", unit], capture_output=True, text=True)
            self.assertNotRegex(checked.stderr, "Unknown|Failed to parse|Invalid", unit.name)
        self.zone("Atlantic/Canary")
        nightly.after_start(self.state, self.host.release)
        self.assertIn("03:30:00 Atlantic/Canary\n", timer.read_text())
        # Neither a timer that cannot be put nor a release without this makes the start of the portal fail.
        with patch.object(nightly, "UNITS", self.work / "missing"), patch("sys.stderr", StringIO()) as said:
            nightly.after_start(self.state, self.host.release)
            nightly.after_start(self.state, self.work)
        self.assertRegex(said.getvalue(), "(?s)no se ha podido preparar la copia.*no sabe hacer la copia de cada noche")
        self.systemctl.clear()
        nightly.arrange(self.state, self.host.release)
        self.assertNotIn(["daemon-reload"], self.systemctl)
        self.assertIn("Ninguna copia sale", self.order("off"))
        self.assertIn(["--quiet", "disable", "--now", "oiksys-nightly.timer"], self.systemctl)
        self.assertIn("Ninguna copia sale", self.order("run"))
        self.systemctl.clear()
        nightly.arrange(self.state, self.host.release)
        self.assertEqual((self.systemctl, self.events), ([], []))

    def test_an_old_copy_is_a_warning_also_when_no_night_has_failed(self):
        self.ready()
        self.order("run")
        night = nightly.read("last.json")
        night["good"]["taken"] = "2026-01-01T02:30:00+00:00"
        nightly.write("last.json", night)
        self.assertRegex(self.status(), r"Atención: la última copia buena es la del 01/01/2026 03:30")

    def test_the_state_of_the_copies_comes_before_what_docker_writes_also_through_a_pipe(self):
        code = ("import os, nightly; from pathlib import Path; nightly.FOLDER = Path('/nowhere'); "
                "nightly.status(Path('/nowhere')); os.write(1, b'what docker writes'); os._exit(0)")
        said = subprocess.run([sys.executable, "-B", "-c", code], cwd=SERVER, stdout=subprocess.PIPE, text=True).stdout
        self.assertRegex(said, "^Ninguna copia sale de este servidor.*\nwhat docker writes$")

    def test_a_copy_that_arrives_through_a_pipe_has_no_name(self):
        code = ("import sys, nightly; from pathlib import Path; p = nightly.received(Path(sys.argv[1])); "
                "print(oct(p.stat().st_mode & 0o777), p.open('rb').read() == p.open('rb').read() == b'copy' * 9, "
                "list(Path(sys.argv[1]).iterdir()))")
        empty = self.work / "empty"
        empty.mkdir()
        done = subprocess.run([sys.executable, "-B", "-c", code, empty], input=b"copy" * 9, cwd=SERVER, capture_output=True)
        self.assertEqual(done.stdout.decode().strip(), "0o600 True []", done.stderr.decode())


if __name__ == "__main__":
    unittest.main()
