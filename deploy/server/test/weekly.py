#!/usr/bin/env python3
"""The mail of every Friday, with an invented company, a stand-in for the databases and a small relay that writes down what
it gets. The real message goes to it, through the program that the container runs.

It needs neither root, nor Docker, nor the network: `python3 deploy/server/test/weekly.py`. What the databases answer is
tried in `tests/weekly-count.test.mjs`.
"""
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
from email import message_from_string, policy
from io import StringIO
import argparse
import json
import os
from pathlib import Path
import re
import socketserver
import subprocess
import sys
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

SERVER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER))
sys.dont_write_bytecode = True
import weekly

OWNER, SECOND, GONE = (f"00000000-0000-4000-8000-00000000000{n}" for n in (1, 2, 3))
ACCOUNT = {OWNER: "a" * 8 + OWNER[8:], SECOND: "b" * 8 + SECOND[8:], GONE: "c" * 8 + GONE[8:]}
MADRID = ZoneInfo("Europe/Madrid")
REAL = subprocess.run


class Relay(socketserver.StreamRequestHandler):
    """What this needs of a mail server. `trouble`: where it fails."""
    def handle(self):
        relay = self.server.relay

        def say(line):
            self.wfile.write(line.encode() + b"\r\n")

        say("220 workshop.test")
        while line := self.rfile.readline().decode().strip():
            word = line.split()[0].upper()
            relay.words.append(word)
            if word == "RCPT" and (relay.trouble == "refuses" or relay.trouble == "refuses one" and "owner2" in line):
                say(f"550 5.1.1 {line[8:]} is not known here")
            elif word == "DATA" and relay.trouble == "full":
                say("452 no room for owner@workshop.test")
            elif word == "DATA":
                say("354 go on")
                text = b""
                while not text.endswith(b"\r\n.\r\n"):
                    text += self.rfile.readline()
                relay.mails.append(message_from_string(text[:-5].decode(), policy=policy.default))
                if relay.trouble == "hangs up":
                    return
                say("250 taken")
            else:
                say("250 well")


class Weekly(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work = Path(work.name)
        self.state = self.work / "oiksys"
        (self.state / "secrets").mkdir(parents=True)
        (self.state / "site").mkdir()
        (self.work / "units").mkdir()
        (self.state / "settings.json").write_text("{}")
        self.owners(OWNER)
        self.zone("Europe/Madrid")
        self.relay = SimpleNamespace(mails=[], words=[], trouble=None)
        server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Relay)
        server.daemon_threads, server.relay = True, self.relay
        self.port = server.server_address[1]
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.host = weekly.Host(self.state, SERVER.parents[1])
        self.active, self.lab, self.closed, self.asked, self.systemctl = {OWNER, SECOND}, "1", False, [], []
        self.figures = {"written": 9, "read": 14, "asked": 5, "answered": 4, "came": 3, "again": 2}
        # A Tuesday, at ten.
        self.now = datetime(2027, 1, 5, 10, tzinfo=MADRID)
        for name, value in (("FOLDER", self.work / "weekly"), ("UNITS", self.work / "units"),
                            ("now", lambda: self.now.astimezone(timezone.utc))):
            change = patch.object(weekly, name, value)
            change.start()
            self.addCleanup(change.stop)
        change = patch.object(weekly.subprocess, "run", self.command)
        change.start()
        self.addCleanup(change.stop)

    def owners(self, *ids):
        (self.state / "secrets/owners").write_text(json.dumps(ids))

    def zone(self, name):
        (self.state / "site/site.json").write_text(json.dumps({"installation": {"timeZone": name}}))

    def command(self, command, input=None, **options):
        if command[0] == "systemctl":
            self.systemctl.append(command[1:])
            return subprocess.CompletedProcess(command, 0)
        self.assertNotIn("@", " ".join(map(str, command)), "an address would be in the list of what runs")
        if self.closed:
            return REAL(["false"], **options)
        if "psql" not in command:
            env = {**os.environ, "SMTP_HOST": "127.0.0.1", "SMTP_PORT": str(self.port), "SMTP_FROM": "portal@workshop.test",
                   "SMTP_USER": "portal", "LAB": self.lab, "PYTHONDONTWRITEBYTECODE": "1"}
            return REAL([sys.executable, SERVER / "iam/post.py"], input=input, env=env, **options)
        self.asked.append(input)
        known = [one for one in ACCOUNT if ACCOUNT[one] in input or one in input]
        if "oiksys_users" in input:
            answer = [{"subject": ACCOUNT[one], "active": one in self.active} for one in known] or None
        elif "is_active" in input:
            answer = [f"owner{one[-1]}@workshop.test" for one in known] or None
        else:
            keys = ("came", "again") if "authentik" in input else ("written", "read", "asked", "answered")
            answer = {key: self.figures[key] for key in keys}
        return subprocess.CompletedProcess(command, 0, json.dumps(answer) if answer else "", "")

    def order(self, word, answer="sí"):
        parser = argparse.ArgumentParser()
        weekly.arguments(parser.add_subparsers(dest="action"))
        with patch("builtins.input", lambda _: answer):
            return self.does(parser.parse_args(["weekly", word]).order)

    def does(self, word):
        said = StringIO()
        with redirect_stdout(said), redirect_stderr(said):
            try:
                weekly.main(self.host, SimpleNamespace(order=word))
            except SystemExit as end:
                said.write(str(end.code))
        return said.getvalue()

    def status(self, release=None):
        said = StringIO()
        with redirect_stdout(said):
            weekly.status(self.state, release or self.host.release)
        return said.getvalue()

    def until(self, *date):
        """The timer, every hour until then. How many mails left, and when the first one."""
        before, first = len(self.relay.mails), None
        end = datetime(*date, tzinfo=self.now.tzinfo).astimezone(timezone.utc)
        moment = self.now.astimezone(timezone.utc)
        while moment < end:
            moment += timedelta(hours=1)
            self.now = moment.astimezone(self.now.tzinfo)
            self.said = self.does("run")
            if first is None and len(self.relay.mails) > before:
                first = self.now.strftime("%A %d %H:%M")
        return len(self.relay.mails) - before, first

    def text(self):
        return self.relay.mails[-1].get_content().replace("\r\n", "\n").strip() + "\n"

    # The mail

    def test_every_friday_at_six_the_owner_gets_the_totals_beside_those_of_the_week_before(self):
        self.order("on")
        self.assertEqual(self.until(2027, 1, 11, 10), (1, "Friday 08 18:00"))
        mail = self.relay.mails[-1]
        self.assertEqual((mail["To"], mail["From"], mail["Subject"]),
                         ("owner1@workshop.test", "portal@workshop.test", "Cuánto se ha usado OikSys esta semana"))
        self.assertEqual(self.text(), "\n".join([
            "Del martes 5 de enero al viernes 8 de enero, a las 18:00.",
            "Es la primera cuenta desde que se activó. El viernes que viene verás también esta, para comparar.",
            "",
            "Respuestas escritas: 9",
            "Veces que las leyó un agente: 14",
            "Preguntas hechas: 5",
            "Preguntas contestadas: 4",
            "",
            "Personas que entraron: 3",
            "Y en dos días distintos o más: 2",
            "",
            "En las personas no contamos a quien es propietario.",
            "",
            "Son solo totales. Lo que cada persona lee en la página no se apunta, así que aquí no sale.",
            ""]))
        self.assertIn("El último salió el viernes 8 de enero", self.status())
        self.assertEqual(self.until(2027, 1, 18, 10), (1, "Friday 15 18:00"))
        self.assertIn("Del viernes 8 de enero al viernes 15 de enero, a las 18:00.\n"
                      "Entre paréntesis, la semana anterior, desde el martes 5 de enero.\n", self.text())
        self.assertIn("Respuestas escritas: 9 (9)\n", self.text())

    def test_the_guide_shows_the_mail_as_it_is(self):
        self.order("on")
        self.until(2027, 1, 18, 10)
        page = "\n".join(line.removeprefix("> ").rstrip(">") for line in
                         (SERVER.parents[1] / "docs/weekly-count.md").read_text().splitlines())
        shape = lambda text: re.sub(r"\d+", "0", text).strip()
        self.assertIn(shape(self.text()), shape(page))
        self.assertIn(self.relay.mails[-1]["Subject"], page)

    def test_nothing_from_before_the_people_knew_is_counted(self):
        self.order("on")
        began = int(self.now.timestamp() * 1000)
        self.until(2027, 1, 18, 10)
        asked = [int(since) for query in self.asked for since in re.findall(r"(?:at|created) >= (?:to_timestamp\()?(\d+)", query)]
        self.assertEqual(min(asked), began)

    def test_a_week_goes_from_friday_to_friday_by_the_clock_also_when_the_hour_changes(self):
        for friday, hours in ((datetime(2027, 4, 2, 18), 167), (datetime(2027, 11, 5, 18), 169), (datetime(2027, 6, 4, 18), 168)):
            both = weekly.weeks(friday.replace(tzinfo=MADRID), datetime(2026, 1, 1, tzinfo=timezone.utc))
            since, until = (edge.astimezone(timezone.utc) for edge in both[0])
            self.assertEqual((until - since, both[1][1]), (timedelta(hours=hours), both[0][0]))
        for moment, day in ((datetime(2027, 1, 8, 17, 59), 1), (datetime(2027, 1, 8, 18), 8), (datetime(2027, 1, 14, 23), 8)):
            self.assertEqual(weekly.last_friday(moment.replace(tzinfo=MADRID), MADRID).day, day)

    def test_a_week_with_nothing_says_zero(self):
        self.figures = dict.fromkeys(self.figures, 0)
        self.order("on")
        self.assertEqual(self.until(2027, 1, 9, 0)[0], 1)
        self.assertIn("Respuestas escritas: 0\n", self.text())
        self.assertIn("Personas que entraron: 0\n", self.text())

    # Once, and only once

    def test_a_relay_that_does_not_answer_makes_it_late_and_never_two(self):
        self.order("on")
        port, self.port = self.port, 1
        self.assertEqual(self.until(2027, 1, 9, 9), (0, None))
        self.assertIn("ConnectionRefusedError", self.said)
        self.assertIn("Atención: el del viernes 8 de enero no ha salido. El servidor de correo no contesta", self.status())
        self.port = port
        self.assertEqual(self.until(2027, 1, 11, 0), (1, "Saturday 09 10:00"))
        self.assertIn("al viernes 8 de enero, a las 18:00", self.text())
        self.assertNotIn("Atención", self.status())

    def test_what_the_relay_refuses_is_said_without_the_address(self):
        self.order("on")
        for trouble, code in (("refuses", "550"), ("full", "452")):
            self.relay.trouble = trouble
            self.assertEqual(self.until(2027, 1, 8 if trouble == "refuses" else 9, 20)[0], 0)
            for said in (self.said, self.status(), (weekly.FOLDER / "last.json").read_text()):
                self.assertIn(code, said)
                self.assertNotIn("@", said)
        self.relay.trouble = None
        self.assertEqual(self.until(2027, 1, 11, 0)[0], 1)

    def test_a_relay_that_hangs_up_with_the_message_does_not_get_it_again(self):
        self.order("on")
        self.relay.trouble = "hangs up"
        self.assertEqual(self.until(2027, 1, 11, 0)[0], 1)
        self.assertIn("no se sabe si llegó el del viernes 8 de enero", self.status())
        self.relay.trouble = None
        self.assertEqual(self.until(2027, 1, 18, 0)[0], 1)
        self.assertNotIn("Atención", self.status())

    def test_two_runs_at_the_same_moment_send_one(self):
        self.order("on")
        self.now = datetime(2027, 1, 8, 18, tzinfo=MADRID)
        both = [threading.Thread(target=weekly.run, args=(self.host,)) for _ in range(2)]
        for one in both:
            one.start()
        for one in both:
            one.join()
        self.assertEqual(len(self.relay.mails), 1)

    def test_an_error_of_this_program_does_not_lose_the_friday(self):
        self.order("on")
        self.now = datetime(2027, 1, 8, 18, tzinfo=MADRID)
        with patch.object(weekly, "letter", side_effect=KeyError), self.assertRaises(KeyError):
            self.order("run")
        self.assertEqual(self.until(2027, 1, 11, 0), (1, "Friday 08 19:00"))

    def test_a_cut_in_the_middle_does_not_send_it_again(self):
        self.order("on")
        self.now = datetime(2027, 1, 8, 18, tzinfo=MADRID)
        with patch.object(weekly, "send", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.order("run")
        self.assertEqual(self.until(2027, 1, 11, 0)[0], 0)
        self.assertIn("no se sabe si llegó", self.status())

    def test_outside_a_lab_nothing_goes_without_tls(self):
        self.order("on")
        self.lab = "0"
        self.assertEqual(self.until(2027, 1, 8, 19)[0], 0)
        self.assertNotIn("AUTH", self.relay.words)
        self.assertNotIn("MAIL", self.relay.words)
        self.assertIn("SMTPNotSupportedError", self.status())

    def test_a_closed_company_only_makes_it_late(self):
        self.order("on")
        self.closed = True
        self.assertEqual(self.until(2027, 1, 8, 20)[0], 0)
        self.assertIn("no se ha podido contar", self.status().lower())
        self.closed = False
        self.assertEqual(self.until(2027, 1, 9, 0), (1, "Friday 08 21:00"))

    def test_another_time_zone_does_not_send_the_same_friday_twice(self):
        self.order("on")
        self.assertEqual(self.until(2027, 1, 8, 18)[0], 1)
        for zone in ("Atlantic/Canary", "America/Bogota", "Pacific/Auckland"):
            self.zone(zone)
            self.assertEqual(self.until(2027, 1, self.now.day + 1, 18)[0], 0, zone)

    # Who gets it

    def test_with_two_owners_both_get_the_same_one_and_whoever_left_does_not(self):
        self.owners(OWNER, SECOND, GONE)
        self.order("on")
        self.assertEqual(self.until(2027, 1, 9, 0)[0], 1)
        self.assertEqual(self.relay.mails[-1]["To"], "owner1@workshop.test, owner2@workshop.test")
        came = next(query for query in self.asked if "login" in query)
        for one in ACCOUNT.values():
            self.assertIn(one, came, "none of them is counted among the people")

    def test_one_owner_that_the_relay_refuses_does_not_leave_the_other_without_it(self):
        self.owners(OWNER, SECOND)
        self.order("on")
        self.relay.trouble = "refuses one"
        self.assertEqual(self.until(2027, 1, 14, 0)[0], 1)
        self.assertEqual(self.relay.mails[-1]["To"], "owner1@workshop.test")
        self.assertEqual(self.text().splitlines()[-1], "El servidor de correo no aceptó la dirección de otro propietario, "
                         "que no ha recibido este correo. Avisa a quien instaló OikSys.")
        self.assertIn("El último salió el viernes 8 de enero.\nAtención: algún propietario no recibió el del viernes 8 de "
                      "enero. El servidor de correo no aceptó su dirección (550).", self.status())
        self.assertNotIn("@", self.status() + (weekly.FOLDER / "last.json").read_text())
        self.relay.trouble = None
        self.assertEqual(self.until(2027, 1, 16, 0)[0], 1)
        self.assertNotIn("no aceptó", self.text() + self.status())

    def test_without_an_active_owner_nobody_gets_it(self):
        self.active = set()
        self.order("on")
        self.assertEqual(self.until(2027, 1, 9, 0)[0], 0)
        self.assertIn("Ningún propietario", self.status())

    # Turning it on

    def test_it_is_off_until_somebody_says_that_the_people_know(self):
        self.assertIn("no se cuenta ni se manda", self.status())
        for answer in ("", "no", "s"):
            said = self.order("on", answer=answer)
            self.assertIn("hay que decírselo a las personas", said)
            self.assertIn("No se ha activado", said)
        weekly.after_start(self.state, self.host.release)
        self.assertFalse(weekly.FOLDER.exists())
        self.assertEqual(self.systemctl, [])
        self.assertIn("Se cuenta desde el martes 5 de enero", self.order("on"))
        self.assertIn(["--quiet", "enable", "--now", "oiksys-weekly.timer"], self.systemctl)
        self.assertIn("OnCalendar=*-*-* *:00:00 Europe/Madrid", (weekly.UNITS / "oiksys-weekly.timer").read_text())

    def test_repeating_the_order_goes_on_counting_and_off_and_on_begins_again(self):
        self.order("on")
        began = weekly.read("settings.json")["since"]
        self.now += timedelta(days=1)
        self.assertNotIn("hay que decírselo", self.order("on", answer="no"))
        self.assertEqual(weekly.read("settings.json")["since"], began)
        self.assertIn("no se cuenta", self.order("off"))
        self.assertIn(["--quiet", "disable", "--now", "oiksys-weekly.timer"], self.systemctl)
        self.assertEqual(self.until(2027, 1, 9, 0)[0], 0)
        self.order("on")
        self.assertNotEqual(weekly.read("settings.json")["since"], began)
        self.assertEqual(self.until(2027, 1, 14, 0)[0], 0, "that Friday was before")

    def test_another_company_on_the_same_server_begins_with_it_off(self):
        self.order("on")
        self.until(2027, 1, 9, 0)
        # Installed in the place of the first one, with its own owner.
        self.owners(GONE)
        self.active.add(GONE)
        self.systemctl.clear()
        with redirect_stderr(StringIO()) as said:
            weekly.after_start(self.state, self.host.release)
        self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-weekly.timer"]])
        for words in (said.getvalue(), self.status()):
            self.assertEqual(words, weekly.TEXT["off"] + "\n")
        self.assertEqual(self.until(2027, 1, 16, 0)[0], 0)
        said = self.order("on", answer="no")
        self.assertIn("hay que decírselo a las personas", said)
        self.assertIn("No se ha activado", said)
        self.assertEqual(self.until(2027, 1, 23, 0)[0], 0)
        said = self.order("on")
        self.assertIn("Se cuenta desde el sábado 23 de enero", said)
        self.assertIn("Todavía no ha salido ninguno", said, "the last mail was of the first company")

    def test_the_first_company_goes_on_when_it_comes_back(self):
        self.order("on")
        self.until(2027, 1, 9, 0)
        for owners in ([GONE], [OWNER]):
            self.owners(*owners)
            with redirect_stderr(StringIO()):
                weekly.after_start(self.state, self.host.release)
        self.assertEqual(self.systemctl[-1], ["--quiet", "enable", "--now", "oiksys-weekly.timer"])
        self.assertIn("El último salió el viernes 8 de enero", self.status())
        self.assertEqual(self.until(2027, 1, 15, 17)[0], 0, "that Friday had left")
        self.assertEqual(self.until(2027, 1, 16, 0)[0], 1)

    def test_a_list_of_owners_that_is_not_one_turns_it_off_and_breaks_nothing(self):
        self.order("on")
        for text in ("", "null", "[1]", "{}", json.dumps([OWNER, None])):
            (self.state / "secrets/owners").write_text(text)
            for said in (self.status(), self.order("run")):
                self.assertIn("no se cuenta ni se manda a nadie", said, text)
        self.owners(OWNER)
        self.assertIn("Se cuenta desde el martes 5 de enero", self.status())

    def test_a_change_of_owners_does_not_turn_it_off(self):
        self.order("on")
        for owners in ([OWNER, SECOND], [SECOND]):
            self.owners(*owners)
            with redirect_stderr(StringIO()) as said:
                weekly.after_start(self.state, self.host.release)
            self.assertEqual(said.getvalue(), "")
            self.assertIn("Se cuenta desde el martes 5 de enero", self.status())
        self.assertEqual(self.until(2027, 1, 9, 0)[0], 1)

    def test_a_restored_company_does_not_write(self):
        self.order("on")
        # A copy carries the installation and nothing else.
        self.assertEqual(sorted(os.listdir(self.state)), ["secrets", "settings.json", "site"])
        with patch.object(weekly, "FOLDER", self.work / "another-server"):
            self.assertIn("no se cuenta ni se manda", self.status())
            self.assertEqual(self.until(2027, 1, 9, 0)[0], 0)

    def test_a_release_that_does_not_know_it_says_that_it_stops_and_the_next_one_goes_on(self):
        self.order("on")
        self.systemctl.clear()
        with redirect_stderr(StringIO()) as said:
            weekly.after_start(self.state, self.work)
        self.assertIn("deja de salir", said.getvalue())
        self.assertIn("deja de salir", self.status(self.work))
        self.assertNotIn("cada viernes a las", self.status(self.work))
        self.assertEqual(self.systemctl, [["--quiet", "disable", "--now", "oiksys-weekly.timer"]])
        with redirect_stderr(StringIO()) as said:
            weekly.after_start(self.state, self.host.release)
        self.assertEqual(said.getvalue(), "")
        self.assertIn("cada viernes a las", self.status())
        self.assertIn(["--quiet", "enable", "--now", "oiksys-weekly.timer"], self.systemctl)

    def test_a_timer_that_stopped_is_seen_in_status(self):
        self.order("on")
        self.now = datetime(2027, 1, 9, 9, tzinfo=MADRID)
        self.assertIn("Mira systemctl status oiksys-weekly.timer", self.status())

    def test_nothing_that_stays_or_is_said_has_an_address_or_a_total(self):
        self.order("on")
        self.until(2027, 1, 9, 0)
        self.assertEqual(sorted(os.listdir(weekly.FOLDER)), ["last.json", "run.lock", "settings.json"])
        self.assertEqual(json.loads((weekly.FOLDER / "last.json").read_text()), {"friday": "2027-01-08", "unsure": False, "refused": ""})
        self.assertEqual(set(weekly.read("settings.json")), {"on", "since", "owners"})
        self.assertNotIn("@", self.said + self.status())


if __name__ == "__main__":
    unittest.main()
