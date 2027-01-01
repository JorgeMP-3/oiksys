#!/usr/bin/env python3
"""Rehearse file generation and the standalone build without a Docker daemon or an SMTP relay."""
import base64
from copy import deepcopy
from contextlib import nullcontext, redirect_stderr, redirect_stdout
import fcntl
from io import BytesIO, StringIO
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import product
import json
import os
from pathlib import Path
import pty
import re
import runpy
import secrets
import shutil
import signal
import socket
import subprocess
import tarfile
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from contextlib import closing
import sqlite3
from unittest.mock import MagicMock, mock_open, patch


SERVER = Path(__file__).resolve().parents[1]
REPO = SERVER.parents[1]


def unwrapped(output):
    """Compare complete phrases even where a terminal row ends mid-word."""
    return output.replace("\n| ", "")


class Installation(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.state = Path(work.name) / "data"
        self.site = self.state / "site"
        self.ops = runpy.run_path(str(SERVER / "oiksys"))
        self.setup = self.ops["setup"]
        self.setup.__globals__.update(STATE=self.state, SITE=self.site, SETTINGS=self.state / "settings.json",
                                      RELEASE=self.state / "release", LOCK=Path(work.name) / "lock")
        self.way_out = self.ops["way_out"]
        self.way_out.KEYS = Path(work.name) / "keys"
        monitor = patch.object(self.ops["watch"], "FOLDER", Path(work.name) / "watch")
        monitor.start()
        self.addCleanup(monitor.stop)
        self.args = SimpleNamespace(lab=True, name="Taller Azul", owner="owner@workshop.test", owner_name="Olmo Ejemplo",
                                    portal="portal.workshop.test", login="id.workshop.test", agents=None,
                                    logo=SERVER / "test/workshop.svg", time_zone="Atlantic/Canary", client_noun=None)
        confirmation = patch("builtins.input", return_value=self.args.owner)
        self.confirm = confirmation.start()
        self.addCleanup(confirmation.stop)

    def test_confirm_owner_before_creating_state_or_asking_for_an_smtp_password(self):
        self.args.lab = False
        for wrong in ("", "other@workshop.test"):
            self.confirm.return_value = wrong
            with self.assertRaisesRegex(SystemExit, "no coinciden"):
                self.setup(self.args)
            self.assertFalse(self.state.exists())
        self.assertEqual(self.confirm.call_count, 2)

    @patch("os.chown")
    def test_first_start_retries_staging_and_keeps_initialized_data(self, _chown):
        self.setup(self.args, "original")
        marker = self.state / "installing"
        owners = (self.state / "secrets/owners").read_bytes()
        calls = []

        def stage(path, revision):
            path.mkdir()
            calls.append(revision)
            if len(calls) == 1:
                (path / "source.tar.gz").write_bytes(b"partial")
                raise InterruptedError()
            (path / "revision").write_text(revision)

        def compose(*args, initializing):
            self.assertTrue(initializing)
            if args[0] == "up":
                self.assertEqual(args[-1], "login")
                database = self.state / ".postgres"
                self.assertFalse((database / "PG_VERSION").exists())
                (database / "PG_VERSION").write_text("18")
                if len(calls) == 2:
                    calls.append("database")
                    raise InterruptedError()

        self.setup.__globals__.update(stage=stage, compose=compose)
        for _ in range(2):
            with self.assertRaises(InterruptedError):
                self.ops["first_start"](marker)
        self.ops["first_start"](marker)
        record = self.state / "postgres/record"
        record.write_text("kept")
        self.ops["first_start"](marker)
        self.assertEqual(record.read_text(), "kept")
        self.assertEqual((self.state / "secrets/owners").read_bytes(), owners)
        self.assertEqual(calls, ["original", "original", "database"])
        self.assertEqual(self.ops["revision"](), "original")

    @patch("os.chown")
    def test_interrupted_authentik_migration_is_only_restarted_before_the_first_invitation(self, _chown):
        self.setup(self.args, "original")
        marker = self.state / "installing"
        (self.state / "release").mkdir()
        scratch, live = self.state / ".postgres", self.state / "postgres"
        attempts = []

        def compose(*args, initializing):
            self.assertTrue(initializing)
            if args[0] == "up":
                self.assertEqual(args[-1], "login")
                self.assertFalse((scratch / "django_migrations").exists())
                self.assertFalse(live.exists())
                (scratch / "django_migrations").touch()
                attempts.append("first migrations")
                if len(attempts) == 1:
                    raise InterruptedError()
            else:
                self.assertEqual(args, ("down",))

        self.setup.__globals__.update(compose=compose)
        with self.assertRaises(InterruptedError):
            self.ops["first_start"](marker)
        self.assertFalse(live.exists())
        self.ops["first_start"](marker)
        (live / "invited").touch()
        self.ops["first_start"](marker)
        self.assertTrue((live / "invited").exists())
        self.assertEqual(len(attempts), 2)

    @patch("os.getuid", return_value=0)
    @patch("fcntl.flock")
    @patch("os.chown")
    def test_install_command_and_advice_before_first_boot(self, *_):
        self.addCleanup(os.umask, os.umask(0o077))
        calls = []
        self.setup.__globals__.update(open=mock_open(), head=lambda: "original", preflight=lambda **_: None,
                                      detach=lambda: None, start=lambda: calls.append("started"))
        args = ["oiksys", "install", self.args.portal, self.args.login, self.args.name,
                self.args.owner, str(self.args.logo), "--lab"]
        with patch("sys.argv", args):
            self.ops["main"]()
        self.assertEqual(calls, ["started"])
        with patch("sys.argv", ["oiksys", "resend"]), self.assertRaisesRegex(SystemExit, "oiksys start"):
            self.ops["main"]()
        output = StringIO()
        with patch("sys.argv", ["oiksys", "status"]), redirect_stdout(output):
            self.ops["main"]()
        self.assertIn("oiksys start", output.getvalue())
        self.assertNotIn("recover", output.getvalue())

    def test_repeating_install_resumes_saved_settings_and_refuses_a_different_owner(self):
        calls = []
        self.setup.__globals__.update(head=lambda: "original", detach=lambda: None,
                                      start=lambda: calls.append((self.state / "secrets/owners").read_bytes()))
        with patch("os.chown"):
            self.ops["install"](self.args)
        self.ops["install"](self.args)
        self.assertEqual(len(calls), 2)
        self.assertTrue(calls[0] == calls[1])
        self.assertEqual(self.confirm.call_count, 1)
        for other in (dict(owner="other@workshop.test"), dict(client_noun=["alumno", "alumnos", "m"])):
            with patch.multiple(self.args, **other), self.assertRaisesRegex(SystemExit, "oiksys start"):
                self.ops["install"](self.args)
        self.assertEqual(len(calls), 2)

    def test_rehearsal_links_each_capture_under_one_name(self):
        guide = REPO / "docs/installation-rehearsal.md"
        captures = set(re.findall(r"\((images/install/[^)]+\.png)\)", guide.read_text()))
        self.assertIn("images/install/login.png", captures)
        hashes = {hashlib.sha256((guide.parent / file).read_bytes()).digest() for file in captures}
        self.assertEqual(len(captures), len(hashes))

    def test_publish_only_ipv4_to_preserve_client_addresses_for_sign_in(self):
        self.assertNotRegex((SERVER / "compose.yaml").read_text(), r"(?m)^ +ports:")
        manifest = (SERVER / "public.yaml").read_text()
        ports = re.findall(r"^    ports: (.+)$", manifest, re.M)
        self.assertEqual([json.loads(line) for line in ports], [["0.0.0.0:80:80", "0.0.0.0:443:443"]])

    def test_bad_addresses_leave_no_partial_installation(self):
        for portal in [self.args.login, "portal.workshop.example", "portal.workshop.test/foo", "https://test"]:
            self.args.portal = portal
            with self.assertRaises(SystemExit):
                self.setup(self.args)
            self.assertFalse(self.state.exists())
        self.args.portal = "portal.workshop.test"
        # An application's page runs on the portal's address, so the door never shares it.
        for agents in (self.args.portal, self.args.login, "agents.workshop.example", "agents.workshop.test/mcp"):
            self.args.agents = agents
            with self.subTest(agents=agents), self.assertRaises(SystemExit):
                self.setup(self.args)
            self.assertFalse(self.state.exists())

    def test_tailnet_requires_a_shared_name_and_distinct_canonical_ports(self):
        machine = "school.music.ts.net"
        self.args.portal = machine + ":8451"
        for login in [machine + suffix for suffix in ("", ":8451", ":08452", ":1023", ":65536", ":8452/path",
                                                       ":8452#test", ":8452\n", ":8452:8453")] + [
                "other.music.ts.net:8452", "id.school.test", "https://" + machine + ":8452"]:
            self.args.login = login
            with self.subTest(login=login), self.assertRaises(SystemExit):
                self.setup(self.args)
        # The door for agents is a third port of the same machine.
        self.args.login = machine + ":8452"
        for agents in (":8451", ":8452", ":1023", "", "/mcp"):
            self.args.agents = machine + agents
            with self.subTest(agents=agents), self.assertRaises(SystemExit):
                self.setup(self.args)
        self.args.agents = "agents.school.test"
        with self.assertRaises(SystemExit):
            self.setup(self.args)
        self.args.agents = None
        for lab, host in [(False, "school.test"), (True, "school.test"), (True, "bad-.music.ts.net"),
                          (True, "school.music.ts.net.example"), (True, "school.example")]:
            self.args.lab = lab
            self.args.portal, self.args.login = host + ":8451", host + ":8452"
            with self.subTest(host=host), self.assertRaises(SystemExit):
                self.setup(self.args)
        self.confirm.assert_not_called()
        self.assertFalse(self.state.exists())

    @patch("os.chown")
    def test_tailnet_keeps_public_https_origins_but_probes_both_loopback_ports(self, _chown):
        self.args.portal, self.args.login = "school.music.ts.net:8451", "school.music.ts.net:8452"
        self.setup(self.args)
        site = json.loads((self.site / "site.json").read_text())["installation"]
        self.assertEqual(site["origin"], "https://" + self.args.portal)
        self.assertEqual(site["login"], "https://" + self.args.login)
        config = json.loads((self.state / "settings.json").read_text())
        self.assertEqual((config["TLS"], config["SMTP_HOST"]), ("", "mailbox"))
        with patch("subprocess.run") as run:
            self.setup.__globals__.update(revision=lambda: "test", RELEASE=REPO)
            self.ops["compose"]("up")
            command = run.call_args.args[0]
            self.assertIn("test/lab.yaml", command)
            self.assertIn("tailnet.yaml", command)
            env = run.call_args.kwargs["env"]
            self.assertEqual((env["TAILNET_HOST"], env["PORTAL_PORT"], env["LOGIN_PORT"]),
                             ("school.music.ts.net", "8451", "8452"))
        connection = MagicMock()
        with patch.dict(self.setup.__globals__, HTTPConnection=connection):
            connection.return_value.getresponse.return_value.status = 200
            self.ops["check_site"](config, timeout=0)
            self.assertEqual([call.args for call in connection.call_args_list],
                             [("127.0.0.1", 8451), ("127.0.0.1", 8452)])
            self.assertEqual([call.kwargs["headers"]["Host"] for call in connection.return_value.request.call_args_list],
                             [self.args.portal, self.args.login])
            connection.return_value.getresponse.return_value.status = 404
            with self.assertRaisesRegex(self.ops["OperatorError"], "puerto local"):
                self.ops["check_site"](config, timeout=0)

    def test_regular_installations_and_offline_labs_still_check_both_certificates(self):
        for lab in ("0", "1"):
            connection = MagicMock()
            connection.return_value.getresponse.return_value.status = 200
            config = dict(LAB=lab, PORTAL=self.args.portal, LOGIN=self.args.login)
            with self.subTest(lab=lab), patch.dict(self.setup.__globals__, HTTPConnection=connection), \
                    patch("ssl.create_default_context") as context:
                self.ops["check_site"](config, timeout=0)
                self.assertEqual([call.args for call in connection.call_args_list], [("127.0.0.1", 443)] * 2)
                probe = connection.return_value.request.call_args_list[0]
                self.assertEqual(probe.args, ("GET", "/auth/metodos"))
                self.assertEqual(probe.kwargs["headers"]["User-Agent"], "OikSys-check")
                ca = self.state / "caddy/caddy/pki/authorities/local/root.crt" if lab == "1" else None
                self.assertEqual([call.kwargs["cafile"] for call in context.call_args_list], [ca, ca])
                sockets = context.return_value.wrap_socket.call_args_list
                self.assertEqual([call.kwargs["server_hostname"] for call in sockets], [self.args.portal, self.args.login])

    def test_bad_name_or_missing_logo_leaves_no_state(self):
        self.args.name = "Muebles <Ñandú>"
        with self.assertRaisesRegex(SystemExit, "company name"):
            self.setup(self.args)
        self.args.name = "Muebles Ñandú y Faro"
        self.args.logo = self.site / "missing.svg"
        with self.assertRaisesRegex(SystemExit, "Cannot read the logo"):
            self.setup(self.args)
        self.assertFalse(self.state.exists())

    def test_a_word_for_the_clients_that_the_portal_would_refuse_leaves_no_state(self):
        for wrong in (["Alumno", "alumnos", "m"], ["alumno", "", "m"], ["alumno", "alumnos", "x"], ["alumno ", "alumnos", "m"],
                      ["alumno", "alumnos  mayores", "m"], ["alumno", "alumnos2", "m"], ["alumno", "a" * 41, "m"], ["<b>", "alumnos", "m"]):
            self.args.client_noun = wrong
            with self.subTest(wrong=wrong), self.assertRaisesRegex(SystemExit, "word for a client"):
                self.setup(self.args)
            self.assertFalse(self.state.exists())

    def test_the_installer_and_the_portal_admit_the_same_words(self):
        words = [[*forms, gender] for gender in ("m", "f", "", "M") for forms in (
            ("alumno", "alumnos"), ("niña", "niñas"), ("persona usuaria", "personas usuarias"), ("socio-tutor", "socios-tutores"),
            ("a" * 40, "b"), ("a" * 41, "b"), ("a", "b" * 41), ("Alumno", "alumnos"), ("alumno", "ALUMNOS"), ("", "a"), ("a", ""),
            (" a", "b"), ("a ", "b"), ("a  b", "c"), ("a- b", "c"), ("a--b", "c"), ("-a", "b"), ("a_b", "c"), ("a.b", "c"), ("a1", "b"),
            ("a\n", "b"), ("a\tb", "c"), ("a\u00a0b", "c"), ("<b>", "c"), ("ª", "b"), ("n\u0303", "b"), ("学", "b"))]
        portal = subprocess.run(["node", "--input-type=module", "-e",
                                 "import { clientNoun } from './src/installation.mjs';"
                                 "console.log(JSON.stringify(JSON.parse(process.argv[1]).map(([singular, plural, gender]) => {"
                                 "try { return clientNoun({ singular, plural, gender }); } catch { return null; } })))", json.dumps(words)],
                                cwd=REPO, check=True, text=True, capture_output=True)

        def admitted(value):
            try:
                return self.ops["client_noun"](value)
            except SystemExit:
                return None

        self.assertEqual([admitted(value) for value in words], json.loads(portal.stdout))

    @patch("os.chown")
    def test_the_company_chooses_the_word_for_its_clients_when_it_is_installed(self, _chown):
        self.args.client_noun = ["persona usuaria", "personas usuarias", "f"]
        self.setup(self.args)
        self.assertEqual(json.loads((self.site / "site.json").read_text())["installation"]["clientNoun"],
                         {"singular": "persona usuaria", "plural": "personas usuarias", "gender": "f"})

    def company(self, **changes):
        """An open installation, and what the command asks of its portal without Docker."""
        self.installation()
        program = self.state / "release/deploy/server/company.mjs"
        program.parent.mkdir(parents=True, exist_ok=True)
        program.touch()
        calls = []
        self.setup.__globals__["compose"] = lambda *args, **options: calls.append((args, options))
        return SimpleNamespace(**{"name": None, "logo": None, "client_noun": None, **changes}), calls

    def test_a_change_of_the_company_is_asked_of_the_open_portal_and_the_folder_stays(self):
        logo = self.state.parent / "new.svg"
        logo.write_text('<svg xmlns="http://www.w3.org/2000/svg"/>\n')
        args, calls = self.company(name="Pérez & Hijos, S.L.", logo=logo, client_noun=["alumno", "alumnos", "m"])
        before = {path: path.read_bytes() for path in self.state.rglob("*") if path.is_file()}
        with redirect_stdout(StringIO()) as said:
            self.ops["change_company"](args)
        (command, options), = calls
        self.assertEqual(command, ("exec", "-T", "portal", "node", "deploy/server/company.mjs"))
        self.assertEqual(json.loads(options["input"]), {"name": "Pérez & Hijos, S.L.", "logo": logo.read_text().strip(),
                                                        "clientNoun": {"singular": "alumno", "plural": "alumnos", "gender": "m"}})
        self.assertIn("sin cerrarse", said.getvalue())
        self.assertEqual(before, {path: path.read_bytes() for path in self.state.rglob("*") if path.is_file()})

    def test_a_change_of_the_company_that_cannot_be_made_says_so_and_asks_nothing(self):
        args, calls = self.company(name="Escuela Añil")
        for wrong in (dict(name="A &B"), dict(name="A_B"), dict(client_noun=["Alumno", "alumnos", "m"]), dict(logo=self.site / "absent.svg"), {}):
            with self.subTest(wrong=wrong), self.assertRaises(SystemExit):
                self.ops["change_company"](SimpleNamespace(**{"name": None, "logo": None, "client_noun": None, **wrong}))
        self.assertEqual(calls, [])

        def ends(code):
            def closed(*command, **options):
                raise subprocess.CalledProcessError(code, command)
            self.setup.__globals__["compose"] = closed

        ends(1)
        with self.assertRaisesRegex(self.ops["OperatorError"], "Todo sigue como estaba"):
            self.ops["change_company"](args)
        # Saved, and the portal does not show it yet: it is not said that nothing has changed.
        ends(3)
        with redirect_stderr(StringIO()) as said, self.assertRaises(SystemExit) as end:
            self.ops["change_company"](args)
        self.assertEqual(end.exception.code, 3)
        self.assertRegex(said.getvalue(), "está guardado, pero el portal todavía no lo muestra")
        for code in (2, 137):
            ends(code)
            with self.subTest(code=code), self.assertRaisesRegex(self.ops["OperatorError"], "No se sabe si"):
                self.ops["change_company"](args)
        (self.state / "release/deploy/server/company.mjs").unlink()
        with self.assertRaisesRegex(self.ops["OperatorError"], "antes oiksys update"):
            self.ops["change_company"](args)

    def filled(self, *answers):
        """An open installation whose portal gives these answers, one after the other, and what it is asked."""
        self.installation(existing=self.state.exists())
        program = self.state / "release/deploy/server/fill.mjs"
        program.parent.mkdir(parents=True, exist_ok=True)
        program.touch()
        for name, text in {"clientes.csv": "Cliente\nÓptica Sol\n", "personas.csv": "Nombre;Correo;Puesto\n"}.items():
            (self.state.parent / name).write_text(text)
        calls, left = [], list(answers)

        def compose(*command, **options):
            calls.append((command, json.loads(options["input"])))
            answer = left.pop(0)
            if isinstance(answer, int):
                raise subprocess.CalledProcessError(answer, command)
            return SimpleNamespace(stdout=json.dumps(answer).encode())
        self.setup.__globals__["compose"] = compose
        return calls

    def order(self, written, **args):
        """What `oiksys fill` says, and how it ends, when somebody writes that."""
        def read(question):
            print(question)
            # Nobody else waits for whoever is reading.
            with (self.state.parent / "lock").open("a") as other:
                fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if callable(written):
                return written()
            if written is None:
                raise EOFError
            return written
        given = SimpleNamespace(**{"clients": self.state.parent / "clientes.csv", "people": None, **args})
        with (self.state.parent / "lock").open("a") as lock, redirect_stdout(StringIO()) as said, \
                patch.dict(self.setup.__globals__, {"input": read}), self.assertRaises(SystemExit) as end:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.ops["fill"](given, lock)
        return said.getvalue(), end.exception.code

    def test_a_list_is_kept_only_after_the_yes_and_it_is_the_one_that_was_read(self):
        asks = {"text": "Se crea 1 cliente", "code": 0, "question": "¿Se crea? ", "answers": ["sí", "si"], "yes": "mark"}
        for written in ("sí", " SI ", "si\u0301"):
            with self.subTest(written=ascii(written)):
                calls = self.filled(asks, {"text": "Creado 1 cliente.", "code": 0})

                def change_and_say():
                    # The file changes while somebody reads: what is kept is what they read.
                    (self.state.parent / "clientes.csv").write_text("Cliente\nOtro\n")
                    return written
                said, code = self.order(change_and_say)
                self.assertEqual(code, 0)
                self.assertRegex(said, "(?s)Se crea 1 cliente.*¿Se crea\\?.*Creado 1 cliente")
                (command, first), (_, second) = calls
                self.assertEqual(command, ("exec", "-T", "portal", "node", "deploy/server/fill.mjs"))
                self.assertEqual({**first, "yes": "mark"}, second)
                self.assertEqual(base64.b64decode(first["files"]["clients"]["data"]).decode(), "Cliente\nÓptica Sol\n")
                self.assertEqual((first["files"]["clients"]["name"], first["owner"]), ("clientes.csv", "owner@workshop.test"))
        for written in ("", "no", "s", "yes", None):
            with self.subTest(written=written):
                calls = self.filled(asks)
                self.assertEqual(self.order(written)[1], "No se ha hecho nada.")
                self.assertEqual(len(calls), 1)

    def test_a_list_with_something_wrong_or_nothing_new_asks_nothing(self):
        for code in (0, 1):
            calls = self.filled({"text": "Dicho", "code": code})
            self.assertEqual(self.order("sí"), ("Dicho\n", code))
            self.assertEqual(len(calls), 1)
        self.assertRegex(self.order("sí", clients=None)[1], "--clients")
        (self.state.parent / "larga.csv").write_bytes(b"a" * 1_000_001)
        self.assertRegex(self.order("sí", clients=self.state.parent / "larga.csv")[1], "larga.csv es demasiado larga")
        with self.assertRaisesRegex(self.ops["OperatorError"], "No se ha podido leer .*/otra.csv"):
            self.ops["fill"](SimpleNamespace(clients=self.state.parent / "otra.csv", people=None), None)

    def test_a_list_that_cannot_be_read_or_whose_answer_is_lost_says_which(self):
        asks = {"text": "", "code": 0, "question": "", "answers": ["sí"], "yes": "mark"}
        for answers, said in (((1,), "no se ha cambiado nada"), ((asks, 137), "Repite la orden: lo que ya esté hecho no se hace otra vez")):
            self.filled(*answers)
            with self.assertRaisesRegex(self.ops["OperatorError"], said):
                self.order("sí")

        busy = (self.state.parent / "lock").open("a")
        self.addCleanup(busy.close)

        def other_operation(name):
            def begin():
                if name:
                    (self.state / name).touch()
                else:
                    fcntl.flock(busy, fcntl.LOCK_EX)
                return "sí"
            return begin
        for name in ("maintenance", "recovery", None):
            calls = self.filled(asks)
            with self.subTest(name=name):
                self.assertRegex(self.order(other_operation(name))[1], "ha empezado otra operación")
                self.assertEqual(len(calls), 1)
            if name:
                (self.state / name).unlink()
        busy.close()
        (self.state / "release/deploy/server/fill.mjs").unlink()
        with self.assertRaisesRegex(self.ops["OperatorError"], "antes oiksys update"):
            self.order("sí")

    def test_the_list_of_a_plane_has_its_projects_and_never_its_key(self):
        plane_list = self.setup.__globals__["plane_list"]
        key, path, asked, answers = "plane_api_invented0123456789", self.state.parent / "de-plane.csv", [], []
        first, second, gone = ("00000005-0000-4000-8000-%012d" % n for n in range(3))

        def opening(order, timeout):
            asked.append(order)
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return BytesIO(answer if isinstance(answer, bytes) else json.dumps(answer).encode())

        def written(address="https://plane.example.test/demo"):
            del asked[:]
            with (self.state.parent / "lock").open("a") as lock, redirect_stdout(StringIO()) as said, patch.object(plane_list.request, "build_opener", lambda *_: SimpleNamespace(open=opening)), \
                    patch.object(self.setup.__globals__["getpass"], "getpass", lambda _: key + "\n"):
                self.ops["list_from_plane"](address, path, lock)
            return said.getvalue()
        answers[:] = [{"results": [{"id": first, "name": "Óptica  Sol; y más"}, {"id": gone, "name": "Vieja", "archived_at": "2026-01-01"}], "next_page_results": True},
                      {"results": [{"id": second, "name": "=HYPERLINK(1)", "archived_at": None}], "next_page_results": False}]
        self.assertRegex(written("https://plane.example.test/demo/"), "2 proyectos en .*de-plane.csv")
        place = "https://plane.example.test/demo/projects/"
        self.assertEqual(path.read_bytes().decode("utf-8-sig"), "Cliente;Contacto;Teléfono;Correo;Proyecto de Plane\r\n"
                         f" =HYPERLINK(1);;;;{place}{second}/issues/\r\n\"Óptica Sol; y más\";;;;{place}{first}/issues/\r\n")
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        answers[:], kept = [{"results": [{"id": first, "name": "Uno"}], "next_page_results": False}], path
        path = self.state.parent / "no-hay/lista.csv"
        with self.assertRaisesRegex(self.ops["OperatorError"], "Mira que la carpeta exista"):
            written()
        path = kept
        del asked[:]
        answers[:] = [{"results": [], "next_page_results": True}, {"results": [{"id": first, "name": "Uno"}], "next_page_results": False}]
        self.assertEqual(plane_list.projects("https://plane.example.test/demo", key, SimpleNamespace(open=opening))[0][0], "Uno")
        self.assertEqual([order.full_url.split("cursor=")[1].split("&")[0] for order in asked], ["100:0:0", "100:1:0"])
        self.assertTrue(all(order.get_header("X-api-key") == key and key not in order.full_url for order in asked))
        # What is there may have been corrected by hand.
        with self.assertRaisesRegex(self.ops["OperatorError"], "no se escribe encima"):
            written()
        path.unlink()
        http = lambda code: plane_list.errors.HTTPError("", code, "", {}, None)
        for answer, said in ((http(403), "no acepta esa clave"), (http(302), "no contesta"), (http(429), "pide esperar"), (http(404), "no es la dirección"), (TimeoutError(), "no contesta"),
                             (b"<html>", "no se entiende"), ({"results": [{"id": "../..", "name": "x"}], "next_page_results": False}, "no se entiende"), ({"results": [], "next_page_results": False}, "ningún proyecto")):
            answers[:] = [answer]
            with self.subTest(said=said), self.assertRaisesRegex(self.ops["OperatorError"], said) as wrong:
                written()
            self.assertNotIn(key, str(wrong.exception))
            self.assertFalse(path.exists())
        # A name with half a sign is written with another one in its place, and the list is whole.
        answers[:] = [{"results": [{"id": first, "name": "Uno \ud83d"}], "next_page_results": False}]
        written()
        self.assertIn("Uno ?;;;;", path.read_text())
        path.unlink()
        # Without a terminal that hides it, it does not ask. And cut, it ends in one sentence.
        for ending, said in ((None, "no se ha pedido"), (KeyboardInterrupt(), "Cortado"), (EOFError(), "Cortado")):
            asks = {"side_effect": ending} if ending else {"new": self.setup.__globals__["getpass"].fallback_getpass}
            with self.subTest(said=said), (self.state.parent / "lock").open("a") as lock, redirect_stderr(StringIO()) as shown, patch.object(self.setup.__globals__["getpass"], "getpass", **asks), \
                    self.assertRaisesRegex(self.ops["OperatorError"], said):
                self.ops["list_from_plane"]("https://plane.example.test/demo", path, lock)
            self.assertEqual(shown.getvalue(), "")
            self.assertFalse(path.exists())
        for address in ("http://plane.example.test/demo", "https://plane.example.test", "https://plane.example.test/demo/projects/x", "https://ana@plane.example.test/demo", "plane.example.test/demo",
                        "https://plane.example.test:abc/demo", "https://[plane/demo"):
            with self.subTest(address=address), self.assertRaisesRegex(self.ops["OperatorError"], "no es la dirección"):
                written(address)
            self.assertEqual(asked, [])

    def test_a_name_is_kept_as_the_portal_keeps_it(self):
        for name, kept in {"L'Olivera": "L’Olivera", "Panaderi\u0301a": "Panadería", "Uno (Dos)": "Uno (Dos)"}.items():
            with self.subTest(name=name):
                self.assertEqual(self.ops["company_name"](name), kept)
        for name in ("\u3164", "Sol\u1160", "(Uno)", "a" * 61):
            with self.subTest(name=ascii(name)), self.assertRaisesRegex(SystemExit, "company name"):
                self.ops["company_name"](name)

    def test_a_logo_cut_in_half_is_refused(self):
        logo = self.state.parent / "half.svg"
        logo.write_text(self.args.logo.read_text().strip().removesuffix("</svg>"))
        with self.assertRaisesRegex(SystemExit, "not a whole SVG"):
            self.ops["company_logo"](logo)

    def test_start_goes_back_from_a_change_of_the_company_that_the_release_before_left_half_way(self):
        # That release closed the portal: it kept the folder of before beside the new one, and wrote what it was doing.
        for link in (False, True):
            with self.subTest(link=link):
                self.company()
                before = (self.site / "site.json").read_text()
                pending = self.state / ".company-change"
                pending.mkdir()
                if link:
                    self.site.rename(self.state / "company-files")
                    self.site.symlink_to("company-files")
                self.site.rename(pending / "original")
                self.site.mkdir()
                (self.site / "site.json").write_text("{}")
                (self.state / "maintenance").write_text("company")
                self.setup.__globals__["rebuild"] = lambda: None
                with redirect_stdout(StringIO()) as said:
                    self.ops["repair"]()
                self.assertIn("se quedó a medias", said.getvalue())
                self.assertEqual((self.site / "site.json").read_text(), before)
                self.assertEqual(self.site.is_symlink(), link)
                self.assertFalse((self.state / "maintenance").exists() or pending.exists())
                shutil.rmtree(self.state)

    def test_status_answers_without_the_log_of_the_accounts_and_keeps_it_when_they_fail(self):
        self.installation()
        self.setup.__globals__["compose"] = self.ops["compose"]
        answer, log = "Intentos de contraseña: 0.", '{"event": "Loaded config", "level": "debug"}\n'
        said = subprocess.CompletedProcess([], 0, "### authentik shell\n229 objects imported.\n\n" + answer + "\n", log)
        with patch("subprocess.run", return_value=said) as run, redirect_stdout(StringIO()) as output, \
                redirect_stderr(StringIO()) as errors:
            self.ops["sign_ins"]()
        self.assertEqual((output.getvalue(), errors.getvalue()), (answer + "\n", ""))
        self.assertIn("ak", run.call_args.args[0])
        failure = subprocess.CalledProcessError(1, [], "### authentik shell\n", log + "no database\n")
        with patch("subprocess.run", side_effect=failure), redirect_stdout(StringIO()) as output, \
                redirect_stderr(StringIO()) as errors, self.assertRaises(subprocess.CalledProcessError):
            self.ops["sign_ins"]()
        self.assertEqual(output.getvalue(), "")
        self.assertIn("no database", errors.getvalue())

    def test_unknown_time_zone_leaves_no_state(self):
        for wrong in ("Canarias", ""):
            self.args.time_zone = wrong
            with self.assertRaisesRegex(ValueError, f"Unknown time zone {wrong}.*Atlantic/Canary"):
                self.setup(self.args)
            self.assertFalse(self.state.exists())

    @patch("os.chown")
    def test_a_zone_that_cannot_be_looked_for_is_not_taken_for_a_good_one(self, _chown):
        with patch("zoneinfo.available_timezones", return_value=set()):
            for zone in ("Canarias", "Atlantic/Canary"):
                self.args.time_zone = zone
                with self.assertRaisesRegex(ValueError, f"no list of time zones to look for {zone} in. Install tzdata"):
                    self.setup(self.args)
                self.assertFalse(self.state.exists())
            # The one that is taken when nobody names another needs no list.
            self.args.time_zone = "Europe/Madrid"
            self.setup(self.args)
        self.assertTrue(self.state.exists())

    @patch("socket.create_connection", side_effect=ConnectionRefusedError)
    def test_missing_public_certificate_fails_setup(self, _connect):
        with self.assertRaisesRegex(self.ops["OperatorError"], "HTTPS.*oiksys-proxy-1.*oiksys stop.*oiksys start"):
            self.ops["check_site"]({"LAB": "0", "PORTAL": self.args.portal, "LOGIN": self.args.login}, timeout=0)

    def test_start_recovers_even_between_release_renames(self):
        old = self.state / "recovery"
        old.mkdir(parents=True)
        (old / "revision").write_text("confirmed")
        observed = []
        self.setup.__globals__.update(rebuild=lambda: observed.append(self.ops["revision"]()),
                                      clean_images=lambda: None)
        self.ops["repair"]()
        self.assertEqual(observed, ["confirmed"])
        self.assertFalse(old.exists())
        self.assertFalse((self.state / "maintenance").exists())

    def test_ports_reach_a_container_and_only_from_the_machine_outside(self):
        units = self.state.parent / "units"
        units.mkdir()

        def forward(*args):
            return subprocess.run([SERVER / "forward", *args], env={**os.environ, "UNITS": str(units)},
                                  capture_output=True, text=True)

        for args in (("127.0.0.1", "10.80.10.2"), ("0.0.0.0", "10.80.10.2", "8471"), ("10.80.10.2", "10.80.10.2", "8471"),
                     ("127.0.0.1", "portal", "8471"), ("127.0.0.1", "10.80.10.2", "80"), ("127.0.0.1", "10.80.10.2", "84711")):
            self.assertNotEqual(forward(*args).returncode, 0, args)
        # Numbers that cannot be an address or a port of theirs.
        for args in (("999.1.1.1", "10.80.10.2", "8471"), ("000.0.0.0", "10.80.10.2", "8471"), ("127.0.0.1", "10.80.010.2", "8471"),
                     ("127.0.0.1", "10.80.10.2", "1023"), ("127.0.0.1", "10.80.10.2", "65536"), ("--remove",), ("--remove", "80")):
            self.assertNotEqual(forward(*args).returncode, 0, args)
        self.assertEqual(list(units.iterdir()), [])
        self.assertEqual(forward("127.0.0.1", "10.80.10.2", "8471", "8472").returncode, 0)
        self.assertEqual(sorted(one.name for one in units.iterdir()), [
            f"oiksys-forward-{port}.{kind}" for port in (8471, 8472) for kind in ("service", "socket")])
        self.assertIn("\nListenStream=127.0.0.1:8471\n", (units / "oiksys-forward-8471.socket").read_text())
        self.assertRegex((units / "oiksys-forward-8471.service").read_text(), "systemd-socket-proxyd .* 10\\.80\\.10\\.2:8471\n")
        # The other half, inside the container, where its neighbours could also knock. Each port says who enters.
        for args in (("--from",), ("--from", "server", "10.80.10.2", "127.0.0.1", "8471"),
                     ("--from", "10.80.10.2", "10.80.10.2", "127.0.0.1", "8471"),
                     ("--from", "10.80.10.129", "127.0.0.1", "10.80.10.2", "8471")):
            self.assertNotEqual(forward(*args).returncode, 0, args)
        inside = forward("--from", "10.80.10.129", "10.80.10.2", "127.0.0.1", "8471", "8472")
        self.assertEqual(inside.returncode, 0, inside.stderr)
        first = (units / "oiksys-forward-8471.service").read_text()
        # Opening the door for agents later leaves the first two as they were.
        self.assertEqual(forward("--from", "10.80.10.129", "10.80.10.2", "127.0.0.1", "8473").returncode, 0)
        self.assertEqual((units / "oiksys-forward-8471.service").read_text(), first)
        for port in (8471, 8472, 8473):
            order = re.search("^ExecStart=(.*)$", (units / f"oiksys-forward-{port}.service").read_text(), re.M)[1]
            self.assertIn(f"TCP4-LISTEN:{port},bind=10.80.10.2,range=10.80.10.129/32,", order)
        # A port is taken away alone, and one that is not there is no error.
        self.assertEqual(forward("--remove", "8473", "8474").returncode, 0)
        self.assertEqual(sorted(one.name for one in units.iterdir()), ["oiksys-forward-8471.service", "oiksys-forward-8472.service"])
        if not shutil.which("socat"):
            self.skipTest("without socat nobody can knock: the laboratory of the pull request does it with systemd")
        answers = type("Answers", (BaseHTTPRequestHandler,), {"log_message": lambda *_: None})
        with ThreadingHTTPServer(("127.0.0.1", 0), answers) as behind, socket.socket() as free:
            free.bind(("127.0.0.2", 0))
            port, target = free.getsockname()[1], behind.server_address[1]
            free.close()
            threading.Thread(target=behind.serve_forever, daemon=True).start()
            order = (order.replace("TCP4-LISTEN:8473", f"TCP4-LISTEN:{port}").replace("127.0.0.1:8473", f"127.0.0.1:{target}")
                     .replace("10.80.10.129", "127.0.0.3").replace("10.80.10.2", "127.0.0.2"))
            with subprocess.Popen(order.split(), start_new_session=True, stderr=subprocess.DEVNULL) as carrier:
                try:
                    # The server is let in, and its neighbour gets not one byte.
                    self.assertTrue(self.knock("127.0.0.3", port))
                    self.assertFalse(self.knock("127.0.0.4", port))
                    self.assertTrue(self.knock("127.0.0.3", port))
                finally:
                    os.killpg(carrier.pid, signal.SIGTERM)
                    behind.shutdown()

    @staticmethod
    def knock(caller, port):
        for _ in range(50):
            try:
                with socket.create_connection(("127.0.0.2", port), 5, (caller, 0)) as line:
                    line.sendall(b"GET / HTTP/1.0\r\n\r\n")
                    return bool(line.recv(1))
            except ConnectionRefusedError:
                time.sleep(0.1)
            except (ConnectionResetError, BrokenPipeError):
                return False
        raise AssertionError("nobody opened the port")

    @patch("os.chown")
    def test_lab_cannot_send_mail_through_a_replacement_relay(self, _chown):
        self.setup(self.args)
        with self.assertRaisesRegex(SystemExit, "private inbox"):
            self.ops["change_relay"](self.args)

    @patch("os.chown")
    @patch("sys.stdin.isatty", return_value=True)
    @patch("getpass.getpass")
    def test_correcting_only_the_smtp_password_reopens_the_secret_and_resumes(self, prompt, _tty, _chown):
        self.args.lab = False
        self.args.smtp_host, self.args.smtp_port = "smtp.workshop.test", 587
        self.args.smtp_user = self.args.sender = "sender@workshop.test"
        prompt.side_effect = [secrets.token_urlsafe(), secrets.token_urlsafe()]
        self.setup(self.args)
        settings = (self.state / "settings.json").read_bytes()
        secret = self.state / "secrets/smtp"
        calls = []
        self.setup.__globals__.update(compose=lambda *args: calls.append(args), start=lambda: calls.append(("start",)))
        with secret.open("rb") as old:
            self.ops["change_relay"](self.args)
            self.assertNotEqual(os.fstat(old.fileno()).st_ino, secret.stat().st_ino)
            self.assertFalse(old.read() == secret.read_bytes())
        self.assertEqual(secret.stat().st_mode & 0o777, 0o400)
        self.assertEqual(calls, [("rm", "-sf", "invitations"), ("start",)])
        self.assertEqual((self.state / "settings.json").read_bytes(), settings)

    @patch("os.chown")
    @patch("sys.stdin.isatty", return_value=True)
    @patch("getpass.getpass")
    def test_relay_interruption_before_or_after_pointer_switch_keeps_a_pair(self, prompt, _tty, _chown):
        self.args.lab = False
        self.args.smtp_host, self.args.smtp_port = "first.workshop.test", 587
        self.args.smtp_user = self.args.sender = "sender@workshop.test"
        first, second = secrets.token_urlsafe(), secrets.token_urlsafe()
        prompt.return_value = first
        self.setup(self.args)
        original = self.ops["point"]
        self.args.smtp_host, prompt.return_value = "next.workshop.test", second
        self.setup.__globals__.update(compose=lambda *args: None)

        for commit in (False, True):
            def interrupt(path, target):
                if target != ".mail-b" or commit:
                    original(path, target)
                if target == ".mail-b":
                    raise InterruptedError()
            self.setup.__globals__["point"] = interrupt
            with self.assertRaises(InterruptedError):
                self.ops["change_relay"](self.args)
            self.ops["clean_relay"]()
            config = json.loads((self.state / "settings.json").read_text())
            self.assertEqual(config["SMTP_HOST"], self.args.smtp_host if commit else "first.workshop.test")
            self.assertTrue((self.state / "secrets/smtp").read_text() == (second if commit else first))
            self.assertEqual(len(list(self.state.glob(".mail-*"))), 1)

    def installation(self, existing=False):
        if not existing:
            with patch("os.chown"):
                self.setup(self.args)
        self.setup.__globals__.update(compose=lambda *args, **options: None, start=lambda: None)
        release = self.state / "release"
        server = release / "deploy/server"
        server.mkdir(parents=True, exist_ok=existing)
        for name in ("compose.yaml", "Caddyfile", "init.sql", "Dockerfile", "bootstrap.mjs", "iam/configure.py",
                     "iam/invitations.py", "iam/theme.css", "iam/es.json", "test/lab.yaml", "tailnet.yaml",
                     "tailnet-portal.caddy", "public.yaml", "connector.yaml", "connector-tailnet.yaml",
                     "tailnet-connector.caddy"):
            (server / name).parent.mkdir(exist_ok=True)
            (server / name).write_bytes((SERVER / name).read_bytes())
        (release / "revision").write_text("a" * 40)
        with tarfile.open(release / "source.tar.gz", "w:gz", pax_headers={"comment": "a" * 40}) as archive:
            archive.add(server, arcname="deploy/server")
        cluster = self.state / self.ops["cold"].CLUSTER
        for name in ("global/pg_control", "global/pg_filenode.map", "postgresql.conf", "pg_hba.conf",
                     "pg_wal/" + "0" * 24, "PG_VERSION", *(f"base/{n}/{file}" for n in range(5)
                                                       for file in ("PG_VERSION", "pg_filenode.map"))):
            (cluster / name).parent.mkdir(parents=True, exist_ok=True)
            (cluster / name).write_text("18")
        if ":" in self.args.portal:
            return self.state.parent / "copy.tgz"
        caddy = self.state / "caddy/caddy"
        for prefix in ("pki/authorities/local/root", *(f"certificates/local/{name}/{name}"
                                                      for name in (self.args.login, self.args.portal))):
            for suffix in (".key", ".crt"):
                file = caddy / (prefix + suffix)
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(secrets.token_bytes(32))
        return self.state.parent / "copy.tgz"

    def test_only_tailnet_backups_can_lack_the_caddy_certificates(self):
        self.args.portal, self.args.login = "school.music.ts.net:8451", "school.music.ts.net:8452"
        target = self.installation()
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        self.state.rename(self.state.parent / "original")
        self.ops["restore"](target)
        settings = self.state / "settings.json"
        config = json.loads(settings.read_text())
        config.update(PORTAL="portal.school.test", LOGIN="id.school.test")
        settings.write_text(json.dumps(config))
        with self.assertRaises(self.ops["OperatorError"]):
            self.ops["backup"](target.with_name("missing-certs.tgz"))

    def private_installation(self):
        self.args.portal, self.args.login = "school.music.ts.net:8451", "school.music.ts.net:8452"
        self.args.lab = False
        self.args.smtp_host, self.args.smtp_port = "smtp.school.test", 587
        self.args.smtp_user = self.args.sender = "sender@school.test"
        with patch("sys.stdin.isatty", return_value=True), patch("getpass.getpass", return_value=secrets.token_urlsafe()):
            return self.installation()

    @patch("os.getuid", return_value=0)
    @patch("fcntl.flock")
    @patch("subprocess.check_output", return_value="27.5.1\n")
    def test_old_engine_stops_private_install_and_update_before_any_work(self, engine, *_):
        self.addCleanup(os.umask, os.umask(0o077))
        self.setup.__globals__.update(open=mock_open(), run=self.fail, detach=self.fail, clean_images=self.fail)
        args = ["oiksys", "install", "school.music.ts.net:8451", "school.music.ts.net:8452",
                self.args.name, self.args.owner, str(self.args.logo)]
        with patch("sys.argv", args), self.assertRaisesRegex(SystemExit, r"27\.5\.1.*28\.0\.0"):
            self.ops["main"]()
        self.confirm.assert_not_called()
        self.assertFalse(self.state.exists())
        self.private_installation()
        with patch("sys.argv", ["oiksys", "update"]), self.assertRaisesRegex(SystemExit, r"27\.5\.1.*28\.0\.0"):
            self.ops["main"]()
        self.assertEqual(engine.call_count, 2)
        for call in engine.call_args_list:
            self.assertEqual(call.args[0], ["docker", "version", "--format", "{{.Server.Version}}"])
        self.assertFalse((self.state / "maintenance").exists())

    def test_only_private_production_requires_a_verified_engine_version(self):
        private = ("school.music.ts.net:8451", "school.music.ts.net:8452")
        for version in ("28.0.0", "29.1.3", "28.2.2-0ubuntu1~24.04.1"):
            with self.subTest(version=version), patch("subprocess.check_output", return_value=version):
                self.ops["preflight"](restore=True)
        with patch("subprocess.check_output", return_value="28.0.0-rc.1"), self.assertRaisesRegex(SystemExit, "rc.1"):
            self.ops["preflight"](restore=True)
        for result in ("", "unknown", "28.invalid", subprocess.CalledProcessError(1, ["docker", "version"])):
            with self.subTest(result=result), patch("subprocess.check_output", side_effect=[result]), \
                    self.assertRaisesRegex(SystemExit, r"28\.0\.0"):
                self.ops["preflight"](restore=True)
        for lab, names in ((True, private), (True, ("school.test", "login.school.test")),
                           (False, ("school.example", "login.school.example"))):
            with self.subTest(lab=lab, names=names), patch("shutil.which", return_value=True), \
                    patch.dict(self.setup.__globals__, run=MagicMock()), \
                    patch("subprocess.check_output", return_value="--wait-timeout") as output:
                gated = self.ops["private_installation"](lab, *names)
                self.ops["preflight"](private=gated)
                self.ops["preflight"](private=gated, restore=True)
                output.assert_called_once_with(["docker", "compose", "up", "--help"], text=True)

    def test_private_mail_and_ports_survive_restore_without_local_certificates(self):
        target = self.private_installation()
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        self.state.rename(self.state.parent / "original")
        with patch("subprocess.check_output", return_value="27.5.1"), \
                patch.object(self.ops["watch"], "before_restore", self.fail), \
                patch.object(self.way_out, "empty", self.fail), \
                patch.dict(self.setup.__globals__, compose=self.fail, start=self.fail), \
                self.assertRaisesRegex(SystemExit, r"27\.5\.1.*28\.0\.0"):
            self.ops["restore"](target)
        self.assertFalse(self.state.exists())
        self.assertFalse(list(self.state.parent.glob(".data-restore-*")))
        with patch("subprocess.check_output", return_value="28.0.0"), \
                patch.object(self.ops["watch"], "before_restore") as notice:
            self.ops["restore"](target)
            notice.assert_called_once_with()
        with patch("subprocess.run") as run:
            self.ops["compose"]("up")
        command, env = run.call_args.args[0], run.call_args.kwargs["env"]
        self.assertIn("tailnet.yaml", command)
        self.assertNotIn("public.yaml", command)
        self.assertNotIn("test/lab.yaml", command)
        self.assertEqual((env["LAB"], env["SMTP_USER"], env["SMTP_HOST"]), ("0", self.args.smtp_user, self.args.smtp_host))
        self.assertEqual(env["TAILNET_HSTS"], "-Strict-Transport-Security")
        self.assertEqual(env["AGENTS"], "")
        self.assertTrue((self.state / "secrets/smtp").stat().st_size)

    def test_old_lab_release_cannot_start_replace_or_restore_a_private_installation(self):
        target = self.private_installation()
        release = self.state / "release"
        server = release / "deploy/server"
        for name, old in (("tailnet.yaml", "tailnet.yaml"), ("tailnet-portal.caddy", "portal.caddy")):
            (server / name).rename(server / "test" / old)
        with tarfile.open(release / "source.tar.gz", "w:gz", pax_headers={"comment": "a" * 40}) as archive:
            archive.add(server, arcname="deploy/server")
        # Earlier labs still use their own overrides.
        self.assertEqual(self.ops["tailnet_files"](release, True, None), ["test/tailnet.yaml"])
        # A complete, checksummed archive made by a release without the compatibility check.
        with patch.object(self.ops["cold"], "validate"):
            self.ops["cold"].publish(self.state, target)
        self.setup.__globals__.update(compose=self.fail, run=self.fail)
        with self.assertRaisesRegex(ValueError, "Tailscale"):
            self.ops["compose"]("up")
        def older(path):
            shutil.copytree(release, path)
            (path / "revision").write_text("b" * 40)
        older(self.state / "previous")
        self.setup.__globals__["stage"] = older
        for rollback in (True, False):
            with self.assertRaisesRegex(ValueError, "Tailscale"):
                self.ops["switch"](rollback)
            self.assertFalse((self.state / "maintenance").exists())
        self.state.rename(self.state.parent / "original")
        self.setup.__globals__["run"] = self.ops["run"]
        with self.assertRaises(self.ops["OperatorError"]):
            self.ops["restore"](target)
        self.assertFalse(self.state.exists())

    def test_private_door_checks_for_the_third_binding_before_recording_the_address(self):
        self.private_installation()
        (self.state / "release/deploy/server/connector-tailnet.yaml").unlink()
        self.setup.__globals__["detach"] = self.fail
        with self.assertRaisesRegex(ValueError, "Tailscale"):
            self.ops["change_door"]("school.music.ts.net:8453")
        self.assertNotIn("AGENTS", json.loads((self.state / "settings.json").read_text()))

    def test_private_door_needs_the_third_binding_and_cookie_filter_before_switching(self):
        self.args.agents = "school.music.ts.net:8453"
        self.private_installation()
        previous = self.state / "previous"
        shutil.copytree(self.state / "release", previous)
        (previous / "revision").write_text("b" * 40)
        self.setup.__globals__["compose"] = self.fail
        for file in ("connector-tailnet.yaml", "tailnet-connector.caddy"):
            path = previous / "deploy/server" / file
            path.unlink()
            with self.assertRaisesRegex(ValueError, "Tailscale"):
                self.ops["switch"](True)
            self.assertFalse((self.state / "maintenance").exists())
            path.write_bytes((SERVER / file).read_bytes())

    def test_tailnet_rollback_rejects_an_older_release_before_taking_the_site_down(self):
        self.args.portal, self.args.login = "school.music.ts.net:8451", "school.music.ts.net:8452"
        self.installation()
        previous = self.state / "previous"
        shutil.copytree(self.state / "release", previous)
        (previous / "revision").write_text("b" * 40)
        (previous / "deploy/server/tailnet.yaml").unlink()
        self.setup.__globals__["compose"] = self.fail
        with self.assertRaisesRegex(ValueError, "Tailscale"):
            self.ops["switch"](True)
        self.assertFalse((self.state / "maintenance").exists())

    def test_a_backup_leaves_out_a_change_of_the_company_that_was_discarded(self):
        target = self.installation()
        # What stays when the command is killed while it writes the pages: nothing was closed and there is nothing to recover.
        shutil.copytree(self.site, self.state / ".company-change/site")
        (self.state / ".company-change/pages").mkdir()
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        with tarfile.open(target) as archive:
            names = archive.getnames()
        self.assertIn("data/site/site.json", names)
        self.assertEqual([name for name in names if ".company-change" in name], [])
        self.state.rename(self.state.parent / "original")
        self.ops["restore"](target)
        self.assertTrue((self.site / "site.json").is_file())

    def test_update_and_rollback_take_a_patch_of_the_same_series_and_nothing_else(self):
        self.installation()
        previous = self.state / "previous"
        shutil.copytree(self.state / "release", previous)
        (previous / "revision").write_text("b" * 40)
        manifest = previous / "deploy/server/compose.yaml"
        original = manifest.read_text()
        self.setup.__globals__.update(compose=self.fail, rebuild=lambda: None)
        other = "@sha256:" + "0" * 64
        for pattern, image in ((r"postgres:[^@\s]+@\S+", "postgres:19.1-alpine"),
                               (r"(?<=goauthentik/)server:\S+", "server:2026.11.1"),
                               (r"(?<=goauthentik/)server:\S+", "server:2027.8.5"),
                               (r"caddy:\S+", "caddy:2.12.0-alpine"),
                               (r"caddy:\S+", "caddy:2.11.9"),
                               (r"caddy:\S+", "other/caddy:2.11.9-alpine")):
            with self.subTest(image=image):
                manifest.write_text(re.sub(pattern, image + other, original))
                self.assertIn(image + other, manifest.read_text())
                with self.assertRaisesRegex(SystemExit, "migration plan"):
                    self.ops["switch"](True)
                self.assertFalse((self.state / "maintenance").exists())
        patched = original
        for pattern, image in ((r"postgres:[^@\s]+@\S+", "postgres:18.99-alpine"),
                               (r"(?<=goauthentik/)server:\S+", "server:2026.8.99"),
                               (r"caddy:\S+", "caddy:2.11.99-alpine")):
            patched = re.sub(pattern, image + other, patched)
        manifest.write_text(patched)
        # A download that fails leaves the company open and on its release.
        missing = SimpleNamespace(returncode=1)
        failed = subprocess.CalledProcessError(1, ["docker", "pull"])
        with patch("subprocess.run", return_value=missing), patch.dict(self.setup.__globals__, run=MagicMock(side_effect=failed)), \
                self.assertRaises(subprocess.CalledProcessError):
            self.ops["switch"](True)
        self.assertEqual(self.ops["revision"](), "a" * 40)
        self.assertFalse((self.state / "maintenance").exists())
        # What is already on this machine is not asked for again: going back works without network.
        stopped = []
        self.setup.__globals__["compose"] = lambda *args: stopped.append(args)
        with patch("subprocess.run", return_value=SimpleNamespace(returncode=0)), \
                patch.dict(self.setup.__globals__, run=self.fail):
            self.ops["switch"](True)
        self.assertEqual(stopped, [("down",)])
        self.assertEqual(self.ops["revision"](), "b" * 40)
        self.assertEqual(self.ops["revision"](previous), "a" * 40)

    def test_the_applications_use_the_same_caddy(self):
        # `update` compares and downloads only the images of compose.yaml, before it closes the company.
        both = [re.findall(r"image: (caddy:\S+)", (SERVER / name).read_text()) for name in ("compose.yaml", "application.yaml")]
        self.assertEqual(*both)
        self.assertEqual(len(both[0]), 1)

    def test_backup_rejects_missing_state_before_publication(self):
        target = self.installation()
        for name in ("release/deploy/server/compose.yaml", "secrets/key", "site/public/brand/logo.svg",
                     "postgres/18/docker/global/pg_control", "postgres/18/docker/base/4/PG_VERSION"):
            with self.subTest(name=name):
                path = self.state / name
                original = path.read_bytes()
                path.unlink()
                with self.assertRaises(self.ops["OperatorError"]):
                    self.ops["backup"](target)
                self.assertFalse(target.exists())
                self.assertFalse((self.state / "maintenance").exists())
                path.write_bytes(original)

    def test_an_interrupted_archive_has_no_name_even_while_writing(self):
        target = self.installation()
        def interrupted(root, output):
            output.write(b"partial")
            self.assertEqual(list(root.parent.iterdir()), [root])
            raise InterruptedError()
        with patch.object(self.ops["cold"], "pack", side_effect=interrupted), self.assertRaises(self.ops["OperatorError"]):
            self.ops["backup"](target)
        self.assertEqual(list(self.state.parent.iterdir()), [self.state])

    def test_inventory_and_failed_start_leave_restore_repeatable(self):
        target = self.installation()
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        self.assertEqual(target.stat().st_mode & 0o777, 0o600)
        self.state.rename(self.state.parent / "original")
        for damage in ("missing", "changed", "truncated"):
            copy = target.with_name(damage)
            if damage == "truncated":
                copy.write_bytes(target.read_bytes()[:-6])
            else:
                with tarfile.open(target) as source, tarfile.open(copy, "w:gz") as archive:
                    for member in source:
                        stream = source.extractfile(member) if member.isfile() else None
                        if member.name.endswith("site/news.json"):
                            if damage == "missing":
                                continue
                            stream = BytesIO(b"x" * member.size)
                        archive.addfile(member, stream)
            copy.chmod(0o600)
            with self.assertRaises(self.ops["OperatorError"]):
                self.ops["restore"](copy)
            self.assertFalse(self.state.exists())
        def fail():
            raise InterruptedError()
        self.setup.__globals__["start"] = fail
        with self.assertRaises(InterruptedError):
            self.ops["restore"](target)
        self.assertFalse(self.state.exists())
        self.setup.__globals__["start"] = lambda: None
        self.ops["restore"](target)
        self.assertTrue((self.state / "release/deploy/server/compose.yaml").is_file())
        self.assertFalse((self.state / self.ops["cold"].INVENTORY).exists())

    @patch("os.getuid", return_value=0)
    @patch("fcntl.flock")
    def test_restore_announces_before_reading_the_pipe_only_when_the_engine_can_host_any_copy(self, *_):
        self.addCleanup(os.umask, os.umask(0o077))
        watch = self.ops["watch"]
        watch.FOLDER.mkdir()
        watch.write(watch.FOLDER, "settings.json", {"on": True, "host": "monitor.school.test"})
        calls = []
        self.setup.__globals__.update(open=mock_open(), detach=lambda: calls.append("detach"),
                                      restore=lambda archive, announced, close_pages: calls.append(("restore", announced, close_pages)),
                                      report_door=lambda required: None)
        for version, announced in (("27.5.1", False), ("28.0.0", True)):
            calls.clear()
            with patch("sys.argv", ["oiksys", "restore", "-", *(["--close-pages"] if announced else [])]), patch("subprocess.check_output", return_value=version), \
                    redirect_stdout(StringIO()), patch.object(watch, "before_restore", lambda: calls.append("notice")), \
                    patch.object(self.ops["nightly"], "received", lambda folder: calls.append("pipe")):
                self.ops["main"]()
            self.assertEqual(calls, (["notice"] if announced else []) + ["pipe", "detach", ("restore", announced, announced)])

    def test_the_operator_reads_each_step_while_the_operation_goes_on(self):
        self.setup.__globals__["QUIET"] = 0.3
        read = []

        class Terminal(StringIO):
            buffer = SimpleNamespace(write=lambda text: read.append((time.monotonic(), text.decode())), flush=lambda: None)

            def write(self, text):
                read.append((time.monotonic(), text))
        with tempfile.TemporaryFile() as output:
            pid = os.fork()
            if pid == 0:
                os.dup2(output.fileno(), 1)
                os.write(1, b"first\n")
                time.sleep(1)
                os.write(1, b"last\n")
                os._exit(3)
            with redirect_stderr(Terminal()), self.assertRaises(SystemExit) as ended:
                self.ops["follow"](pid, output)
        at = {text.strip(): when for when, text in read}
        self.assertEqual((ended.exception.code, read[0][1], read[-1][1]), (3, "first\n", "last\n"))
        self.assertGreater(at["last"] - at["first"], 0.5)
        self.assertTrue(any("Sigue en marcha." in text for text in at), "it says so when what it runs writes nothing")

    def test_a_terminal_that_goes_away_takes_nothing_from_what_goes_on(self):
        """The one that waits shares the folders of the one that works: on its way out it must not tidy them."""
        result = self.state.parent / "result"
        pid, terminal = pty.fork()
        if pid == 0:
            try:
                with tempfile.TemporaryDirectory(dir=self.state.parent) as folder:
                    self.ops["detach"]()
                    time.sleep(1)
                    os.write(1, b"a step\n")
                    time.sleep(1)
                    result.write_text(str(Path(folder).is_dir()))
            finally:
                os._exit(0)
        self.assertIn(self.ops["TEXT"]["detached"][:20].encode(), os.read(terminal, 4096))
        os.close(terminal)
        os.waitpid(pid, 0)
        deadline = time.monotonic() + 10
        while not result.exists() and time.monotonic() < deadline:
            time.sleep(0.1)
        self.assertEqual(result.read_text(), "True")

    @patch("os.getuid", return_value=0)
    def test_somebody_who_asks_meanwhile_reads_the_step(self, _getuid):
        self.addCleanup(os.umask, os.umask(0o077))
        with redirect_stdout(StringIO()) as said:
            self.ops["say"]("accountsData")
        step = self.ops["TEXT"]["steps"]["accountsData"]
        self.assertRegex(said.getvalue(), r"^== \d+:\d\d · " + re.escape(step))
        with patch("fcntl.flock", side_effect=BlockingIOError), patch("sys.argv", ["oiksys", "status"]), \
                self.assertRaisesRegex(SystemExit, "Maintenance in progress.*\n" + re.escape(step)):
            self.ops["main"]()

    def test_incomplete_restore_does_not_claim_the_server(self):
        source = self.state.parent / "empty.tgz"
        with tarfile.open(source, "w:gz"):
            pass
        source.chmod(0o600)
        with self.assertRaisesRegex(self.ops["OperatorError"], "incompleta"):
            self.ops["restore"](source)
        self.assertFalse(self.state.exists())

    def test_failed_flush_does_not_publish_a_restored_installation(self):
        target = self.installation()
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        self.state.rename(self.state.parent / "original")

        def fail(candidate):
            self.assertTrue((candidate / "site/roles.json").exists())
            self.assertFalse(self.state.exists())
            raise OSError("write failed")

        self.setup.__globals__.update(flush_filesystem=fail, start=self.fail)
        with self.assertRaisesRegex(OSError, "write failed"):
            self.ops["restore"](target)
        self.assertFalse(self.state.exists())

    def test_failed_release_restarts_previous_even_with_invalid_candidate_manifest(self):
        def release(path, revision):
            folder = path / "deploy/server"
            folder.mkdir(parents=True)
            (folder / "compose.yaml").touch()
            (path / "revision").write_text(revision)

        calls = []

        def record(action):
            revision = self.ops["revision"]()
            calls.append((action, revision))
            if revision == "broken":
                raise subprocess.CalledProcessError(1, ["docker", "compose", action])

        with patch("os.chown"):
            self.setup(self.args)
        release(self.state / "release", "previous")
        self.setup.__globals__.update(stage=lambda path: release(path, "broken"),
                                      compose=record, rebuild=lambda: record("start"))
        with redirect_stderr(StringIO()) as errors, self.assertRaises(subprocess.CalledProcessError):
            self.ops["switch"](False)
        self.assertIn("Returning to the previous version.", errors.getvalue())
        self.assertEqual(self.ops["revision"](), "previous")
        self.assertEqual(calls, [("down", "previous"), ("start", "broken"),
                                 ("down", "broken"), ("start", "previous")])

    def test_going_back_to_a_release_without_the_limit_of_the_list_says_what_to_do_meanwhile(self):
        """By hand, after a failed update and after an interrupted one. Between two that have it there is nothing to say."""
        def release(path, revision, limited):
            (path / "deploy/server").mkdir(parents=True)
            (path / "deploy/server/compose.yaml").touch()
            (path / "revision").write_text(revision)
            if limited:
                (path / "src/migrations").mkdir(parents=True)
                (path / "src/migrations/40_clients_list.sql").touch()

        def rebuild():
            if self.ops["revision"]() == "broken":
                raise subprocess.CalledProcessError(1, ["docker"])

        with patch("os.chown"):
            self.setup(self.args)
        self.assertTrue((SERVER.parent.parent / "src/migrations/40_clients_list.sql").is_file())
        self.setup.__globals__.update(stage=lambda path: release(path, "broken", True), clean_images=lambda: None,
                                      compose=lambda *args: None, rebuild=rebuild)
        current, previous = self.state / "release", self.state / "previous"
        for way, before, said in (("rollback", False, True), ("rollback", True, False), ("fails", False, True),
                                  ("fails", True, False), ("cut", False, True), ("cut", True, False)):
            with self.subTest(way=way, before=before), redirect_stdout(StringIO()) as output, redirect_stderr(StringIO()):
                for name in ("release", "previous", "recovery"):
                    shutil.rmtree(self.state / name, ignore_errors=True)
                if way == "rollback":
                    release(current, "new", True)
                    release(previous, "old", before)
                    self.ops["switch"](True)
                elif way == "fails":
                    release(current, "old", before)
                    with self.assertRaises(subprocess.CalledProcessError):
                        self.ops["switch"](False)
                else:
                    release(current, "new", True)
                    release(self.state / "recovery", "old", before)
                    (self.state / "maintenance").write_text("update")
                    self.ops["repair"]()
                self.assertEqual(self.ops["revision"](), "old")
                self.assertEqual(output.getvalue().count("no mira la lista «Clientes»"), int(said))
        # The sentence names the list as the release that goes on names it.
        settings = json.loads((self.site / "site.json").read_text())
        settings["installation"]["clientNoun"] = {"singular": "alumna", "plural": "alumnas", "gender": "f"}
        (self.site / "site.json").write_text(json.dumps(settings))
        for knows, names in ((True, ("Alumnas", "Todas las alumnas")), (False, ("Clientes", "Todos los clientes"))):
            for name in ("release", "previous"):
                shutil.rmtree(self.state / name, ignore_errors=True)
            release(current, "new", True)
            release(previous, "old", False)
            if knows:
                (previous / "public/_frame/v1").mkdir(parents=True)
                (previous / "public/_frame/v1/client-words.js").touch()
            with redirect_stdout(StringIO()) as output:
                self.ops["switch"](True)
            for name in names:
                self.assertIn(f"«{name}»", output.getvalue())

    def application_host(self):
        module = self.ops["applications"]
        with patch("os.chown"):
            self.setup(self.args)
        operator = self.state / "release" / module.OPERATOR
        operator.parent.mkdir(parents=True)
        operator.touch()
        # Exercise the actual catalogue in the local Node installation without Docker.
        original = subprocess.check_output

        def node(command):
            directory = command[command.index("-v") + 1].split(":")[0]
            if command[-2:] == ["key", "new"]:
                target = next(part for part in command if part.endswith(":/identity"))
                (Path(target.split(":")[0]) / "signing").write_text("key")
                return json.dumps({"kty": "RSA", "kid": "installation", "n": secrets.token_hex(8)}).encode()
            self.assertEqual(command[-2], "routes")
            return original(["node", SERVER / "application.mjs", *command[-2:]],
                            env={**os.environ, "OIKSYS_INSTALLATION_DIR": directory}, stderr=subprocess.PIPE)

        docker = patch("subprocess.check_output", side_effect=node)
        docker.start()
        self.addCleanup(docker.stop)
        args = SimpleNamespace(action="add-app", directory=self.state.parent / "cuts", roles=["admin", "member"],
                               outside=None, private_outside=False)
        shutil.copytree(SERVER / "test/cuts", args.directory)
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        return module, args

    def test_application_digest_matches_the_kit_and_checks_the_staged_copy(self):
        module, args = self.application_host()
        reviewed = subprocess.run(["node", "--input-type=module", "-e",
                                   "import { bundleDigest } from './src/tool-registry.mjs';"
                                   "console.log(await bundleDigest(process.argv[1]))", args.directory],
                                  cwd=REPO, check=True, text=True, capture_output=True)
        self.assertEqual(args.digest, reviewed.stdout.strip())
        with patch("os.getuid", return_value=1000), patch("sys.argv", ["oiksys", "review-app", str(args.directory)]), \
                redirect_stdout(StringIO()) as output:
            self.ops["main"]()
        self.assertIn(args.digest, output.getvalue())
        copy = module.copy_server

        def changed(source, target):
            copy(source, target)
            (target / "index.mjs").write_text("changed")

        with patch.object(module, "copy_server", changed), self.assertRaisesRegex(ValueError, "SHA-256"):
            module.prepare(self.state, "test", args)
        for file in (args.directory / module.MANIFEST, args.directory / "server/index.html"):
            before = file.read_bytes()
            file.write_bytes(before + b" ")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                module.prepare(self.state, "test", args)
            file.write_bytes(before)
        self.assertEqual(module.installed(self.state), [])

    @patch("os.fchown")
    @patch("os.chown")
    def test_only_an_application_of_the_running_release_needs_no_digest(self, *_):
        module, args = self.application_host()
        expected, args.digest = args.digest, ""
        # A variable that nobody filled is not the same as leaving the option out.
        with self.assertRaisesRegex(ValueError, "Check with the reviewer"):
            module.prepare(self.state, "test", args)
        args.digest = None
        with self.assertRaisesRegex(ValueError, "does not come with the running release. Supply --digest"):
            module.prepare(self.state, "test", args)
        released = self.state / "release/deploy/cuts"
        shutil.copytree(args.directory, released)
        page = args.directory / "server/index.html"
        original = page.read_bytes()
        page.write_bytes(original + b" ")
        with self.assertRaisesRegex(ValueError, "not the ones of the running release, test"):
            module.prepare(self.state, "test", args)
        self.assertEqual(module.installed(self.state), [])
        page.write_bytes(original)
        with redirect_stdout(StringIO()) as output:
            module.prepare(self.state, "test", args)
        self.assertIn(f"running release test. SHA-256 {expected}", output.getvalue())
        # What is installed is still checked against it after an interruption.
        self.assertEqual(module.read(self.state / ".application-change/plan")["digest"], expected)
        module.apply(self.state, lambda *cmd: None)
        for folder in (released, args.directory):
            manifest = folder / module.MANIFEST
            manifest.write_text(json.dumps({**module.read(manifest), "version": "1.0.1"}))
            args.action, args.id = "update-app", "cuts"
            if folder == released:
                args.digest = None
                with self.assertRaisesRegex(ValueError, "not the ones of the running release"):
                    module.prepare(self.state, "test", args)
        with redirect_stdout(StringIO()):
            module.prepare(self.state, "test", args)
        self.assertEqual(module.read(self.state / ".application-change/site/modules/cuts" / module.MANIFEST)["version"], "1.0.1")

    @patch("os.fchown")
    @patch("os.chown")
    def test_application_restart_checks_the_pending_package(self, *_):
        module, args = self.application_host()
        module.prepare(self.state, "test", args)
        (self.state / ".application-change/package/server/index.mjs").write_text("changed")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            module.apply(self.state, self.fail)
        self.assertEqual(module.installed(self.state), [])

    @patch("os.fchown")
    @patch("os.chown")
    def test_start_abandons_an_unreadable_add_at_each_rename(self, *_):
        module, args = self.application_host()
        state = self.state
        pending = state / ".application-change"
        marker = state / "maintenance"
        calls = []
        self.setup.__globals__.update(compose=lambda *cmd: calls.append(cmd), rebuild=lambda: calls.append("rebuilt"))
        for stage in ("staged", "missing-site", "package", "manifest", "published"):
            with self.subTest(stage=stage):
                calls.clear()
                module.prepare(state, "test", args)
                marker.write_text("application")
                if stage == "staged":
                    (pending / "package/server/index.mjs").write_bytes(b"")
                elif stage == "missing-site":
                    shutil.rmtree(pending / "site")
                elif stage == "package":
                    (pending / "stopped").touch()
                    (pending / "package").rename(state / "applications/cuts")
                    (state / "applications/cuts/server/index.mjs").unlink()
                else:
                    module.apply(state, lambda *cmd: None)
                    (state / "site/modules/cuts" / module.MANIFEST).write_bytes(b"")
                    if stage == "published":
                        (state / module.OVERLAY).write_text(json.dumps({"services": {"app-cuts": {}}}))
                        (state / "applications/cuts/data/record").write_text("keep")
                with patch("subprocess.run"), redirect_stdout(StringIO()) as output:
                    self.ops["repair"]()
                self.assertIn("Cancelled installation of cuts", output.getvalue())
                self.assertEqual("revoke" in str(calls), stage == "published")
                self.assertEqual(calls[-1], "rebuilt")
                self.assertFalse(marker.exists() or pending.exists())
                self.assertFalse((state / "site/modules/cuts").exists())
                self.assertEqual(module.installed(state), [])
                self.assertEqual(module.policy(self.site), {})
        self.assertEqual([p.read_text() for p in (state / "retired").glob("*/record")], ["keep"])

    @patch("os.fchown")
    @patch("os.chown")
    def test_interrupted_cancellation_does_not_retry_the_damaged_server(self, *_):
        module, args = self.application_host()
        module.prepare(self.state, "test", args)
        pending = self.state / ".application-change"
        (pending / "package/server/index.mjs").write_bytes(b"")
        (self.state / "maintenance").write_text("application")
        def stop(*cmd):
            raise InterruptedError()

        self.setup.__globals__.update(rebuild=lambda: [], compose=stop)
        with redirect_stdout(StringIO()), self.assertRaises(InterruptedError):
            self.ops["repair"]()
        self.assertTrue(module.read(pending / "plan")["cancelled"])
        self.setup.__globals__.update(compose=lambda *cmd: None)
        with redirect_stdout(StringIO()):
            self.ops["repair"]()
        self.assertFalse((self.state / "maintenance").exists())
        self.assertEqual(module.installed(self.state), [])

    @patch("os.fchown")
    @patch("os.chown")
    def test_sync_failure_cannot_publish_an_add_or_confirm_an_update(self, *_):
        module, args = self.application_host()
        state, marker = self.state, self.state / "maintenance"
        calls = []
        self.setup.__globals__.update(revision=lambda: "test", detach=lambda: None, compose=lambda *cmd: calls.append(cmd))
        with patch.object(module, "flush_filesystem", side_effect=OSError("write failed")), self.assertRaises(OSError):
            self.ops["change_application"](args)
        self.assertEqual(calls, [])
        self.assertFalse(marker.exists())
        module.prepare(state, "test", args)
        module.apply(state, lambda *cmd: None)
        data = state / "applications/cuts/data/record"
        data.write_text("old")
        manifest = args.directory / module.MANIFEST
        manifest.write_text(json.dumps({**module.read(manifest), "version": "1.0.1"}))
        args.action, args.id = "update-app", "cuts"
        args.digest = module.digest(manifest.read_bytes(), args.directory / "server")
        original = subprocess.run

        def probe(command, **options):
            if command[0] == "docker":
                data.write_text("migrated")
                return subprocess.CompletedProcess(command, 0)
            return original(command, **options)

        def sync(path):
            if path == state and data.read_text() == "migrated":
                self.assertEqual(marker.read_text(), "application-update")
                self.assertTrue((state / ".application-change/original/data/record").is_file())
                raise OSError("write failed")

        with patch.object(module, "flush_filesystem", side_effect=sync), patch("subprocess.run", side_effect=probe), \
                redirect_stdout(StringIO()), self.assertRaisesRegex(OSError, "write failed"):
            self.ops["change_application"](args)
        self.assertEqual(data.read_text(), "old")
        self.assertFalse(marker.exists())
        self.assertEqual(module.read(self.site / "modules/cuts" / module.MANIFEST)["version"], "1.0.0")

    def test_refuse_an_engine_that_silently_supplies_a_gateway(self):
        module = self.ops["applications"]
        for gateway in ("", "172.20.0.1"):
            with patch("subprocess.run") as run, patch("subprocess.check_output",
                                                      return_value=json.dumps([{"Gateway": gateway}])):
                if gateway:
                    with self.assertRaisesRegex(ValueError, "isolated"):
                        module.require_isolation()
                else:
                    module.require_isolation()
                self.assertEqual(run.call_args.args[0][:3], ["docker", "network", "rm"])

    @patch("os.fchown")
    @patch("os.chown")
    def test_status_survives_a_file_disappearing_during_du(self, *_):
        module, args = self.application_host()
        module.prepare(self.state, "test", args)
        module.apply(self.state, lambda *cmd: None)
        results = [subprocess.CompletedProcess([], 1, "1234 partial"), subprocess.CompletedProcess([], 0, "running 0 false")]
        with patch("subprocess.run", side_effect=results), redirect_stdout(StringIO()) as output:
            module.status(self.state)
        self.assertIn("Application cuts disk usage unavailable", output.getvalue())
        self.assertIn("Free on the installation filesystem", output.getvalue())

    def test_application_checks_before_touching_the_portal(self):
        module, args = self.application_host()
        roles = (self.site / "roles.json").read_bytes()
        for invalid in (["client"], ["absent"], ["member", "member"]):
            args.roles = invalid
            with self.assertRaisesRegex(ValueError, "admin, member"):
                module.prepare(self.state, "test", args)
        args.roles = ["member"]
        (args.directory / "server/link").symlink_to(self.site)
        with self.assertRaisesRegex(ValueError, "server/link"):
            module.prepare(self.state, "test", args)
        self.assertEqual((self.site / "roles.json").read_bytes(), roles)
        self.assertFalse((self.site / "modules").exists())
        self.assertEqual(module.installed(self.state), [])

    @patch("os.fchown")
    @patch("os.chown")
    def test_application_update_restores_the_original_even_after_a_partial_swap(self, *_):
        module, args = self.application_host()
        state = self.state
        pending = state / ".application-change"
        current = state / "applications/cuts"
        manifest = args.directory / module.MANIFEST
        installed = self.site / "modules/cuts" / module.MANIFEST
        calls = []
        record = lambda *call: calls.append(call)
        module.prepare(state, "test", args)
        module.apply(state, record)
        (current / "data/record").write_text("original")
        before = installed.read_bytes()
        args.action, args.id = "update-app", "cuts"
        value = module.read(manifest)

        def prepare(**fields):
            manifest.write_text(json.dumps({**value, **fields}))
            args.digest = module.digest(manifest.read_bytes(), args.directory / "server")
            module.prepare(state, "test", args)

        with self.assertRaisesRegex(ValueError, "same manifest"):
            prepare(datos_propios=None)
        args.id = "other"
        with self.assertRaisesRegex(ValueError, "matching"):
            prepare(version="1.0.1")
        args.id = "cuts"
        for stage in ("copy", "moved", "swapped", "confirmed"):
            prepare(version="1.0.1")
            if stage != "copy":
                current.rename(pending / "original")
            if stage in ("swapped", "confirmed"):
                (pending / "package").rename(current)
                (current / "data").mkdir()
                (current / "data/record").write_text("modified")
                installed.write_bytes(manifest.read_bytes())
            confirmed = stage == "confirmed"
            self.setup.__globals__.update(compose=record, revision=lambda: "test")
            (state / "maintenance").write_text("application-ready" if confirmed else "application-update")
            with redirect_stdout(StringIO()):
                self.ops["repair"]()
            self.assertEqual(installed.read_bytes(), manifest.read_bytes() if confirmed else before)
            self.assertEqual((current / "data/record").read_text(), "modified" if confirmed else "original")
            self.assertFalse(pending.exists())
            self.assertFalse((state / "maintenance").exists())
        self.assertNotIn("revoke", str(calls))

    def test_the_day_of_the_company_is_checked_without_applications_too(self):
        # The portal takes it from there: with a zone that does not exist it would not start.
        module, _args = self.application_host()
        self.assertEqual(module.configure(self.state, "test"), [])
        file = self.site / "site.json"
        file.write_text(file.read_text().replace("Atlantic/Canary", "Canarias"))
        with self.assertRaisesRegex(ValueError, "Unknown time zone Canarias"):
            module.configure(self.state, "test")

    @patch("os.fchown")
    @patch("os.chown")
    def test_application_retry_and_retirement_leave_the_second_service_intact(self, *_):
        module, args = self.application_host()
        state = self.state
        calls = []
        record = lambda *args: calls.append(args)
        module.prepare(state, "test", args)
        module.apply(state, record)
        module.apply(state, record)
        self.assertEqual(calls, [("rm", "-sf", "proxy", "portal")])
        keys = state / "identity"
        keys.mkdir()
        for file in ("signing", "public.jwk"):
            (keys / file).write_text("placeholder")
        # A conflicting path or name is refused while the first service remains available.
        with self.assertRaises(ValueError):
            module.prepare(state, "test", args)
        manifest = args.directory / module.MANIFEST
        value = module.read(manifest)
        value.update(nombre="reserve", titulo="Reservas", interfaz={"menu": False}, datos_propios=None)
        manifest.write_text(json.dumps(value))
        args.digest = module.digest(manifest.read_bytes(), args.directory / "server")
        with self.assertRaises(ValueError):
            module.prepare(state, "test", args)
        manifest.write_text(json.dumps(value).replace("/cortes/", "/reservas/"))
        args.digest = module.digest(manifest.read_bytes(), args.directory / "server")
        module.prepare(state, "test", args)
        module.apply(state, record)
        module.configure(state, "test")
        self.ops["cold"].check_applications(state)
        self.assertIn("import application reserve reservas /api/reservas/salud 2\n",
                      (state / "routes/routes.caddy").read_text())
        started = module.read(state / module.OVERLAY)["services"]
        self.assertEqual([started["app-" + name]["environment"]["TZ"] for name in ("cuts", "reserve")], ["Atlantic/Canary"] * 2)
        # A zone somebody wrote badly afterwards is refused before any service stops.
        file, written = self.site / "site.json", (self.site / "site.json").read_text()
        file.write_text(written.replace("Atlantic/Canary", "Canarias"))
        for step in (lambda: module.configure(state, "test"),
                     lambda: module.prepare(state, "test", SimpleNamespace(action="remove-app", id="cuts"))):
            with self.assertRaisesRegex(ValueError, "Unknown time zone Canarias"):
                step()
        # Installations made before the zone was asked for.
        file.write_text(written.replace('"timeZone": "Atlantic/Canary", ', ""))
        self.assertEqual(module.time_zone(self.site), "Europe/Madrid")
        file.write_text(written)
        services = module.read(keys / "services")
        self.assertEqual(set(services), {"cuts", "reserve"})
        self.assertNotEqual(services["cuts"]["token_sha256"], services["reserve"]["token_sha256"])
        data = state / "applications/cuts/data"
        data.rename(state / "saved")
        with self.assertRaises(ValueError):
            self.ops["cold"].check_applications(state)
        (state / "saved").rename(data)
        (data / "example").write_text("one")
        module.prepare(state, "test", SimpleNamespace(action="remove-app", id="cuts"))
        with patch("subprocess.run"), redirect_stdout(StringIO()):
            module.apply(state, record)
            module.apply(state, record)
        module.configure(state, "test")
        self.ops["cold"].check_applications(state)
        self.assertEqual(len([c for c in calls if "revoke" in c]), 1)
        self.assertEqual(module.read(keys / "services"), {"reserve": services["reserve"]})
        self.assertEqual([p.read_text() for p in (state / "retired").glob("*/example")], ["one"])
        self.assertNotIn("cuts", (state / module.OVERLAY).read_text())
        withdrawn = (state / "caddy/withdrawn/cortes.caddy").read_text()
        self.assertIn("/api/cortes/* /cortes /cortes/*", withdrawn)
        self.assertIn("respond 404", withdrawn)
        self.assertEqual(set(module.policy(self.site)), {"reserve"})

    def going_out(self):
        """A company with an application that goes out, just installed, and somebody connected in it."""
        module, args = self.application_host()
        program = self.state / "release" / self.way_out.PROGRAM
        program.parent.mkdir(parents=True)
        program.touch()
        args.directory, args.outside = REPO / "deploy/plane-tasks", "https://plane.example.test/demo"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        return module, args

    def connected(self, *people, state="connected"):
        """What the way out leaves (deploy/server/way-out/keep.mjs)."""
        name = "plane-tasks"
        with closing(sqlite3.connect(self.state / "way-out" / name / "accounts.db")) as db, db:
            db.executescript("""CREATE TABLE IF NOT EXISTS people (person TEXT, email TEXT, state TEXT, since INTEGER);
                CREATE TABLE IF NOT EXISTS outside (n INTEGER PRIMARY KEY, email TEXT, at INTEGER); CREATE TABLE IF NOT EXISTS rounds (one INTEGER, at INTEGER);""")
            for person in people:
                db.execute("INSERT INTO people VALUES (?, ?, ?, 1798455600000)", (person, person + "@example.test", state))
                (self.way_out.KEYS / name / person).write_text("marked key")

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_mail_goes_out_by_its_own_program_to_a_mail_server_and_nowhere_else(self, *_):
        module, args = self.application_host()
        text = self.way_out.TEXT
        args.directory = REPO / "deploy/mail"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        for program in (self.way_out.PROGRAM, self.way_out.MAIL):
            for args.outside, reason in ((None, "needsAddress"), ("https://mail.example.test", "onlyImaps"), ("imaps://mail.example.test", "updateFirst")):
                if reason == "updateFirst" and program == self.way_out.MAIL:
                    continue
                with self.subTest(outside=args.outside), self.assertRaisesRegex(ValueError, re.escape(text[reason])):
                    module.prepare(self.state, "test", args)
            file = self.state / "release" / program
            file.parent.mkdir(parents=True)
            file.touch()
        for args.outside in ("imaps://10.0.0.1", "imaps://mail.example.test/inbox", "imaps://marta@mail.example.test", "imaps://mail.example.test:70000"):
            with self.subTest(outside=args.outside), redirect_stdout(StringIO()), redirect_stderr(StringIO()), self.assertRaises((ValueError, StopIteration)):
                module.prepare(self.state, "test", args)
        # Without encryption, only in a rehearsal, which is what this installation is.
        with self.assertRaisesRegex(ValueError, "imaps://"):
            self.way_out.accept(module.read(args.directory / module.MANIFEST), "imap://mail.example.test", False, self.state / "release", private_outside=False, current={})
        args.outside = "imaps://mail.example.test"
        with redirect_stdout(StringIO()) as output:
            module.prepare(self.state, "test", args)
        said = " ".join(output.getvalue().replace("| ", "").split())
        for line in (text["mailGoes"].format(program="Correo", address=args.outside), text["mailKey"], text["mailReply"], text["mailWrite"], text["ofPerson"], text["outsideFields"].format(fields="name, address, subject, text, attachments").strip(), text["optIn"]):
            self.assertIn(" ".join(line.split()), said)
        module.apply(self.state, MagicMock())
        module.configure(self.state, "test")
        service = module.read(self.state / module.OVERLAY)["services"]["way-out-mail"]
        self.assertIn(self.way_out.MAIL, service["command"][-1])
        self.assertEqual(service["environment"]["OIKSYS_OUTSIDE"], args.outside)
        # What its keep leaves (deploy/server/mail-out/keep.mjs) is told when it is taken out, copied or cut.
        with closing(sqlite3.connect(self.state / "way-out/mail/accounts.db")) as db, db:
            db.executescript("""CREATE TABLE mailboxes (id TEXT); CREATE TABLE people (email TEXT, state TEXT, since INTEGER); CREATE TABLE outside (n INTEGER PRIMARY KEY, email TEXT, at INTEGER);
                CREATE TABLE rounds (one INTEGER, at INTEGER); INSERT INTO people VALUES ('marta@example.test', 'connected', 1798455600000);""")
        lines = self.way_out.write_left(self.state, "mail", self.state / "left")
        self.assertEqual(lines[0], text["mailLeft"].format(name="mail"))
        self.assertIn("marta@example.test", lines[1])
        with redirect_stdout(StringIO()) as output:
            self.way_out.warn_restored(self.state)
            self.way_out.warn_door(self.state, module.policy(self.site))
        self.assertIn(text["mailRestored"].split("{at}")[0].format(name="mail"), output.getvalue())
        self.assertIn(text["mailDoor"].format(name="Buzón", program="Correo"), output.getvalue())
        # A version that has no way out for the mail cannot be put in the place of this one.
        (self.state / "release" / self.way_out.MAIL).unlink()
        with self.assertRaisesRegex(ValueError, "no way out for mail"):
            module.require_support(self.state / "release", self.site)

    def mail_host(self, **chosen):
        """A company that is going to install Buzón, with the release that brings a list of providers."""
        module, args = self.application_host()
        args.directory, folder = REPO / "deploy/mail", (self.state / "release" / self.way_out.MAIL).parent
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        folder.mkdir(parents=True)
        (folder / "index.mjs").touch()
        for name in ("providers.json", "pages.json"):
            shutil.copy(REPO / "deploy/server/mail-out" / name, folder)
        for key, value in chosen.items():
            setattr(args, key, value)
        return module, args

    def installed_mail(self, module, args):
        with redirect_stdout(StringIO()) as output:
            module.prepare(self.state, "test", args)
            module.apply(self.state, MagicMock())
        module.configure(self.state, "test")
        return " ".join(output.getvalue().replace("| ", "").split()), module.read(self.state / module.OVERLAY)["services"]["way-out-mail"]

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_mail_goes_to_the_list_of_the_release_and_to_more_servers_by_their_names(self, *_):
        module, args = self.mail_host()
        text, names = self.way_out.TEXT, ["IONOS", "Gmail"]
        # Nobody types a server: whoever administers chooses one of the list by its name.
        said, service = self.installed_mail(module, args)
        self.assertIn(text["mailList"].format(names=", ".join(names)), said)
        self.assertNotIn("imaps://", said)
        for page, name in zip(self.way_out.pages(self.state / "release"), ["Google", "Microsoft 365"], strict=True):
            self.assertIn(text["mailPage"].format(name=name, servers=", ".join(page["servers"])), said)
        self.assertEqual((module.policy(self.site)["mail"]["outside"], "mail" in module.policy(self.site)["mail"]), ("list", False))
        self.assertEqual((service["environment"]["OIKSYS_OUTSIDE"], "OIKSYS_MAIL" in service["environment"]), ("list", False))
        # Another one, with two servers, is accepted later, by a person at a terminal, with the same package.
        args.action, args.id = "update-app", "mail"
        mill, workshop = ["Correo del Molino", "imaps://imap.molino.test", "smtps://smtp.molino.test"], ["Taller", "imaps://correo.taller.test:1993"]
        self.confirm.reset_mock()
        with redirect_stdout(StringIO()), self.assertRaisesRegex(ValueError, "Sin confirmación"):
            args.mail = [mill]
            module.prepare(self.state, "test", args)
        self.assertNotIn("mail", module.policy(self.site)["mail"], "without a yes nothing is accepted")
        self.confirm.return_value = "sí"
        with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), patch.object(output, "isatty", return_value=True, create=True):
            module.prepare(self.state, "test", args)
        said = " ".join(output.getvalue().replace("| ", "").split())
        self.assertIn(text["mailServer"].format(name=mill[0], read=mill[1], send=mill[2]), said)
        self.assertIn(text["publicRoute"], said)
        route = module.read(self.state / module.CHANGE / "plan")
        self.assertEqual(route["additions"]["policy"], {"mail": [dict(zip(("name", "read", "send"), mill))]})
        module.put_policy(self.state, self.state / module.CHANGE, route)
        module.configure(self.state, "test")
        service = module.read(self.state / module.OVERLAY)["services"]["way-out-mail"]
        self.assertEqual(json.loads(service["environment"]["OIKSYS_MAIL"]), [dict(zip(("name", "read", "send"), mill))])
        # A second one goes behind the first, which stays as it is. The same one again is nothing new.
        manifest = module.read(args.directory / module.MANIFEST)

        def accept(*more, **other):
            return self.way_out.accept(manifest, None, True, self.state / "release", private_outside=False, current=module.policy(self.site)["mail"], mail_servers=list(more), **other)[0]
        self.assertEqual([one["name"] for one in accept(workshop, mill)["mail"]], ["Correo del Molino", "Taller"])
        self.assertEqual(accept(mill)["mail"], module.policy(self.site)["mail"]["mail"])
        # The people choose by the name, so none of them can pass for another.
        for name in ("IONOS", " ionos", "ＩＯＮＯＳ", "gmail", "google", "microsoft 365", "correo  DEL molino"):
            with self.subTest(name), self.assertRaisesRegex(ValueError, "Ese nombre ya lo tiene"):
                accept([name, "imaps://otro.example.test"])
        for name in ("IONOS\u200b", "IO\u00adNOS", "Uno\x1b[31m", "Uno\u009b31m", " "):
            with self.subTest(ascii(name)), self.assertRaisesRegex(ValueError, "signos que no se ven"):
                accept([name, "imaps://otro.example.test"])
        with self.assertRaisesRegex(ValueError, "Ese nombre ya lo tiene"):
            self.way_out.accept(manifest, "imaps://correo.taller.test", True, self.state / "release", private_outside=False, current={}, mail_servers=[["Correo.Taller.test", "imaps://otro.example.test"]])
        # Nor can two of them be the same server, which would be one for the way out. Two that only look alike are two.
        for read in (mill[1], mill[1] + ":993", "imaps://IMAP.molino.test"):
            with self.subTest(read), self.assertRaisesRegex(ValueError, "ya está aceptado, con el nombre «Correo del Molino»"):
                accept(["Otro", read, "smtps://otro.example.test"])
        self.assertEqual(len(accept(["Uno", "imaps://a.test:1993"], ["Dos", "imaps://a.test-1993"])["mail"]), 3)
        for wrong in (["Otro"], ["Otro", "imap://otro.test"], ["Otro", "https://otro.test"], ["Otro", "imaps://otro.test", "smtp://otro.test"], ["Otro", "imaps://a.test", "smtps://b.test", "x"]):
            with self.subTest(wrong), self.assertRaisesRegex(ValueError, "--mail"):
                accept(wrong)
        # What is not a name of a server does not get past the catalogue either.
        for address in ("imaps://10.0.0.1", "imaps://otro.test/inbox", "imaps://marta@otro.test", "imaps://imap.molino.test"):
            with self.subTest(address), patch.object(args, "mail", [["Otro", address]]), redirect_stdout(StringIO()), redirect_stderr(StringIO()), \
                    self.assertRaises((ValueError, StopIteration)):
                module.prepare(self.state, "test", args)
        with self.assertRaisesRegex(ValueError, re.escape(text["noMail"])):
            self.way_out.accept(module.read(REPO / "deploy/plane-tasks" / module.MANIFEST), None, True, self.state / "release", private_outside=False, current={}, mail_servers=[mill])
        # A later release that brings the name of one of ours does not stop another one.
        listed = (self.state / "release" / self.way_out.MAIL).with_name("providers.json")
        listed.write_text(json.dumps([*json.loads(listed.read_text()), {"id": "molino", "name": mill[0], "read": "imaps://imap.molino.example", "send": "smtps://smtp.molino.example", "signs": None}]))
        self.assertEqual([one["name"] for one in accept(workshop)["mail"]], ["Correo del Molino", "Taller"])
        # A release from before the list takes none of this, and says so.
        (self.state / "release" / self.way_out.MAIL).with_name("pages.json").unlink()
        self.assertEqual(self.way_out.pages(self.state / "release"), [], "one from before Google knows nothing of it")
        (self.state / "release" / self.way_out.MAIL).with_name("providers.json").unlink()
        with self.assertRaisesRegex(ValueError, re.escape(text["updateFirst"])):
            accept(workshop)

    @patch("os.fchown")
    @patch("os.chown")
    def test_private_servers_of_mail_keep_their_authority_to_themselves(self, *_):
        module, args = self.mail_host(outside="imaps://correo.taller.test", private_outside=True, mail=[["Correo del Molino", "imaps://imap.molino.test", "smtps://smtp.molino.test"]])
        folder = self.state / "private-outside/mail"
        folder.mkdir(parents=True)
        (folder / "root.crt").write_bytes(Path("/etc/ssl/certs/ca-certificates.crt").read_bytes())
        (folder / "root.crt").chmod(0o644)
        hosts = {"correo.taller.test": "10.10.30.12", "imap.molino.test": "10.10.30.13", "smtp.molino.test": "10.10.30.14"}
        # Every accepted name is there. One that nobody has accepted can wait, and nothing goes to it.
        for missing in hosts:
            (folder / "host").write_text("\n".join(f"{host} {ip}" for host, ip in hosts.items() if host != missing))
            with self.subTest(missing), redirect_stdout(StringIO()), self.assertRaisesRegex(ValueError, "salida privada"):
                module.prepare(self.state, "test", args)
        (folder / "host").write_text("\n".join(f"{host} {ip}" for host, ip in {**hosts, "luego.example.test": "10.10.30.15"}.items()))
        said, service = self.installed_mail(module, args)
        self.assertIn("Salida privada a " + ", ".join(hosts.values()), said)
        self.assertEqual(service["extra_hosts"], hosts)
        # The providers of the list are public: their names are asked for outside, and the private authority says nothing of them.
        self.assertNotIn("dns", service)
        self.assertNotIn("NODE_EXTRA_CA_CERTS", service["environment"])
        self.assertEqual(service["volumes"][-1]["target"], "/run/outside.crt")
        self.assertIn('existsSync(authority)', (REPO / self.way_out.MAIL).read_text())

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_program_with_an_mcp_is_only_its_card_and_has_one_container(self, *_):
        module, args = self.application_host()
        text = self.way_out.TEXT
        args.directory = REPO / "test-support/agency/chat-card"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        outside, page, keys = "https://mcp.chat.example.test/mcp", "https://chat.example.test", "https://keys.example.test"
        file = self.state / "release" / self.way_out.MCP
        file.parent.mkdir(parents=True)
        file.touch()
        # Every way out that the installer can start is in the image of the release.
        image = (REPO / "deploy/server/Dockerfile").read_text()
        for program in (self.way_out.PROGRAM, self.way_out.MAIL, self.way_out.MCP, self.way_out.BOT):
            folder = str(Path(program).parent)
            self.assertIn(f"\nCOPY {folder} {folder}\n", image)
        for args.outside, args.sign_in, reason in ((outside, None, "needsSignIn"), (None, [page], "needsAddress"), (outside, ["ftp://chat.example.test"], "onlyHttps")):
            with self.subTest(reason), self.assertRaisesRegex(ValueError, re.escape(text[reason])):
                module.prepare(self.state, "test", args)
        # A whole address where only a name is accepted, a number, or three of them.
        for args.outside, args.sign_in in ((outside, [page + "/oauth"]), ("https://10.0.0.1/mcp", [page]), (outside, [page, keys, "https://other.example.test"]), (outside + "?a=b", [page])):
            with self.subTest(args.sign_in), redirect_stdout(StringIO()), redirect_stderr(StringIO()), self.assertRaises((ValueError, StopIteration)):
                module.prepare(self.state, "test", args)
        args.outside, args.sign_in = outside, [page, keys]
        with redirect_stdout(StringIO()) as output:
            module.prepare(self.state, "test", args)
        said = " ".join(output.getvalue().replace("| ", "").split())
        for line in (text["mcpGoes"].format(program="Canales", address=outside, sign_in=f"{page} y {keys}"), text["mcpKey"].format(program="Canales"), text["mcpSay"].format(program="Canales"),
                     text["mcpWrites"].format(words="Escribir un mensaje en un canal", name="slack_send_message"), text["mcpReads"].format(words="Leer los mensajes de un canal", name="slack_read_channel")):
            self.assertIn(" ".join(line.split()), said)
        module.apply(self.state, MagicMock())
        self.assertEqual(sorted(file.name for file in (self.state / "applications/canales").iterdir()), ["credential"])
        module.configure(self.state, "test")
        overlay = module.read(self.state / module.OVERLAY)
        self.assertNotIn("way-out-canales", overlay["services"])
        service = overlay["services"]["app-canales"]
        self.assertIn(self.way_out.MCP, service["command"][-1])
        self.assertEqual((service["environment"]["OIKSYS_OUTSIDE"], service["environment"]["OIKSYS_SIGN_IN"]), (outside, f"{page} {keys}"))
        self.assertEqual(service["networks"], {"app-canales": {"aliases": ["way-out"]}, "out-canales": {}})
        self.assertEqual(module.services(self.state, "canales"), ["gateway-canales", "app-canales"])
        # A copy is only made, and only restored, if this says that the installation is whole. A server that nobody reviewed is not of a card.
        module.catalogue(self.site, "test", module.installed(self.state))
        self.ops["cold"].check_applications(self.state)
        added = self.state / "applications/canales/server/index.mjs"
        added.parent.mkdir()
        added.touch()
        with self.assertRaises(ValueError):
            self.ops["cold"].check_applications(self.state)
        shutil.rmtree(added.parent)
        # The addresses are of the keys that are kept: they do not change.
        manifest = module.read(args.directory / module.MANIFEST)
        with self.assertRaisesRegex(ValueError, re.escape(text["sameAddress"])):
            self.way_out.accept(manifest, None, False, self.state / "release", private_outside=False, current=module.policy(self.site)["canales"], sign_in=[page])
        # In a private network, each name that is called has its line. The one that only a browser opens does not.
        folder = self.state / "private-outside/canales"
        folder.mkdir(parents=True)
        (folder / "root.crt").write_bytes(b"x")
        policy = {"outside": outside, "sign_in": [page, keys], "private_outside": True}
        with patch.object(self.way_out, "certificate_digest", return_value="d"):
            (folder / "host").write_text("mcp.chat.example.test 172.17.0.1\nkeys.example.test 172.17.0.1\n")
            self.assertEqual(self.way_out.private_target(self.state, "canales", policy)[0], {"mcp.chat.example.test": "172.17.0.1", "keys.example.test": "172.17.0.1"})
            for wrong in ("mcp.chat.example.test 172.17.0.1\n", "mcp.chat.example.test 172.17.0.1\nkeys.example.test 8.8.8.8\n", "mcp.chat.example.test 172.17.0.1\nkeys.example.test 172.17.0.1\nchat.example.test 172.17.0.1\n"):
                (folder / "host").write_text(wrong)
                with self.subTest(wrong), self.assertRaises(ValueError):
                    self.way_out.private_target(self.state, "canales", policy)
        # Another card of the same program is read whole again, and what the installer cannot compare is refused.
        other = deepcopy(manifest)
        other["version"] = "1.1.0"
        other["servidor"]["mcp"]["actions"]["slack_read_thread"] = {"words": "Leer una conversación", "writes": False}
        _, routes, changes = module.additions(manifest, other)
        self.assertEqual(routes, [])
        self.assertIn(text["mcpReads"].format(words="Leer una conversación", name="slack_read_thread"), changes.texts)
        other["servidor"]["salud"] = "/api/canales/other"
        with self.assertRaises(ValueError):
            module.additions(manifest, other)
        (self.state / "release" / self.way_out.MCP).unlink()
        with self.assertRaisesRegex(ValueError, "no way out for canales"):
            module.require_support(self.state / "release", self.site)

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_bot_of_the_company_is_only_its_card_and_what_is_called_is_one_name(self, *_):
        module, args = self.application_host()
        text = self.way_out.TEXT
        args.directory = REPO / "deploy/telegram"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        outside, page = "https://api.telegram.example.test", "https://t.example.test"
        file = self.state / "release" / self.way_out.BOT
        file.parent.mkdir(parents=True)
        file.touch()
        for args.outside, args.sign_in, reason in ((outside, None, "botSignIn"), (outside, [page, outside], "botSignIn"), (None, [page], "needsAddress"), (outside, ["ftp://t.example.test"], "onlyHttps")):
            with self.subTest(reason), self.assertRaisesRegex(ValueError, re.escape(text[reason])):
                module.prepare(self.state, "test", args)
        # A path behind the name would be read as part of the address with the key.
        for args.outside, args.sign_in in ((outside + "/v1", [page]), (outside, [page + "/bot"]), ("https://10.0.0.1", [page]), (outside, [outside])):
            with self.subTest(args.outside), redirect_stdout(StringIO()), redirect_stderr(StringIO()), self.assertRaises((ValueError, StopIteration)):
                module.prepare(self.state, "test", args)
        args.outside, args.sign_in = outside, [page]
        with redirect_stdout(StringIO()) as output:
            module.prepare(self.state, "test", args)
        said = " ".join(output.getvalue().replace("| ", "").split())
        for line in (text["botGoes"].format(program="Telegram", address=outside, sign_in=page), text["botDoes"].format(program="Telegram"), text["botReads"], text["botKey"].format(program="Telegram"), text["botSay"].format(program="Telegram")):
            self.assertIn(" ".join(line.split()), said)
        module.apply(self.state, MagicMock())
        module.configure(self.state, "test")
        self.assertEqual(module.policy(self.site)["telegram"]["sign_in"], [page, outside])
        service = module.read(self.state / module.OVERLAY)["services"]["app-telegram"]
        self.assertIn(self.way_out.BOT, service["command"][-1])
        self.assertEqual((service["environment"]["OIKSYS_OUTSIDE"], service["environment"]["OIKSYS_SIGN_IN"]), (outside, f"{page} {outside}"))
        self.assertEqual(module.services(self.state, "telegram"), ["gateway-telegram", "app-telegram"])
        # A copy is only made, and only restored, if this says that the installation is whole. A server that nobody reviewed is not of a card.
        module.catalogue(self.site, "test", module.installed(self.state))
        self.ops["cold"].check_applications(self.state)
        added = self.state / "applications/telegram/server/index.mjs"
        added.parent.mkdir()
        added.touch()
        with self.assertRaises(ValueError):
            self.ops["cold"].check_applications(self.state)
        shutil.rmtree(added.parent)
        # It has no page in the menu, and the one of its key is served all the same.
        routes = (self.state / "routes/routes.caddy").read_text()
        self.assertIn("import key telegram telegram\n", routes)
        self.assertNotIn(" /telegram/*", routes)
        manifest, current = module.read(args.directory / module.MANIFEST), module.policy(self.site)["telegram"]
        accept = lambda **more: self.way_out.accept(manifest, None, False, self.state / "release", private_outside=False, current=current, **more)
        self.assertEqual(accept()[0], {"outside": outside, "sign_in": [page, outside]})
        self.assertEqual(accept(sign_in=[page])[0], accept()[0])
        with self.assertRaisesRegex(ValueError, re.escape(text["sameAddress"])):
            accept(sign_in=["https://other.example.test"])
        # In a private network only the name that is called has its line.
        folder = self.state / "private-outside/telegram"
        folder.mkdir(parents=True)
        (folder / "root.crt").write_bytes(b"x")
        with patch.object(self.way_out, "certificate_digest", return_value="d"):
            (folder / "host").write_text("api.telegram.example.test 172.17.0.1\n")
            self.assertEqual(self.way_out.private_target(self.state, "telegram", {**current, "private_outside": True})[0], {"api.telegram.example.test": "172.17.0.1"})
        # Another way of saying how the bot is made is read whole, and nothing else of the card can change with it.
        other = deepcopy(manifest)
        other["version"] = "1.1.0"
        other["servidor"]["bot"]["steps"] = ["Abre @BotFather."]
        self.assertIn("Abre @BotFather.", module.additions(manifest, other)[2].texts)
        other["servidor"]["protegida"] = "/api/telegram/other"
        with self.assertRaises(ValueError):
            module.additions(manifest, other)
        # Its key is still good there when it is taken out, also if nobody had linked theirs.
        keep = self.state / self.way_out.KEEP / "telegram"
        keep.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(keep / "accounts.db")) as db:
            db.executescript("""CREATE TABLE bot (one INTEGER, state TEXT); CREATE TABLE registration (one INTEGER, id TEXT, client TEXT, since INTEGER); CREATE TABLE rounds (one INTEGER, at INTEGER);
                CREATE TABLE people (email TEXT, since INTEGER, state TEXT); CREATE TABLE outside (email TEXT, at INTEGER);""")
            db.commit()
            left = self.state / "retired/telegram-keys"
            self.assertEqual(self.way_out.write_left(self.state, "telegram", left), [])
            db.execute("INSERT INTO registration VALUES (1, 'a', '{}', 0)")
            db.commit()
            self.assertEqual(self.way_out.write_left(self.state, "telegram", left), [text["botLeft"].format(name="telegram")])
        with redirect_stdout(StringIO()) as output:
            self.way_out.warn_restored(self.state)
            self.way_out.warn_door(self.state, module.policy(self.site))
        self.assertIn(text["botRestored"].format(name="telegram"), output.getvalue())
        self.assertIn(text["botDoor"].format(name="Telegram", program="Telegram"), output.getvalue())

    def test_wrapped_package_rows_stay_marked_and_the_count_precedes_the_question(self):
        module, args = self.going_out()
        original = module.read(args.directory / module.MANIFEST)
        del original["interfaz"]["inicio"]
        candidate = module.read(args.directory / module.MANIFEST)
        candidate["acceso"]["acciones"]["borrar"] = "Borrar tareas"
        candidate["descripcion"] = "Mis tareas." + " " * 70 + "No se añade ningún permiso." + "\u00a0" * 60 + self.way_out.TEXT["pause"]
        candidate["servidor"]["salida"]["clave"]["pasos"] = [f"{i} " + "日" * 240 for i in range(6)]
        actions, routes, changes = module.additions(original, candidate)
        for width in (80, 40):
            with self.subTest(width=width), redirect_stdout(StringIO()) as output, \
                    patch("os.get_terminal_size", return_value=os.terminal_size((width, 24))), \
                    patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
                def refuse(question):
                    lines = output.getvalue().splitlines()
                    self.assertEqual(lines[-1], "Permisos nuevos: 1  Lugares: 1  Textos: 1  Pasos: 6  Lecturas: 0  Cambios de agentes: 0  Rutas: 0")
                    self.assertEqual(lines.count(self.way_out.TEXT["pause"]), 1)
                    self.assertGreater(len(lines), 24)
                    for line in lines[:-1]:
                        if line.startswith("| "):
                            self.assertLessEqual(len(line) + line.count("日"), width)
                        else:
                            self.assertIn(line, self.way_out.TEXT.values())
                    marked = "".join(line[2:] for line in lines if line.startswith("| "))
                    self.assertIn(candidate["descripcion"], marked)
                    self.assertIn("Borrar tareas", marked)
                    self.assertEqual(marked.count("日"), 1440)
                    return "no"

                self.confirm.side_effect = refuse
                with self.assertRaisesRegex(ValueError, "Sin confirmación"):
                    module.confirm_update(candidate, args.outside, actions, routes, {}, changes, original)

    def test_first_way_out_shows_every_step_and_adding_tasks_to_home_explains_what_it_does(self):
        module, args = self.going_out()
        original = module.read(args.directory / module.MANIFEST)
        del original["interfaz"]["inicio"], original["servidor"]["salida"], original["agent_operations"]
        candidate = module.read(args.directory / module.MANIFEST)
        actions, routes, changes = module.additions(original, candidate)
        with redirect_stdout(StringIO()) as output, self.assertRaisesRegex(ValueError, "Sin confirmación"):
            module.confirm_update(candidate, args.outside, actions, routes, module.read_keys(candidate), changes, original)
        said = unwrapped(output.getvalue())
        self.assertIn("terminar una fila si la aplicación lo ofrece y hay permiso", said)
        self.assertIn("propuestas de los agentes", said)
        self.assertIn("no podrán quitar ni mover", said)
        outside = candidate["servidor"]["salida"]
        for n, step in enumerate(outside["clave"]["pasos"], 1):
            self.assertEqual(said.count(f"{n}. {step}"), 1)
        # What agents read and change in Tareas grows with it: here it only has to be counted well.
        operations = candidate["agent_operations"]
        changing = sum(op["tipo"] == "accion" for op in operations)
        self.assertIn(f"Pasos: 6  Lecturas: {len(operations) - changing}  Cambios de agentes: {changing}  Rutas: {len(outside['rutas'])}", said)

    @patch("os.fchown")
    @patch("os.chown")
    def test_only_a_yes_in_a_terminal_can_add_an_action_or_an_address(self, *_):
        module, args = self.going_out()
        state = self.state
        outside = args.outside
        out = module.read(args.directory / module.MANIFEST)["servidor"]["salida"]
        args.directory, args.outside = self.state.parent / "cuts", None
        file = args.directory / module.MANIFEST

        def reviewed():
            args.digest = module.digest(file.read_bytes(), args.directory / "server")

        reviewed()
        module.prepare(state, "test", args)
        module.apply(state, lambda *cmd: None)
        args.action, args.id = "update-app", "cuts"
        self.setup.__globals__.update(revision=lambda: "test", detach=self.fail, compose=self.fail)
        before = file.read_bytes()
        candidate = module.read(file)
        candidate["acceso"]["acciones"]["pause"] = "Pausar el trabajo"
        out["rutas"] = [{**out["rutas"][0], "accion": "pause"}]
        candidate["servidor"]["salida"] = out
        file.write_text(json.dumps(candidate))
        reviewed()
        with self.assertRaisesRegex(ValueError, "--outside"):
            self.ops["change_application"](args)
        args.outside = outside
        for tty, answer in ((False, "sí"), (True, ""), (True, "no"), (True, EOFError())):
            self.confirm.reset_mock()
            self.confirm.side_effect = [answer]
            with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=tty), \
                    patch("sys.stdout.isatty", return_value=True), self.assertRaisesRegex(ValueError, "Sin confirmación"):
                self.ops["change_application"](args)
            self.assertEqual(self.confirm.call_count, int(tty))
            for word in ("Pausar el trabajo", "Administración", outside, "GET ", "(pause)", "su propia clave"):
                self.assertIn(word, output.getvalue())
            self.assertNotIn("Editar", output.getvalue())
            self.assertFalse((state / "maintenance").exists())
            self.assertFalse((state / ".application-change").exists())
            self.assertEqual((self.site / "modules/cuts" / module.MANIFEST).read_bytes(), before)
            self.assertNotIn("outside", module.policy(self.site)["cuts"])
            self.assertIn("DNS público", output.getvalue())

        # A first way out on update needs exactly the same choices as an add.
        args.private_outside = True
        with self.assertRaisesRegex(ValueError, "salida privada"):
            self.ops["change_application"](args)
        self.private_destination("cuts")
        with patch.object(args, "private_outside", False), self.assertRaisesRegex(ValueError, "--private-outside"):
            self.ops["change_application"](args)
        self.assertNotIn("outside", module.policy(self.site)["cuts"])
        self.assertFalse((state / "maintenance").exists())
        self.confirm.side_effect = ["sí"]
        with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
            module.prepare(state, "test", args)
        self.assertIn("Salida privada a 10.10.30.12", output.getvalue())
        self.assertNotIn("DNS público", output.getvalue())
        staged = module.policy(state / ".application-change/site")["cuts"]
        self.assertEqual((staged["outside"], staged["private_outside"]), (outside, True))

    def test_the_installer_refuses_every_character_that_the_portal_refuses_in_a_question(self):
        source = """import { legible } from "./src/characters.mjs"; const all = [];
            for (let point = 0; point <= 0x10ffff; point++) if (!legible("a" + String.fromCodePoint(point) + "b")) all.push(point);
            console.log(JSON.stringify(all));"""
        refused = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", source], cwd=REPO))
        module, _ = self.application_host()
        self.assertGreater(len(refused), 4096)
        self.assertEqual([hex(point) for point in refused if not module.hides("a" + chr(point) + "b")], [])
        self.assertEqual([word for word in ("aÁñüç¿€ 日ش·«»—\u0301", "❤️", "1️⃣", "#️⃣", "👍🏽", "‼️", "©️") if module.hides(word)], [])
        self.assertEqual([len(module.hides(word)) for word in ("a\ufe0f", "❤️\ufe0f", "1\ufe0f", "\ufe0f", "❤\ufe01")], [1, 1, 1, 1, 1])

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_package_with_something_unseen_is_refused_before_it_is_printed_and_an_installed_one_is_still_read(self, *_):
        module, args = self.application_host()
        state, file = self.state, args.directory / module.MANIFEST
        base = module.read(file)
        unseen = {"c1": "\x9b1A\x9b2K\x9b1G  Permiso para «Ver los avisos", "bidi": "Ver \u202e)sosiva", "invisible": "Ver\u200b", "line": "Ver\u2028otra\x85línea",
                  "tag": "Ver\U000e0041", "emoji": "Ver 👩\u200d🎨", "selectors": "Ver\ufe01\ufe0f", "half": "Ver \ud83d"}

        def package(change):
            manifest = json.loads(json.dumps(base))
            change(manifest)
            file.write_text(json.dumps(manifest))
            args.digest = module.digest(file.read_bytes(), args.directory / "server")

        def refused(run):
            said = StringIO()
            with redirect_stdout(said), patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True), \
                    self.assertRaisesRegex(ValueError, r"characters that are not seen.*U\+[0-9A-F]{4}"):
                run()
            self.assertEqual(said.getvalue(), "")

        for label in unseen.values():
            for change in (lambda m: m["acceso"]["acciones"].update(leer=label), lambda m: m.update(titulo=label), lambda m: m["dueno"].update(nombre=label)):
                package(change)
                refused(lambda: module.prepare(state, "test", args))
                refused(lambda: module.review(args.directory))
        self.assertEqual(module.installed(state), [])
        package(lambda m: None)
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, lambda *_, **__: None)
        args.action, args.id = "update-app", "cuts"
        self.confirm.reset_mock()
        self.confirm.return_value = "sí"
        for name, label in unseen.items():
            package(lambda m: m["acceso"]["acciones"].update(exportar="Exportar todo", avisos=label))
            with self.subTest(name):
                refused(lambda: module.prepare(state, "test", args))
        self.confirm.assert_not_called()
        package(lambda m: m["acceso"]["acciones"].update(exportar="Exportar todo", avisos="Ver los avisos"))
        with redirect_stdout(StringIO()) as said, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
            module.prepare(state, "test", args)
        self.assertEqual(module.read(state / ".application-change/plan")["additions"]["actions"], ["exportar", "avisos"])
        self.assertIn("Ver los avisos", said.getvalue())
        # One that is installed with it since before.
        installed = self.site / "modules/cuts" / module.MANIFEST
        old = module.read(installed)
        old["acceso"]["acciones"]["leer"] = "Leer\x85"
        installed.write_text(json.dumps(old))
        self.assertEqual([route["id"] for route in module.catalogue(self.site, "test", ["cuts"])], ["cuts"])
        with redirect_stdout(StringIO()) as said, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
            module.prepare(state, "test", args)
        self.assertIn(r"Leer\x85", said.getvalue())
        self.assertNotIn("\x85", said.getvalue())

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_action_alone_cannot_revive_a_grant_and_a_failed_probe_rolls_back(self, *_):
        module, args = self.application_host()
        state = self.state
        module.prepare(state, "test", args)
        calls = []

        def compose(*cmd, **options):
            calls.append(cmd)
            if cmd[0] == "exec":
                self.assertIn("actions=pause", cmd)
                return SimpleNamespace(stdout=unused)

        module.apply(state, compose)
        module.configure(state, "test")
        (state / "dist").mkdir()
        args.id, args.action = "cuts", "update-app"
        file = args.directory / module.MANIFEST
        candidate = module.read(file)
        candidate["acceso"]["acciones"]["pause"] = "Pausar"
        file.write_text(json.dumps(candidate))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        self.setup.__globals__.update(compose=compose, revision=lambda: "test", detach=lambda: None,
                                      write_pages=lambda site, output: (output / "dist").mkdir())
        self.confirm.return_value = "sí"
        for unused, error in (("f", "permisos guardados"), ("", "permisos guardados"), ("t", "probe")):
            with redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True), \
                    patch.object(module, "probe_service", side_effect=ValueError("probe")) as probe, self.assertRaisesRegex(ValueError, error):
                self.ops["change_application"](args)
            self.assertEqual(probe.called, unused == "t")
            self.assertFalse((state / "maintenance").exists())
            self.assertNotIn("pause", module.read(self.site / "modules/cuts" / module.MANIFEST)["acceso"]["acciones"])
        self.assertNotIn("revoke", str(calls))

    @patch("os.fchown")
    @patch("os.chown")
    def test_each_direction_checks_the_other_portals_catalogue_before_closing(self, *_):
        module, args = self.going_out()
        state = self.state
        for name in ("plane-tasks", "appointments"):
            args.directory = REPO / "deploy" / name
            if name == "appointments":
                args.outside = None
            args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
            with redirect_stdout(StringIO()):
                module.prepare(state, "test", args)
            module.apply(state, MagicMock())
        release, previous = state / "release", state / "previous"
        (release / "revision").write_text("current")
        (release / "deploy/server/compose.yaml").touch()

        def candidate(folder):
            shutil.copytree(release, folder)
            (folder / "revision").write_text("other")

        candidate(previous)
        routes = module.catalogue(self.site, "current", module.installed(state))
        compose = MagicMock()
        self.setup.__globals__.update(stage=candidate, build=MagicMock(), compose=compose, rebuild=MagicMock())
        for rollback, missing in ((True, "appointments"), (False, "plane-tasks")):
            answer = json.dumps([route for route in routes if route["id"] != missing]).encode()
            with patch("subprocess.check_output", return_value=answer) as run, self.assertRaisesRegex(ValueError, missing + ".*compatible"):
                self.ops["switch"](rollback)
            command, = run.call_args.args
            self.assertIn("oiksys-local:other", command)
            self.assertIn("--network=none", command)
            self.assertIn(f"{self.site}:/site:ro", command)
            compose.assert_not_called()
            self.assertEqual(self.ops["revision"](), "current")
            self.assertFalse((state / "maintenance").exists())
            self.assertFalse((state / "recovery").exists())
        self.ops["switch"](True)
        compose.assert_called_once_with("down")
        self.assertEqual(self.ops["revision"](), "other")

    def coming_together(self, private=False):
        """A company with two applications, and a release that brings both changed: one asks for something more, the other does not.
        `private`: the program of the first one is only in the network of the company."""
        module, args = self.going_out()
        if private:
            self.private_destination()
        state, release = self.state, self.state / "release"
        (release / "revision").write_text("before")
        (release / "deploy/server/compose.yaml").touch()
        (release / "deploy/server/waiting").mkdir()
        for name in ("plane-tasks", "appointments"):
            package = state.parent / ("installed-" + name)
            shutil.copytree(REPO / "deploy" / name, package)
            manifest = module.read(package / module.MANIFEST)
            manifest["version"] = "0.0.1"
            if name == "plane-tasks":
                # What agents can do in it arrives with the release, so somebody has to accept it.
                del manifest["agent_operations"]
            (package / module.MANIFEST).write_text(json.dumps(manifest))
            shutil.copytree(package, release / "deploy" / name)
            args.directory, args.action = package, "add-app"
            args.outside = "https://plane.example.test/demo" if name == "plane-tasks" else None
            args.private_outside = private and name == "plane-tasks"
            args.digest = module.digest(module.manifest_bytes(package), package / "server")
            with redirect_stdout(StringIO()):
                module.prepare(state, "before", args)
            module.apply(state, MagicMock())
            (state / "applications" / name / "data/record").write_text("before")
        shutil.rmtree(state / module.CHANGE)

        def stage(folder):
            shutil.copytree(release, folder)
            (folder / "revision").write_text("after")
            for name in ("plane-tasks", "appointments"):
                shutil.rmtree(folder / "deploy" / name)
                shutil.copytree(REPO / "deploy" / name, folder / "deploy" / name)

        # Reading the catalogue starts Node, and here it is read hundreds of times.
        known, catalogue = {}, module.catalogue

        def remembered(site, revision, names, *, switching=False):
            key = b"".join(file.read_bytes() for file in sorted(site.rglob("*.json"))) + repr(sorted(names)).encode()
            if key not in known:
                known[key] = json.dumps(catalogue(site, revision, names, switching=switching))
            return json.loads(known[key])

        self.did, self.fault = [], None

        def compose(*args, **options):
            # A real one moves nothing on the disk, except what a server writes in its own data.
            self.did.append(args)
            if self.fault and len(self.did) == self.fault[0]:
                raise self.fault[1]
            for name in ("plane-tasks", "appointments"):
                if args[0] == "up" and "app-" + name in args:
                    record = state / "applications" / name / "data/record"
                    record.write_text(record.read_text() + ", " + self.version(name))
            return SimpleNamespace(stdout="login portal postgres proxy" if args[0] == "ps" else "t", returncode=0)

        nothing = MagicMock()
        self.setup.__globals__.update(stage=stage, compose=compose, detach=lambda: self.did.append(("detach",)), build=nothing, clean_relay=nothing, clean_images=nothing,
                                      check_site=lambda *_: self.did.append(("check_site",)), pinned=lambda _: [], went_back=nothing, end_connections=nothing,
                                      write_pages=lambda _, folder: (Path(folder) / "dist").mkdir())
        for owner, name, new in ((module, "catalogue", remembered), (module, "probe_service", lambda *args: self.did.append(("probe", args[2]))),
                                 (self.way_out, "show_left", nothing), *((self.ops[one], "after_start", nothing) for one in ("nightly", "watch", "weekly"))):
            changed = patch.object(owner, name, new)
            changed.start()
            self.addCleanup(changed.stop)
        self.confirm.return_value = "sí"
        return module

    def update_all(self):
        with redirect_stdout(StringIO()) as output, redirect_stderr(output), patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
            try:
                self.ops["switch"](False, True)
            finally:
                self.said = output.getvalue()

    def version(self, name):
        return self.ops["applications"].read(self.site / "modules" / name / "oiksys-modulo.json")["version"]

    def whole(self, module):
        """Which of the two is there: all of it from before, or all of it from the release. Anything else is a fault."""
        state, names = self.state, ("plane-tasks", "appointments")
        new = self.ops["revision"]() == "after"
        for name in names:
            source = REPO / "deploy" / name if new else state.parent / ("installed-" + name)
            self.assertEqual(module.digest(module.manifest_bytes(self.site / "modules" / name), state / "applications" / name / "server"),
                             module.digest(module.manifest_bytes(source), source / "server"), (name, new))
            # What the server that did not stay wrote in the data is not in the one that came back.
            record = (state / "applications" / name / "data/record").read_text()
            self.assertTrue(record.startswith("before"), record)
            self.assertEqual(module.read(REPO / "deploy" / name / module.MANIFEST)["version"] in record, new, record)
        self.assertEqual("read_instances" in module.policy(self.site)["plane-tasks"], new)
        for left in ("maintenance", "recovery", "caddy/updating", module.TOGETHER):
            self.assertFalse((state / left).exists(), left)
        self.assertEqual(list((state / self.way_out.KEEP).rglob(".trial")), [])
        return new

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_update_closes_once_for_the_portal_and_its_applications(self, *_):
        module = self.coming_together()
        self.update_all()
        self.assertTrue(self.whole(module))
        did = [" ".join(call) for call in self.did]
        self.assertEqual([call for call in did if call.startswith("down") or "proxy" in call and call.startswith(("rm", "stop"))], ["down --timeout 3"])
        # The door is the last to go and the first to come, and says meanwhile that it is being updated.
        order = [next(i for i, call in enumerate(did) if text in call) for text in ("detach", "rm -sf login portal postgres", "down", "up -d --no-deps proxy", "app-appointments", "invitations", "probe app-plane-tasks", "--wait-timeout 120 proxy", "check_site", "gateway-")]
        self.assertEqual(order, sorted(order), did)

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_application_whose_program_is_inside_the_company_comes_with_the_portal(self, *_):
        """Its private name and its certificate are in the folder of the company, and the release that comes is not there yet."""
        module = self.coming_together(private=True)
        host = self.state / "private-outside/plane-tasks/host"
        good = host.read_text()
        host.write_text("another.example.test 10.10.30.12")
        with self.assertRaisesRegex(ValueError, "salida privada de plane-tasks"):
            self.update_all()
        self.assertEqual([call for call in self.did if call[0] in ("detach", "down", "up")], [])
        host.write_text(good)
        self.update_all()
        self.assertTrue(self.whole(module))
        self.assertIs(module.policy(self.site)["plane-tasks"]["private_outside"], True)

    @patch("os.fchown")
    @patch("os.chown")
    def test_what_the_applications_ask_for_is_answered_before_anything_closes(self, *_):
        module = self.coming_together()
        def files():
            return {file: file.read_bytes() for file in self.state.rglob("*") if file.is_file()}

        before = files()
        self.confirm.side_effect = lambda _: self.did.append(("asked",)) or "no"
        with self.assertRaisesRegex(ValueError, "No se ha cerrado"):
            self.update_all()
        self.assertEqual([call for call in self.did if call[0] in ("asked", "detach", "down", "up")], [("asked",)])
        self.ops["applications"].end_together(self.state)
        self.assertEqual(files(), before)
        self.confirm.side_effect = lambda _: self.did.append(("asked",)) or "sí"
        self.update_all()
        did = [call[0] for call in self.did]
        self.assertLess(max(i for i, call in enumerate(did) if call == "asked"), did.index("detach"))
        self.assertTrue(self.whole(module))

    @patch("os.fchown")
    @patch("os.chown")
    def test_what_an_order_prepared_and_did_not_close_for_is_never_installed_by_another(self, *_):
        """It dies before it closes anything, a role is taken out of an application, and somebody gives another order."""
        class Cut(BaseException):
            pass

        module = self.coming_together()
        roles, ops = self.site / "roles.json", self.setup.__globals__
        shutil.copytree(self.state / "release", self.state / "previous")
        (self.state / "previous/revision").write_text("earlier")
        again, detach = self.again_from_the_start(), ops["detach"]
        for half, (order, then) in product((False, True), {"start": lambda: self.ops["start"](), "update": lambda: self.ops["switch"](False),
                                                           "rollback": lambda: self.ops["switch"](True)}.items()):
            with self.subTest(order=order, half=half):
                again()
                if half:
                    # With one application prepared and not the other.
                    with patch.object(module, "check_unused", side_effect=Cut), self.assertRaises(Cut):
                        self.update_all()
                else:
                    ops["detach"] = MagicMock(side_effect=Cut)
                    with self.assertRaises(Cut):
                        self.update_all()
                    ops["detach"] = detach
                self.assertTrue((self.state / module.TOGETHER).exists())
                matrix = module.read(roles)
                matrix["applications"]["appointments"]["roles"] = ["admin"]
                roles.write_text(json.dumps(matrix, indent=1))
                now = roles.read_bytes()
                self.confirm.reset_mock()
                with redirect_stdout(StringIO()) as said, redirect_stderr(said):
                    then()
                self.assertEqual(roles.read_bytes(), now)
                self.assertEqual([self.version(name) for name in ("appointments", "plane-tasks")], ["0.0.1"] * 2)
                self.assertFalse((self.state / module.TOGETHER).exists())
                self.assertIn("lo que había preparado se ha descartado", said.getvalue())
                self.confirm.assert_not_called()

    def changes_roles(self):
        """By hand, as whoever administers the server: a role goes out of one application, another out of the other, and one more administers."""
        file = self.site / "roles.json"
        matrix = json.loads(file.read_text())
        matrix["applications"]["appointments"]["roles"], matrix["applications"]["plane-tasks"]["roles"] = ["admin"], ["member"]
        matrix["administrators"] = ["admin", "member"]
        file.write_text(json.dumps(matrix, indent=1))
        return matrix

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_permission_changed_after_the_question_stays_as_it_is_now(self, *_):
        module = self.coming_together()
        again, ops, plain = self.again_from_the_start(), self.setup.__globals__, self.setup.__globals__["compose"]
        # Before it closes, while it closes, and with the release that comes already in its place.
        for moment, fails in product(("detach", "down", "invitations"), (False, True)):
            with self.subTest(moment=moment, fails=fails):
                again()
                changed, failed = [], []

                def compose(*args, **options):
                    if moment in args and not changed:
                        changed.append(self.changes_roles())
                    if fails and "bootstrap.mjs" in args and not failed:
                        failed.append(args)
                        raise subprocess.CalledProcessError(1, "compose")
                    return plain(*args, **options)

                ops.update(compose=compose, detach=lambda: compose("detach"))
                with self.assertRaises(subprocess.CalledProcessError) if fails else nullcontext():
                    self.update_all()
                self.assertEqual(self.whole(module), not fails)
                expected, now = changed[0], module.read(self.site / "roles.json")
                # `whole` has seen whether what the application adds is there.
                for matrix in (expected, now):
                    matrix["applications"]["plane-tasks"].pop("read_instances", None)
                self.assertEqual(now, expected)

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_permission_changed_while_one_application_changes_stays_too(self, *_):
        module = self.coming_together()
        state, ops = self.state, self.setup.__globals__
        module.configure(state, "before")
        (state / "dist").mkdir()
        again = self.again_from_the_start()

        def order(action, name):
            source = REPO / "deploy" / name
            return SimpleNamespace(action=action, id=name, directory=source, roles=["admin", "member"], outside=None, private_outside=False,
                                   digest=module.digest(module.manifest_bytes(source), source / "server"))

        for fails in (False, True):
            again()
            changed = []
            ops["detach"] = lambda: changed.append(self.changes_roles())
            with self.subTest(action="update-app", fails=fails), redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=True), \
                    patch("sys.stdout.isatty", return_value=True), patch.object(module, "probe_service", side_effect=ValueError if fails else None), \
                    self.assertRaises(ValueError) if fails else nullcontext():
                self.ops["change_application"](order("update-app", "plane-tasks"))
            now = module.read(self.site / "roles.json")
            self.assertEqual(bool(now["applications"]["plane-tasks"].pop("read_instances", None)), not fails)
            self.assertEqual(now, changed[0])
        again()
        for action in ("remove-app", "add-app"):
            with self.subTest(action=action), redirect_stdout(StringIO()):
                module.prepare(state, "before", order(action, "appointments"))
                matrix = module.read(self.site / "roles.json")
                matrix["administrators"] = ["admin", "member"] if action == "remove-app" else ["member"]
                matrix["applications"]["plane-tasks"]["roles"] = [matrix["administrators"][-1]] if action == "remove-app" else ["admin"]
                (self.site / "roles.json").write_text(json.dumps(matrix))
                with patch("subprocess.run"):
                    module.apply(state, MagicMock())
                now = module.read(self.site / "roles.json")
                self.assertEqual(now["applications"].pop("appointments", None) is None, action == "remove-app")
                matrix["applications"].pop("appointments", None)
                self.assertEqual(now, matrix)

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_application_goes_back_to_a_lower_version_only_if_somebody_says_so(self, *_):
        module = self.coming_together()
        file, comes = self.site / "modules/appointments" / module.MANIFEST, module.read(REPO / "deploy/appointments" / module.MANIFEST)["version"]
        major, minor, _ = comes.split(".")
        # As words, 1.17.0 goes before 1.7.0.
        newer = f"{major}.{int(minor) + 10}.0"
        file.write_text(json.dumps({**module.read(file), "version": newer}))
        again = self.again_from_the_start()
        for answer, stays in (("no", newer), ("", newer), (EOFError(), newer), ("sí", comes)):
            with self.subTest(answer=answer):
                again()
                asked = []

                def confirm(question):
                    asked.append(question)
                    if "Volver" not in question:
                        return "sí"
                    if isinstance(answer, EOFError):
                        raise answer
                    return answer

                self.confirm.side_effect = confirm
                self.update_all()
                self.assertEqual([self.version("appointments"), self.ops["revision"]()], [stays, "after"])
                self.assertNotEqual(self.version("plane-tasks"), "0.0.1")
                self.assertEqual(comes in (self.state / "applications/appointments/data/record").read_text(), stays == comes)
                self.assertEqual([newer in question and comes in question for question in asked], [True, False])
                self.assertIn(f"Tareas (plane-tasks): de la versión 0.0.1 a la {self.version('plane-tasks')}", self.said)
                self.assertEqual(f"Citas (appointments): de la versión {newer} a la {comes}" in self.said, stays == comes)
                self.assertEqual(f"Citas (appointments) se queda en la {newer}" in self.said, stays == newer)

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_application_that_the_company_changed_is_replaced_only_if_somebody_says_so(self, *_):
        """With our manifest and our version, and code of its own."""
        module = self.coming_together()
        release, own = self.state / "release/deploy/appointments", self.state / "applications/appointments/server/own.mjs"
        comes = module.read(REPO / "deploy/appointments" / module.MANIFEST)["version"]
        again = self.again_from_the_start()
        for change, answer, stays in (("code", "no", True), ("code", "sí", False), ("the portal was updated alone", None, False)):
            with self.subTest(change=change, answer=answer):
                again()
                if change == "code":
                    own.write_text("export const own = true;\n")
                else:
                    # What is installed came with the release before the one that there is.
                    shutil.copytree(release, self.state / "previous/deploy/appointments")
                    (release / module.MANIFEST).write_text(json.dumps({**module.read(release / module.MANIFEST), "version": "0.0.2"}))
                asked = []
                self.confirm.side_effect = lambda question: asked.append(question) or (answer if "cambiarla" in question else "sí")
                self.update_all()
                self.assertEqual((own.exists(), self.version("appointments")), (stays, "0.0.1" if stays else comes))
                self.assertEqual([comes in question for question in asked], [True, False] if answer else [False])
                self.assertEqual("Si tu empresa ha hecho cambios en esta aplicación, se pierden" in self.said, bool(answer))
                self.assertEqual(self.ops["revision"](), "after")
                self.assertNotEqual(self.version("plane-tasks"), "0.0.1")

    @patch("os.fchown")
    @patch("os.chown")
    def test_whoever_cannot_go_back_afterwards_reads_it_before_the_first_question(self, *_):
        module = self.coming_together()
        again, reader = self.again_from_the_start(), module.catalogue
        for older in (True, False):
            with self.subTest(older=older):
                again()
                self.confirm.side_effect = lambda _: print("ASKED") or "sí"

                def reads(site, revision, names, *, switching=False):
                    # The portal that is leaving, with what `rollback` will give it to read.
                    if older and revision == "before" and "read_instances" in module.policy(site)["plane-tasks"]:
                        self.assertIn("agent_operations", module.read(site / "modules/plane-tasks" / module.MANIFEST))
                        raise module.incompatible(site, names)
                    return reader(site, revision, names, switching=switching)

                with patch.object(module, "catalogue", reads):
                    self.update_all()
                self.assertEqual("no se podrá volver con oiksys rollback" in self.said.split("ASKED")[0], older)
                self.assertIn("ASKED", self.said)
                self.assertTrue(self.whole(module))

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_program_that_is_only_its_card_is_tried_whole_with_the_others(self, *_):
        """It is the application and its way out in one container, so that one has the mark, also when nothing is asked for it."""
        module, args = self.application_host()
        state, release = self.state, self.state / "release"
        file = release / self.way_out.MCP
        file.parent.mkdir(parents=True)
        file.touch()
        args.directory = REPO / "test-support/agency/chat-card"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        args.outside, args.sign_in = "https://mcp.chat.example.test/mcp", ["https://chat.example.test"]
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, MagicMock())
        module.configure(state, "test")
        shutil.rmtree(state / module.CHANGE)
        self.assertEqual(module.changed(state, release), [])
        shutil.copytree(args.directory, release / "deploy/canales")
        manifest = module.read(args.directory / module.MANIFEST)
        manifest["version"] = "9.0.0"
        (release / "deploy/canales" / module.MANIFEST).write_text(json.dumps(manifest))
        self.assertEqual(module.changed(state, release), ["canales"])
        did, mark = [], state / self.way_out.KEEP / "canales/.trial"

        def compose(*args, **options):
            did.append((*args, mark.exists()))
            return SimpleNamespace(stdout="t")

        module.prepare_together(state, release, "test", ["canales"], compose)
        module.take_together(state)
        did.clear()
        module.start_together(state, compose)
        with patch.object(module, "probe_service") as probe:
            module.check_together(state, "test", compose)
        self.assertEqual({call.args[3].split("/", 3)[3] for call in probe.call_args_list}, {manifest["servidor"]["salud"].strip("/"), "_account"})
        self.assertEqual([call for call in did if call[0] != "exec"], [("up", "-d", "--no-deps", "app-canales", True), ("kill", "app-canales", True), ("rm", "-f", "app-canales", True)])
        self.assertEqual(module.end_together(state), ["canales"])
        self.assertFalse(mark.exists())
        self.assertEqual(self.version("canales"), "9.0.0")

    def again_from_the_start(self):
        """The company of before, once for each step that is tried."""
        work = self.state.parent
        kept = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, kept)
        shutil.copytree(work, kept / "work", symlinks=True)

        def again():
            for file in work.iterdir():
                shutil.rmtree(file) if file.is_dir() else file.unlink()
            shutil.copytree(kept / "work", work, symlinks=True, dirs_exist_ok=True)
            self.did.clear()
            self.fault = None

        return again

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_failure_at_any_step_leaves_all_of_before_or_all_of_the_new(self, *_):
        module = self.coming_together()
        again = self.again_from_the_start()
        self.update_all()
        ends = []
        for step in range(1, len(self.did) + 1):
            again()
            self.fault = step, subprocess.CalledProcessError(1, "compose")
            with self.subTest(step=step):
                failed = False
                try:
                    self.update_all()
                except (subprocess.CalledProcessError, ValueError):
                    failed = True
                self.ops["applications"].end_together(self.state)
                ends.append(self.whole(module))
                # An application that does not open is told, and it is not a reason to go back.
                self.assertEqual(ends[-1], not failed)
        self.assertEqual(set(ends), {True, False})

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_cut_at_any_step_is_finished_by_the_next_start(self, *_):
        """A cut is no failure: nothing runs after it, not even what tidies up."""
        class Cut(BaseException):
            pass

        module = self.coming_together()
        again = self.again_from_the_start()
        self.left = None

        def cutting(call):
            def one(*args, **options):
                if self.left is not None:
                    self.left -= 1
                    if self.left < 0:
                        raise Cut()
                return call(*args, **options)
            return one

        def cut(at, action):
            """How many steps it took, or None if it was cut."""
            self.left = at
            try:
                action()
                return at - self.left
            except Cut:
                return None
            finally:
                self.left = None

        def start():
            with redirect_stdout(StringIO()), redirect_stderr(StringIO()):
                self.ops["repair" if (self.state / "maintenance").exists() or (self.state / "recovery").exists() else "start"]()

        for owner, name in ((Path, "rename"), (Path, "replace"), (Path, "unlink"), (Path, "write_text"), (shutil, "rmtree")):
            each = patch.object(owner, name, cutting(getattr(owner, name)))
            each.start()
            self.addCleanup(each.stop)
        self.setup.__globals__["compose"] = cutting(self.setup.__globals__["compose"])
        self.setup.__globals__["clean_images"] = lambda: None
        steps = cut(10_000, self.update_all)
        self.assertTrue(self.whole(module))
        ends = []
        for step in range(steps):
            again()
            with self.subTest(step=step):
                self.assertIsNone(cut(step, self.update_all))
                # The one that finishes it can be cut too.
                for second in (step % 23,):
                    cut(second, start)
                start()
                ends.append(self.whole(module))
        self.assertEqual(ends, sorted(ends), "once it is confirmed it does not go back")
        self.assertEqual(set(ends), {True, False})

    @patch("os.fchown")
    @patch("os.chown")
    def test_review_and_install_describe_agent_reads_and_fields_before_approval(self, *_):
        module, args = self.going_out()
        self.setup.__globals__.update(compose=MagicMock(), revision=lambda: "test", detach=lambda: None,
                                      rebuild=lambda: module.configure(self.state, "test"), check_site=MagicMock())
        for name, read, fields in (("plane-tasks", "plane-tasks.mine@1", "id, title, state, due, revision"),
                                   ("appointments", "appointments.next@1", "date, time")):
            with self.subTest(name=name):
                directory = REPO / "deploy" / name
                with redirect_stdout(StringIO()) as review, patch("sys.argv", ["oiksys", "review-app", str(directory)]):
                    self.ops["main"]()
                details, digest = review.getvalue().split("SHA-256 ")
                block = details[details.index("Lectura para agentes"):]
                read_text = unwrapped(block)
                manifest = module.read(directory / module.MANIFEST)
                self.assertIn(read, read_text)
                self.assertIn(manifest["agent_operations"][0]["purpose"], read_text)
                self.assertIn(fields, read_text)
                if name == "plane-tasks":
                    self.assertIn("Sin indicar un cliente", read_text)
                    self.assertIn("200 filas", read_text)
                    self.assertIn("sin valor: due, revision", read_text)
                    self.assertIn("completa, incompleta, sin clave válida", read_text)
                    for length in (2048, 300, 100):
                        self.assertIn(f"{length} caracteres", read_text)
                else:
                    self.assertIn("appointments.move@1", read_text)
                    self.assertIn(self.way_out.TEXT["changeStays"], read_text)
                    self.assertIn("client, date, time, from_date, from_time", read_text)
                    self.assertIn("appointments.make@1", read_text)
                    self.assertIn("client, date, time, reason, both_at", read_text)
                    self.assertIn("Sin indicar un cliente", read_text)
                    self.assertIn("200 filas", read_text)
                    self.assertIn("from_date", read_text)
                    self.assertIn("Sin texto libre", read_text)
                    self.assertIn("Todos los campos deben tener valor.", read_text)
                    self.assertIn("Respuestas posibles: completa, incompleta.", read_text)
                self.assertIn("Mi perfil", details)
                command = ["oiksys", "add-app", str(directory), "--digest", digest.strip(), "--roles", *args.roles]
                if name == "plane-tasks":
                    command.extend(["--outside", args.outside])
                with redirect_stdout(StringIO()) as install, patch("sys.argv", command), patch("os.getuid", return_value=0), \
                        patch.object(module, "require_isolation"), open(self.state.parent / "lock", "a") as lock, \
                        patch.dict(self.setup.__globals__, open=lambda *_: lock):
                    self.ops["main"]()
                before_ready, _ = install.getvalue().split("Application ready:")
                self.assertIn(block, before_ready)
                self.assertIn("Mi perfil", before_ready)
                if name == "plane-tasks":
                    self.assertIn("DNS público", before_ready)
                    for step in manifest["servidor"]["salida"]["clave"]["pasos"]:
                        self.assertIn(step, unwrapped(details))
                        self.assertIn(step, unwrapped(before_ready))

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_search_of_the_agents_is_read_before_the_yes_also_in_an_update_and_named_as_a_search(self, *_):
        module, args = self.going_out()
        directory, text = REPO / "deploy/campaigns", self.way_out.TEXT
        manifest = module.read(directory / module.MANIFEST)
        with redirect_stdout(StringIO()) as review, patch("sys.argv", ["oiksys", "review-app", str(directory)]):
            self.ops["main"]()
        said = unwrapped(review.getvalue())
        for expected in (manifest["agent_operations"][0]["purpose"], "campaigns.search@1", "/api/campanas/v1/buscar", unwrapped(text["searchHow"]).strip(), unwrapped(text["searchOptIn"])):
            self.assertIn(expected, said)
        self.assertNotIn("Lectura para agentes", said)
        # Installed from before, without it: it is something new to confirm, and starts with an identity of its own.
        policy, before = {"roles": args.roles}, {name: value for name, value in manifest.items() if name != "agent_operations"}
        self.assertEqual(list(module.prepare_reads(policy, manifest, before)), ["campaigns.search@1", "campaigns.home@1", "campaigns.activity@1"])
        self.assertRegex(policy["read_instances"]["campaigns.search@1"], "^[0-9a-f]{32}$")

    @patch("os.fchown")
    @patch("os.chown")
    def test_what_an_agent_reads_of_the_home_is_read_before_the_yes_with_what_leaves_for_it(self, *_):
        module, _ = self.going_out()
        text = self.way_out.TEXT
        for name, leaves in (("campaigns", False), ("appointments", False), ("plane-tasks", True)):
            with self.subTest(name):
                directory = REPO / "deploy" / name
                manifest = module.read(directory / module.MANIFEST)
                op = next(one for one in manifest["agent_operations"] if one["tipo"] == "inicio")
                with redirect_stdout(StringIO()) as review, patch("sys.argv", ["oiksys", "review-app", str(directory)]):
                    self.ops["main"]()
                said = unwrapped(review.getvalue())
                for expected in (f"Inicio para agentes «{op['purpose']}» ({name}.home@1)", op["path"], unwrapped(text["homeHow"]).strip(), unwrapped(text["homeOptIn"])):
                    self.assertIn(expected, said)
                self.assertEqual(unwrapped(text["homeLeaves"]).strip() in said, leaves)
                activity = next(one for one in manifest["agent_operations"] if one["tipo"] == "activity")
                for expected in (activity["path"], activity["purpose"], name + ".activity@1", unwrapped(text["activityHow"]).strip(), unwrapped(text["activityOptIn"])):
                    self.assertIn(expected, said)
                if leaves:
                    self.assertIn(activity["salida"]["query"], said)
                for route in op.get("salida", []):
                    self.assertIn(unwrapped(f"{route['metodo']} {route['ruta']}"), said)
                # An update from the card of before asks only for this one, and it starts off.
                before = {**manifest, "agent_operations": [one for one in manifest["agent_operations"] if one is not op]}
                policy = {"read_instances": {f"{one['id']}@{one['version']}": "a" * 32 for one in before["agent_operations"]}}
                self.assertEqual(list(module.prepare_reads(policy, manifest, before)), [name + ".home@1"])
                self.assertNotEqual(policy["read_instances"][name + ".home@1"], "a" * 32)

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_wider_read_shows_the_old_and_new_limits_before_the_question(self, *_):
        module, args = self.application_host()
        args.directory = self.state.parent / "visits"
        shutil.copytree(REPO / "deploy/appointments", args.directory)
        file = args.directory / module.MANIFEST
        # Start with the one-client read of Citas 1.11.0.
        original = module.read(file)
        original["version"] = "1.11.0"
        previous = original["agent_operations"][0]
        previous["purpose"] = "Ver la fecha y hora de la próxima cita de un cliente"
        previous["input"] = {"client": {"type": "string", "maxLength": 200}}
        previous["output"].update(maxItems=1, statuses=["complete"])
        file.write_text(json.dumps(original))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with redirect_stdout(StringIO()) as install:
            module.prepare(self.state, "test", args)
        module.apply(self.state, MagicMock())
        args.action, args.id = "update-app", "appointments"
        manifest = module.read(file)
        op = manifest["agent_operations"][0]
        fields = op["output"]["fields"]
        op["output"]["fields"] = dict(reversed(fields.items()))
        file.write_text(json.dumps(manifest))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        self.confirm.reset_mock()
        module.prepare(self.state, "test", args)
        self.confirm.assert_not_called()
        pending = self.state / ".application-change"
        self.assertNotIn("additions", module.read(pending / "plan"))
        self.assertEqual(module.policy(pending / "site"), module.policy(self.site))
        # The real upgrade replaces just this read. The fixture below also checks a change of fields and path.
        current = module.read(REPO / "deploy/appointments" / module.MANIFEST)
        policy = module.policy(self.site)["appointments"]
        self.assertEqual(list(module.prepare_reads(policy, current, original)), ["appointments.next@1"])
        op["input"] = {}
        op["path"] = "/api/citas/v1/lista"
        op["output"]["maxItems"] = 200
        op["output"]["fields"]["reason"] = {"type": "string", "maxLength": 1500}
        file.write_text(json.dumps(manifest))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with redirect_stdout(StringIO()) as review:
            module.review(args.directory)

        def accept(question):
            before, after = unwrapped(shown.getvalue()).split("Ahora:")
            self.assertIn("Antes:", before)
            self.assertIn("debe indicar un cliente", before)
            self.assertIn("una fila", before)
            self.assertIn("/api/citas/v1/proxima", before)
            self.assertIn("Sin indicar un cliente", after)
            self.assertIn("200 filas", after)
            self.assertIn("1500 caracteres", after)
            self.assertIn("/api/citas/v1/lista", after)
            for output, part in ((install, before), (review, after)):
                details = unwrapped(output.getvalue())
                # Only the read changed. The unchanged move is shown at installation and review, not at this update.
                self.assertIn(details[details.index("Lectura para agentes"):details.index("Cambio que un agente")].strip(), part)
                self.assertNotIn("appointments.move@1", part)
            return "sí"

        self.confirm.side_effect = accept
        with redirect_stdout(StringIO()) as shown, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
            module.prepare(self.state, "test", args)
        self.confirm.assert_called_once()
        self.assertNotEqual(module.policy(pending / "site"), module.policy(self.site))

    def test_a_change_that_agents_prepare_is_read_whole_before_the_question(self):
        module, args = self.going_out()
        contract = (REPO / "docs/contracts/oiksys-proposals-v1.md").read_text()
        card = json.loads(contract.split("```json\n", 1)[1].split("\n```", 1)[0])
        directory = self.state.parent / "tareas"
        shutil.copytree(args.directory, directory)
        file = directory / module.MANIFEST
        previous, manifest = module.read(file), module.read(file)
        self.assertEqual(manifest["agent_operations"][1], card, "the contract shows the card of Tareas")
        del previous["agent_operations"][1:]
        file.write_text(json.dumps(manifest))
        with redirect_stdout(StringIO()) as review:
            module.review(directory)
        said = unwrapped(review.getvalue())
        for expected in (card["purpose"], "plane-tasks.copy@1", "«Crear y copiar tareas» (crear)", "la persona dice que sí en Inicio",
                         "item, copies (client, title, due, replace (text, with))", card["input"]["copies"]["fields"]["replace"]["fields"]["text"]["help"], "título, de quién, para cuándo, etiquetas, texto. Como máximo, 40",
                         "Sale a Plane", "no lo puede deshacer", "/api/tareas/v1/hecha", "description_html, target_date", "autorizar en Mi perfil que su agente prepare",
                         "PATCH /api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/ assignees",
                         "plane-tasks.finish@2", "plane-tasks.handover@2", "plane-tasks.reschedule@1", "tasks (item, due)", "plane-tasks.search@1", "tasks (item, to)", "The name of who receives it", "plane-tasks.give@1", "client, to, title, due, text, same_title", "Leave it out if it is for the person themselves", "PATCH /api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/ state"):
            self.assertIn(expected, said)
        prepared, done = said.split("Con el sí, lee y escribe:")[:2]
        self.assertNotIn("POST", prepared[prepared.index("Al prepararlo solo lee:"):])
        self.assertIn("POST", done)
        policies = {"read_instances": {"plane-tasks.mine@1": "a" * 32}}
        changed = module.prepare_reads(policies, manifest, previous)
        self.assertEqual(list(changed), ["plane-tasks.copy@1", "plane-tasks.give@1", "plane-tasks.finish@2", "plane-tasks.handover@2", "plane-tasks.reschedule@1", "plane-tasks.search@1", "plane-tasks.home@1", "plane-tasks.team@1", "plane-tasks.activity@1"])
        self.assertEqual(policies["read_instances"]["plane-tasks.mine@1"], "a" * 32)
        first = policies["read_instances"]["plane-tasks.copy@1"]
        # A card that asks for something else starts again without anybody's consent, and the old one is read beside it.
        wider = json.loads(json.dumps(manifest))
        wider["agent_operations"][1]["maxItems"] = 12
        changed = module.prepare_reads(policies, wider, manifest)
        self.assertNotEqual(policies["read_instances"]["plane-tasks.copy@1"], first)
        with redirect_stdout(StringIO()) as shown:
            module.describe_operations(changed, wider, module.read_keys(manifest), manifest)
        before, after = unwrapped(shown.getvalue()).split("Ahora:")
        self.assertIn("Como máximo, 40", before)
        self.assertIn("Como máximo, 12", after)

    def test_making_an_appointment_leaves_the_consent_of_moving_one_as_it_was(self):
        module, _ = self.going_out()
        manifest = module.read(REPO / "deploy/appointments" / module.MANIFEST)
        previous = {**manifest, "agent_operations": [op for op in manifest["agent_operations"] if op["id"] != "appointments.make"]}
        before = {key: "a" * 32 for key in module.read_keys(previous)}
        policies = {"read_instances": dict(before)}
        self.assertEqual(list(module.prepare_reads(policies, manifest, previous)), ["appointments.make@1"])
        made = policies["read_instances"].pop("appointments.make@1")
        self.assertEqual(policies["read_instances"], before)
        self.assertNotEqual(made, "a" * 32)

    def test_giving_a_task_leaves_every_other_consent_as_it_was(self):
        module, _ = self.going_out()
        manifest = module.read(REPO / "deploy/plane-tasks" / module.MANIFEST)
        previous = {**manifest, "agent_operations": [op for op in manifest["agent_operations"] if op["id"] != "plane-tasks.give"]}
        before = {key: "a" * 32 for key in module.read_keys(previous)}
        policies = {"read_instances": dict(before)}
        self.assertEqual(list(module.prepare_reads(policies, manifest, previous)), ["plane-tasks.give@1"])
        self.assertNotEqual(policies["read_instances"].pop("plane-tasks.give@1"), "a" * 32)
        self.assertEqual(policies["read_instances"], before)

    def test_a_read_shows_changed_nullable_fields_and_possible_responses(self):
        module, args = self.going_out()
        file = args.directory / module.MANIFEST
        previous = module.read_keys(module.read(file))
        for change, expected in (
            (lambda out: out["fields"]["due"].pop("nullable"), "sin valor: revision."),
            (lambda out: out["fields"]["revision"].pop("nullable"), "sin valor: due."),
            (lambda out: out["statuses"].reverse(), "sin clave válida, incompleta, completa."),
            (lambda out: out["statuses"].remove("no_key"), "posibles: completa, incompleta."),
            (lambda out: out["statuses"].remove("incomplete"), "posibles: completa, sin clave válida."),
        ):
            manifest = module.read(file)
            change(manifest["agent_operations"][0]["output"])
            with redirect_stdout(StringIO()) as shown:
                module.describe_operations({"plane-tasks.mine@1": manifest["agent_operations"][0]}, manifest, previous, manifest)
            before, after = unwrapped(shown.getvalue()).split("Ahora:")
            self.assertIn("sin valor: due, revision.", before)
            self.assertIn("posibles: completa, incompleta, sin clave válida.", before)
            self.assertNotIn(expected, before)
            self.assertIn(expected, after)

    @patch("os.fchown")
    @patch("os.chown")
    def test_places_and_words_each_need_consent_and_leave_the_rest_alone(self, *_):
        module, args = self.application_host()
        state, compose = self.state, MagicMock()
        module.prepare(state, "test", args)
        module.apply(state, compose)
        module.configure(state, "test")
        (state / "dist").mkdir()
        package = state / "applications/cuts"
        (package / "data/record").write_text("yesterday")
        kept = [self.site / "roles.json", package / "credential", package / "data/record"]
        before = [path.read_bytes() for path in kept]
        args.action, args.id = "update-app", "cuts"
        file, installed = args.directory / module.MANIFEST, self.site / "modules/cuts" / module.MANIFEST
        self.setup.__globals__.update(compose=compose, revision=lambda: "test", detach=lambda: None,
                                      write_pages=lambda site, output: (output / "dist").mkdir())
        for field, value, words in (
            ("inicio", "/api/cortes/hoy", ("Inicio", "«Leer»", "(leer)")),
            ("cliente", "/api/cortes/ficha", ("ficha de cada cliente", "«Leer»", "(leer)")),
            ("busqueda", ["leer"], ("El buscador", "/api/cortes/v1/buscar", "«Leer»", "(leer)")),
            ("descripcion", "El trabajo del día.", ("Los cortes del taller.",)),
            ("titulo", "El taller", ("Cortes",)),
            ("que", "Cortes y quién", ("Lo que guarda", "«Número de cortes por cliente»")),
        ):
            original = installed.read_bytes()
            candidate = json.loads(original)
            target = candidate["interfaz"] if field in ("inicio", "cliente", "busqueda") else candidate["datos_propios"] if field == "que" else candidate
            target[field] = value
            file.write_text(json.dumps(candidate))
            args.digest = module.digest(file.read_bytes(), args.directory / "server")
            compose.reset_mock()
            self.confirm.return_value = "no"
            with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), \
                    patch("sys.stdout.isatty", return_value=True):
                with self.assertRaisesRegex(ValueError, "Sin confirmación"):
                    self.ops["change_application"](args)
                for word in words if isinstance(value, list) else (*words, value):
                    self.assertIn(word, output.getvalue())
                compose.assert_not_called()
                self.assertEqual(installed.read_bytes(), original)
                self.confirm.return_value = "sí"
                if field == "inicio":
                    with patch.object(module, "probe_service", side_effect=InterruptedError), self.assertRaises(InterruptedError):
                        self.ops["change_application"](args)
                    self.assertEqual(installed.read_bytes(), original)
                    self.assertTrue(all(path.read_bytes() == data for path, data in zip(kept, before)))
                with patch.object(module, "probe_service"):
                    self.ops["change_application"](args)
            self.assertEqual(module.read(installed), candidate)
            self.assertTrue(all(path.read_bytes() == data for path, data in zip(kept, before)))
        with patch("builtins.input", side_effect=AssertionError):
            module.prepare(state, "test", args)
        self.assertNotIn("additions", module.read(state / ".application-change/plan"))

    def test_an_existing_place_access_and_storage_are_not_wording(self):
        module, args = self.application_host()
        old = module.read(args.directory / module.MANIFEST)
        old["interfaz"].update(inicio="/api/cortes/hoy", cliente="/api/cortes/ficha")
        for change in (lambda m: m["interfaz"].pop("inicio"),
                       lambda m: m["interfaz"].update(cliente="/api/cortes/otra"),
                       lambda m: m["interfaz"].update(menu=False),
                       lambda m: m["interfaz"].update(busqueda=["escribir"]),
                       lambda m: m["acceso"].update(por_cliente=False),
                       lambda m: m["dueno"].update(nombre="Otro"),
                       lambda m: m["datos_propios"].update(base="PostgreSQL"),
                       lambda m: m["datos_propios"].update(datos_personales=True),
                       lambda m: m["datos_propios"].update(que="Quién hizo cada corte", datos_personales=True),
                       lambda m: m["datos_propios"].update(retencion_dias=31),
                       lambda m: m.update(datos_propios=None)):
            candidate = json.loads(json.dumps(old))
            candidate["descripcion"] = "Una descripción nueva."
            change(candidate)
            with self.assertRaisesRegex(ValueError, "same manifest"):
                module.additions(old, candidate)
        with self.assertRaisesRegex(ValueError, "same manifest"):
            module.additions({**old, "datos_propios": None}, old)

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_place_needs_a_page_and_a_read_and_a_new_title_must_be_distinct(self, *_):
        module, args = self.application_host()
        file = args.directory / module.MANIFEST
        cuts = module.read(file)
        for absent in ("menu", "leer"):
            old = module.read(file)
            if absent == "menu":
                old["interfaz"]["menu"] = False
            else:
                del old["acceso"]["acciones"]["leer"]
            place = {**old["interfaz"], "inicio": "/api/cortes/hoy"}
            with self.assertRaisesRegex(ValueError, "permiso de lectura"):
                module.additions(old, {**old, "interfaz": place})
        module.prepare(self.state, "test", args)
        module.apply(self.state, MagicMock())
        args.directory = REPO / "deploy/appointments"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        with redirect_stdout(StringIO()):
            module.prepare(self.state, "test", args)
        module.apply(self.state, MagicMock())
        args.action, args.id, args.directory = "update-app", "cuts", file.parent
        file.write_text(json.dumps({**cuts, "titulo": "CITAS"}))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with self.assertRaisesRegex(ValueError, "ya tiene ese nombre"):
            module.prepare(self.state, "test", args)

    @patch("os.fchown")
    @patch("os.chown")
    def test_changing_only_an_action_label_needs_a_yes_and_keeps_keys_grants_and_read_identity(self, *_):
        module, args = self.going_out()
        name, state = "plane-tasks", self.state
        current = args.directory
        args.directory = state.parent / "tasks"
        shutil.copytree(current, args.directory)
        file = args.directory / module.MANIFEST
        old = module.read(file)
        old["version"] = "1.4.0"
        old["acceso"]["acciones"]["crear"] = "Crear y copiar piezas"
        file.write_text(json.dumps(old))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        compose = MagicMock()
        module.apply(state, compose)
        module.configure(state, "test")
        self.connected("one", "two")
        (state / "dist").mkdir()
        installed = self.site / "modules" / name / module.MANIFEST
        preserved = [state / "applications" / name / "credential", self.site / "roles.json", state / "way-out" / name / "accounts.db",
                     *(self.way_out.KEYS / name / person for person in ("one", "two"))]
        before = {path: path.read_bytes() for path in preserved}
        args.action, args.id, args.outside, args.directory = "update-app", name, None, current
        args.digest = module.digest(module.manifest_bytes(current), current / "server")
        self.setup.__globals__.update(compose=compose, revision=lambda: "test", detach=lambda: None,
                                      write_pages=lambda site, output: (output / "dist").mkdir())
        compose.reset_mock()
        self.confirm.reset_mock()
        self.confirm.return_value = "no"
        for terminal in (False, True):
            with redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=terminal), patch("sys.stdout.isatty", return_value=True), \
                    self.assertRaisesRegex(ValueError, "terminal"):
                self.ops["change_application"](args)
            self.assertEqual(module.read(installed), old)
            compose.assert_not_called()
        self.confirm.assert_called_once()
        self.confirm.reset_mock()

        def accept(question):
            self.assertIn("«Crear y copiar piezas» (crear) pasa a llamarse «Crear y copiar tareas»", unwrapped(output.getvalue()))
            self.assertNotIn("plane-tasks.mine@1", output.getvalue())
            self.assertNotIn("permisos nuevos", output.getvalue())
            return "sí"

        self.confirm.side_effect = accept
        with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True), \
                patch.object(module, "probe_service"):
            self.ops["change_application"](args)
        self.confirm.assert_called_once()
        self.assertEqual(installed.read_bytes(), module.manifest_bytes(current))
        self.assertEqual({path: path.read_bytes() for path in preserved}, before)
        self.assertFalse(any("revoke" in call.args or "exec" in call.args for call in compose.call_args_list))
        self.assertTrue(any("portal" in call.args for call in compose.call_args_list))
        with patch("builtins.input", side_effect=AssertionError):
            module.prepare(state, "test", args)
        self.assertNotIn("additions", module.read(state / ".application-change/plan"))

    @patch("os.fchown")
    @patch("os.chown")
    def test_application_reads_need_a_terminal_and_keep_only_unchanged_identities(self, *_):
        module, args = self.going_out()
        state, name = self.state, "plane-tasks"
        args.directory = self.state.parent / "tasks"
        shutil.copytree(REPO / "deploy/plane-tasks", args.directory)
        file = args.directory / module.MANIFEST
        candidate = module.read(file)
        reads = candidate.pop("agent_operations")
        version = candidate["version"]
        candidate["version"] = "1.3.0"
        candidate["acceso"]["acciones"]["crear"] = "Crear y copiar piezas"
        pending = state / ".application-change"

        def prepare():
            file.write_text(json.dumps(candidate))
            args.digest = module.digest(file.read_bytes(), args.directory / "server")
            module.prepare(state, "test", args)

        def compose(*cmd, **options):
            if cmd[0] == "exec":
                return SimpleNamespace(stdout="t")

        with redirect_stdout(StringIO()):
            prepare()
        module.apply(state, compose)
        module.configure(state, "test")
        (state / "dist").mkdir()
        old = module.policy(self.site)[name]
        args.action, args.id, args.outside = "update-app", name, None
        candidate["agent_operations"] = reads
        candidate["version"] = version
        candidate["acceso"]["acciones"]["crear"] = "Crear y copiar tareas"
        with redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=False), self.assertRaisesRegex(ValueError, "terminal"):
            prepare()
        self.assertEqual(module.policy(self.site)[name], old)
        self.confirm.return_value = "sí"
        self.setup.__globals__.update(compose=compose, revision=lambda: "test")
        for confirmed in (False, True):
            with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
                prepare()
            self.assertIn("plane-tasks.mine@1", output.getvalue())
            self.assertIn("«Crear y copiar piezas» (crear) pasa a llamarse «Crear y copiar tareas»", unwrapped(output.getvalue()))
            self.assertIn("Mi perfil", output.getvalue())
            (pending / "pages/dist").mkdir(parents=True)
            (state / "maintenance").write_text("application-update")
            with patch.object(module, "probe_service"):
                module.try_update(state, "test", compose, None)
            current = module.policy(self.site)[name]
            if confirmed:
                (state / "maintenance").write_text("application-ready")
            with redirect_stdout(StringIO()):
                self.ops["repair"]()
            self.assertEqual(module.policy(self.site)[name], current if confirmed else old)
        instance = current["read_instances"]["plane-tasks.mine@1"]
        candidate["version"] = "2.0.0"
        with patch("builtins.input", side_effect=AssertionError):
            prepare()
        self.assertNotIn("additions", module.read(pending / "plan"))
        self.assertEqual(module.policy(pending / "site")[name], current)
        reads[0]["output"]["fields"]["extra"] = {"type": "string", "maxLength": 20}
        with redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=False), self.assertRaisesRegex(ValueError, "terminal"):
            prepare()
        self.assertNotEqual(module.policy(pending / "site")[name]["read_instances"]["plane-tasks.mine@1"], instance)
        self.assertEqual(module.policy(self.site)[name], current)
        fresh = {}
        module.prepare_reads(fresh, module.read(self.site / "modules" / name / module.MANIFEST))
        self.assertNotEqual(fresh["read_instances"]["plane-tasks.mine@1"], instance)

    @patch("os.fchown")
    @patch("os.chown")
    def test_new_rules_keep_the_old_order_meanings_keys_and_address_even_after_a_cut(self, *_):
        module, args = self.going_out()
        state, name = self.state, "plane-tasks"
        calls = []

        def compose(*cmd, **options):
            calls.append(cmd)
            if cmd[0] == "exec":
                self.assertIn("agent_grants", options["input"])
                return SimpleNamespace(stdout="t")

        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, compose)
        module.configure(state, "test")
        self.connected("one")
        (state / "dist").mkdir()
        (state / "dist/page").write_text("before")
        key = self.way_out.KEYS / name / "one"
        package = state / "applications" / name
        credential = (package / "credential").read_bytes()
        installed = self.site / "modules" / name / module.MANIFEST
        original = installed.read_bytes()
        policy = (self.site / "roles.json").read_bytes()
        args.action, args.id = "update-app", name
        args.directory = self.state.parent / "tasks"
        shutil.copytree(REPO / "deploy/plane-tasks", args.directory)
        file = args.directory / module.MANIFEST
        next_version = module.read(file)
        next_version["acceso"]["acciones"]["pause"] = "Pausar"
        steps = next_version["servidor"]["salida"]["clave"]["pasos"]
        previous_step = steps[0]
        steps[0] = "Entra en tu cuenta de Plane."
        rules = next_version["servidor"]["salida"]["rutas"]
        edit = next(place for place, rule in enumerate(rules) if rule["metodo"] == "PATCH")
        rules[edit]["campos"]["paused"] = "pause"
        rules.append({"metodo": "GET", "ruta": "/{proyecto}/history", "accion": "leer"})
        for label in ("Ver mis tareas", " VER  MIS TAREAS "):
            invalid = json.loads(json.dumps(next_version))
            invalid["acceso"]["acciones"]["crear"] = label
            with self.assertRaisesRegex(ValueError, "mismo nombre"):
                module.additions(json.loads(original), invalid)
        for change in (lambda m: m["acceso"]["acciones"].pop("leer"),
                       lambda m: m["acceso"]["acciones"].update(otro=m["acceso"]["acciones"].pop("crear")),
                       lambda m: m["acceso"]["acciones"].update(leer=m["acceso"]["acciones"].pop("leer")),
                       lambda m: m["servidor"]["salida"]["rutas"].reverse(),
                       lambda m: m["servidor"]["salida"]["rutas"][edit].update(campos={"assignees": "pasar", "state": "terminar"}),
                       lambda m: m["servidor"]["salida"]["rutas"][0].update(accion="pause"),
                       lambda m: m["servidor"]["salida"]["rutas"][edit]["campos"].update(state="pause"),
                       lambda m: m["servidor"]["salida"]["clave"].update(cabecera="Another"),
                       lambda m: m["servidor"].pop("salida")):
            invalid = json.loads(json.dumps(next_version))
            change(invalid)
            with self.assertRaisesRegex(ValueError, "same manifest"):
                module.additions(json.loads(original), invalid)
        next_version["interfaz"]["cliente"] = "/api/tareas/v1/cliente"
        file.write_text(json.dumps(next_version))
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with patch.object(args, "outside", "https://other.example.test/demo"), self.assertRaisesRegex(ValueError, "dirección"):
            module.prepare(state, "test", args)
        args.outside = None
        with patch.object(args, "private_outside", True), self.assertRaisesRegex(ValueError, "DNS público"):
            module.prepare(state, "test", args)
        folder = self.private_destination()
        for flag in (False, True):
            with patch.object(args, "private_outside", flag), self.assertRaisesRegex(ValueError, "DNS público"):
                module.prepare(state, "test", args)
        self.assertEqual((self.site / "roles.json").read_bytes(), policy)
        self.assertEqual(key.read_text(), "marked key")
        self.assertFalse((state / "maintenance").exists())
        shutil.rmtree(folder)
        self.confirm.return_value = "sí"
        pending = state / ".application-change"
        run = subprocess.run

        def probe(command, **options):
            if command[0] == "docker":
                return subprocess.CompletedProcess(command, 0)
            return run(command, **options)

        self.setup.__globals__.update(compose=compose, revision=lambda: "test")
        for confirmed in (False, True):
            with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
                module.prepare(state, "test", args)
            self.assertIn("paused: pause", output.getvalue())
            for word in (previous_step, steps[0], "ficha de cada cliente"):
                self.assertIn(word, unwrapped(output.getvalue()))
            self.assertIn("GET /{proyecto}/history", output.getvalue())
            self.assertIn("DNS público", output.getvalue())
            self.assertNotIn("state: terminar", output.getvalue())
            (pending / "pages/dist").mkdir(parents=True)
            (pending / "pages/dist/page").write_text("after")
            (state / "maintenance").write_text("application-update")
            with patch("subprocess.run", side_effect=probe):
                module.try_update(state, "test", compose, None)
            self.assertEqual(installed.read_bytes(), file.read_bytes())
            if confirmed:
                (state / "maintenance").write_text("application-ready")
            with redirect_stdout(StringIO()):
                self.ops["repair"]()
            self.assertEqual((state / "dist/page").read_text(), "after" if confirmed else "before")
            self.assertEqual(installed.read_bytes(), file.read_bytes() if confirmed else original)
            self.assertEqual(module.policy(self.site), json.loads(policy)["applications"])
            self.assertEqual((package / "credential").read_bytes(), credential)
            self.assertEqual(key.read_text(), "marked key")
        self.assertTrue(any("way-out-plane-tasks" in cmd and "portal" in cmd and "proxy" in cmd for cmd in calls))
        self.assertNotIn("revoke", str(calls))
        # The same package now has nothing to ask for.
        with patch("builtins.input", side_effect=AssertionError):
            module.prepare(state, "test", args)
        self.assertNotIn("additions", module.read(pending / "plan"))

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_application_only_goes_out_to_an_accepted_address(self, *_):
        module, args = self.going_out()
        before = (self.site / "roles.json").read_bytes()
        good, settings = args.outside, self.state / "settings.json"

        def refused(address, reason, **more):
            with patch.object(args, "outside", address), redirect_stderr(StringIO()), self.assertRaisesRegex(ValueError, reason, msg=address):
                module.prepare(self.state, "test", args)
            self.assertEqual((self.site / "roles.json").read_bytes(), before)
            self.assertEqual(module.installed(self.state), [])
            self.assertFalse(self.way_out.KEYS.exists())

        refused(None, "--outside")
        refused("", "--outside")
        for address in ("https://plane.example.test", "https://plane.example.test/demo/more", "https://plane.example.test/demo?a=b", "https://somebody@plane.example.test/demo", "https://10.0.0.1/demo"):
            refused(address, "allowed roles")
        refused("ftp://plane.example.test/demo", "https://")
        lab = json.loads(settings.read_text())
        self.assertEqual(lab["LAB"], "1")
        settings.write_text(json.dumps({**lab, "LAB": "0"}))
        refused("http://plane.example.test/demo", "https://")
        settings.write_text(json.dumps(lab))
        with redirect_stdout(StringIO()):
            args.outside = "http://plane.example.test/demo"
            module.prepare(self.state, "test", args)
        program = self.state / "release" / self.way_out.PROGRAM
        program.unlink()
        refused(good, "oiksys update")
        program.touch()
        # One that goes nowhere has no address to accept.
        args.directory = self.state.parent / "cuts"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        refused(good, "Quita --outside")

    def private_destination(self, name="plane-tasks", host="plane.example.test"):
        folder = self.state / "private-outside" / name
        folder.mkdir(parents=True)
        (folder / "host").write_text(host + " 10.10.30.12")
        shutil.copyfile("/etc/ssl/certs/ca-certificates.crt", folder / "root.crt")
        (folder / "root.crt").chmod(0o644)
        return folder

    @patch("os.fchown")
    @patch("os.chown")
    def test_private_route_requires_both_the_option_and_the_real_folder_before_install(self, *_):
        module, args = self.going_out()
        state = self.state
        roles = (self.site / "roles.json").read_bytes()
        self.setup.__globals__.update(revision=lambda: "test", compose=self.fail)

        def refused(flag, reason):
            args.private_outside = flag
            with patch.object(module, "require_isolation", side_effect=AssertionError), redirect_stdout(StringIO()), \
                    self.assertRaisesRegex(ValueError, reason):
                self.ops["change_application"](args)
            self.assertEqual((self.site / "roles.json").read_bytes(), roles)
            self.assertEqual(module.installed(state), [])
            for path in (state / ".application-change", state / "maintenance", self.way_out.KEYS):
                self.assertFalse(path.exists())

        wrong = self.private_destination("plane-task")
        folder = wrong.with_name("plane-tasks")
        refused(True, "salida privada")
        lookup = Path.lstat

        def unreadable(path):
            if path == folder:
                raise PermissionError()
            return lookup(path)

        with patch.object(Path, "lstat", unreadable):
            refused(False, "salida privada")
        for target in (wrong.with_name("missing"), wrong):
            folder.symlink_to(target)
            refused(False, "--private-outside")
            refused(True, "salida privada")
            folder.unlink()
        folder.touch()
        refused(False, "--private-outside")
        refused(True, "salida privada")
        folder.unlink()
        self.private_destination()
        refused(False, "--private-outside")
        (folder / "root.crt").write_text("invalid")
        refused(True, "salida privada")
        shutil.copyfile(wrong / "root.crt", folder / "root.crt")
        parent = folder.parent.rename(state / "elsewhere")
        folder.parent.symlink_to(parent)
        refused(True, "salida privada")
        folder.parent.unlink()
        parent.rename(folder.parent)
        for entry in ("host", "root.crt"):
            (folder / entry).unlink()
            (folder / entry).symlink_to(wrong / entry)
            refused(True, "salida privada")
            (folder / entry).unlink()
            shutil.copyfile(wrong / entry, folder / entry)
        with patch.object(args, "outside", None):
            refused(True, "--outside")

    @patch("os.fchown")
    @patch("os.chown")
    def test_company_key_refuses_a_private_destination_before_install(self, *_):
        module, args = self.going_out()
        args.directory, args.outside = REPO / "deploy/adverts", "https://graph.example.test"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        self.private_destination("adverts", "graph.example.test")
        self.setup.__globals__.update(revision=lambda: "test", compose=self.fail)
        for flag in (True, False):
            args.private_outside = flag
            with patch.object(module, "require_isolation", side_effect=AssertionError), redirect_stdout(StringIO()), \
                    self.assertRaisesRegex(ValueError, "clave de empresa"):
                self.ops["change_application"](args)
            self.assertFalse((self.state / "maintenance").exists())
            self.assertFalse((self.state / ".application-change").exists())
            self.assertNotIn("adverts", module.policy(self.site))
            self.assertEqual(module.installed(self.state), [])

    @patch("os.fchown")
    @patch("os.chown")
    def test_private_certificate_must_be_public_readable_and_replace_the_mount_on_renewal(self, *_):
        module, args = self.going_out()
        args.private_outside = True
        folder = self.private_destination()
        ca = folder / "root.crt"
        end = b"-----END CERTIFICATE-----"
        first, second = [part.strip() + b"\n" + end + b"\n" for part in ca.read_bytes().split(end)[:2]]
        for data in (b"other text\n" + first, first + b"trailing text", first + b"-----BEGIN PRIVATE KEY-----\n",
                     first + b"-----BEGIN CERTIFICATE-----\nAA==\n" + end, first + second + b"\x00"):
            ca.write_bytes(data)
            with self.assertRaisesRegex(ValueError, "certificados públicos"):
                module.prepare(self.state, "test", args)
        ca.write_bytes(first)
        ca.chmod(0o600)
        with self.assertRaisesRegex(ValueError, "644"):
            module.prepare(self.state, "test", args)
        self.assertEqual(module.installed(self.state), [])
        ca.chmod(0o644)
        with redirect_stdout(StringIO()):
            module.prepare(self.state, "test", args)
        module.apply(self.state, MagicMock())

        def service():
            module.configure(self.state, "test")
            return module.read(self.state / module.OVERLAY)["services"]["way-out-plane-tasks"]

        original = service()
        self.assertEqual(original["volumes"][-1], {"type": "bind", "source": str(ca), "target": "/run/outside.crt",
                                                  "read_only": True, "bind": {"create_host_path": False}})
        fingerprint = hashlib.sha256(first).hexdigest()
        self.assertEqual(original["labels"][self.way_out.CA_LABEL], fingerprint)
        response = 'running\n["plane.example.test:10.10.30.12"]\n' + fingerprint + "\n"

        def status(policy):
            with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, response)), redirect_stdout(StringIO()) as output:
                self.way_out.status(self.state, "plane-tasks", policy)
            return output.getvalue()

        policy = module.policy(self.site)["plane-tasks"]
        self.assertIn("Salida privada a 10.10.30.12", status(policy))
        self.assertNotIn("oiksys start", status(policy))
        self.assertIn("DNS público", status({"outside": args.outside}))
        renewal = folder / "new.crt"
        renewal.write_bytes(first + second)
        renewal.chmod(0o644)
        renewal.replace(ca)
        self.assertIn("oiksys start", status(policy))
        self.assertEqual(service(), {**original, "labels": {self.way_out.CA_LABEL: hashlib.sha256(first + second).hexdigest()}})
        ca.unlink()
        self.assertIn("salida privada de plane-tasks", status(policy))

    @patch("os.fchown")
    @patch("os.chown")
    def test_broken_private_route_stops_the_door_and_both_backups_but_allows_retirement(self, *_):
        module, args = self.going_out()
        folder = self.private_destination()
        args.private_outside = True
        state = self.state
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, MagicMock())
        module.configure(state, "test")
        target = self.installation(existing=True)
        before = (state / module.OVERLAY).read_bytes()
        shutil.rmtree(folder)
        self.setup.__globals__.update(compose=self.fail, detach=self.fail, build_connector=self.fail)
        reason = "Tareas.*salida privada de plane-tasks"
        with self.assertRaisesRegex(ValueError, reason):
            self.ops["change_door"]("agents.workshop.test")
        with self.assertRaisesRegex(ValueError, reason):
            self.ops["enable_tools"]("workshop")
        with patch.dict(self.setup.__globals__, relay=self.fail):
            settings = state / "settings.json"
            original = settings.read_bytes()
            settings.write_text(json.dumps({**module.read(settings), "LAB": "0"}))
            with self.assertRaisesRegex(ValueError, reason):
                self.ops["change_relay"](self.args)
            settings.write_bytes(original)
        with self.assertRaisesRegex(ValueError, reason):
            self.ops["backup"](target)
        nightly = self.ops["nightly"]
        destination = state.parent / "nightly"
        destination.mkdir()
        host = nightly.Host(state, state / "release", state.parent / "lock", self.ops["closed"], self.fail,
                            lambda: "test", lambda step: None)
        with patch.object(nightly, "FOLDER", destination), patch.object(nightly, "is_open", return_value=True), \
                patch.object(nightly, "there", return_value=[]), patch.object(nightly, "encrypt", self.fail):
            nightly.write("settings.json", {"on": True, "id": "test"})
            with self.assertRaisesRegex(SystemExit, reason):
                nightly.run(host)
            self.assertRegex(nightly.read("last.json")["failed"], reason)
        self.assertFalse(target.exists())
        self.assertFalse((state / "maintenance").exists())
        self.assertEqual((state / module.OVERLAY).read_bytes(), before)
        self.assertNotIn("AGENTS", module.read(state / "settings.json"))
        with self.assertRaisesRegex(ValueError, reason):
            module.prepare(state, "test", SimpleNamespace(action="remove-app", id="another"))
        module.prepare(state, "test", SimpleNamespace(action="remove-app", id="plane-tasks"))
        with patch("subprocess.run"), redirect_stdout(StringIO()):
            module.apply(state, MagicMock())
        self.assertFalse(folder.exists())
        self.assertEqual(module.installed(state), [])
        self.assertNotIn("plane-tasks", module.policy(self.site))

    @patch("os.fchown")
    @patch("os.chown")
    def test_private_way_out_never_falls_back_to_public_dns(self, *_):
        module, args = self.going_out()
        args.private_outside = True
        state = self.state
        folder = state / "private-outside/plane-tasks"
        folder.mkdir(parents=True)
        host = "plane.example.test 10.10.30.12"
        ca = Path("/etc/ssl/certs/ca-certificates.crt").read_bytes()
        (folder / "root.crt").write_bytes(ca)
        (folder / "root.crt").chmod(0o644)
        for wrong in ("another.test 10.1.1.1", "plane.example.test 127.0.0.1", "plane.example.test 198.51.100.1"):
            (folder / "host").write_text(wrong)
            with self.assertRaisesRegex(ValueError, "salida privada"):
                module.prepare(state, "test", args)
        (folder / "host").write_text(host)
        with patch.object(args, "outside", "http://plane.example.test/demo"), self.assertRaisesRegex(ValueError, "salida privada"):
            module.prepare(state, "test", args)
        with redirect_stdout(StringIO()) as output:
            module.prepare(state, "test", args)
        self.assertIn("Salida privada a 10.10.30.12", output.getvalue())
        self.assertNotIn("DNS público", output.getvalue())
        module.apply(state, lambda *cmd: None)
        identity = state / "identity"
        identity.mkdir()
        for file in ("signing", "public.jwk"):
            (identity / file).write_text("placeholder")
        module.configure(state, "test")
        self.assertIs(module.policy(self.site)["plane-tasks"]["private_outside"], True)
        overlay = state / module.OVERLAY
        before = overlay.read_bytes()
        service = module.read(overlay)["services"]["way-out-plane-tasks"]
        self.assertEqual(service["extra_hosts"], {"plane.example.test": "10.10.30.12"})
        self.assertEqual(service["dns"], ["127.0.0.1"])
        self.assertEqual(service["environment"]["TZ"], module.time_zone(self.site))
        self.assertEqual(service["environment"]["NODE_EXTRA_CA_CERTS"], "/run/outside.crt")
        self.assertNotIn("extra_hosts", module.read(overlay)["services"]["app-plane-tasks"])
        # The catalogue also refuses a call from an old installer on the current release.
        result = subprocess.run(["node", SERVER / "application.mjs", "routes"], capture_output=True,
                                env={**os.environ, "OIKSYS_INSTALLATION_DIR": str(self.site)})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"private HTTPS", result.stderr)
        # The destination reader must omit a route whose private policy it does not understand.
        roles = self.site / "roles.json"
        saved = roles.read_bytes()
        bad = module.read(roles)
        bad["applications"]["plane-tasks"]["private_outside"] = False
        roles.write_text(json.dumps(bad))
        with self.assertRaisesRegex(ValueError, "plane-tasks.*compatible"):
            module.catalogue(self.site, "test", ["plane-tasks"], switching=True)
        self.assertEqual(overlay.read_bytes(), before)
        roles.write_bytes(saved)
        target = self.installation(existing=True)
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        state.rename(state.parent / "original")
        self.ops["restore"](target)
        self.assertEqual((folder / "host").read_text(), host)
        self.assertEqual((folder / "root.crt").read_bytes(), ca)
        module.configure(state, "test")
        self.assertEqual(module.read(overlay)["services"]["way-out-plane-tasks"]["extra_hosts"], service["extra_hosts"])
        moved = folder.rename(folder.with_name("elsewhere"))
        folder.symlink_to(moved)
        with self.assertRaisesRegex(ValueError, "salida privada"):
            self.ops["cold"].check_applications(state)
        folder.unlink()
        moved.rename(folder)
        shutil.rmtree(folder)
        with self.assertRaisesRegex(ValueError, "salida privada"):
            module.configure(state, "test")
        with self.assertRaisesRegex(ValueError, "salida privada"):
            self.ops["cold"].check_applications(state)
        self.assertEqual(module.read(overlay)["services"]["way-out-plane-tasks"]["extra_hosts"], service["extra_hosts"])

    @patch("os.fchown")
    @patch("os.chown")
    def test_private_plane_and_the_company_reader_keep_separate_destinations(self, *_):
        module, args = self.going_out()
        state = self.state
        self.private_destination()
        args.private_outside = True
        with redirect_stdout(StringIO()) as output:
            module.prepare(state, "test", args)
            module.apply(state, lambda *cmd: None)
            args.private_outside = False
            args.directory = REPO / "deploy/adverts"
            args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
            args.outside = "https://graph.example.invalid"
            with redirect_stderr(StringIO()), self.assertRaisesRegex(ValueError, "allowed roles"):
                module.prepare(state, "test", args)
            args.outside = "https://graph.example.test"
            module.prepare(state, "test", args)
            self.assertIn("DNS público", output.getvalue())
            module.apply(state, lambda *cmd: None)
        identity = state / "identity"
        identity.mkdir()
        for file in ("signing", "public.jwk"):
            (identity / file).write_text("placeholder")
        module.configure(state, "test")
        services = module.read(state / module.OVERLAY)["services"]
        plane, reader = services["way-out-plane-tasks"], services["way-out-adverts"]
        for service in (plane, reader):
            self.assertEqual(service["environment"]["TZ"], module.time_zone(self.site))
        self.assertEqual(plane["extra_hosts"], {"plane.example.test": "10.10.30.12"})
        self.assertEqual(plane["environment"]["NODE_EXTRA_CA_CERTS"], "/run/outside.crt")
        self.assertEqual(reader["environment"]["OIKSYS_OUTSIDE"], args.outside)
        self.assertNotIn("extra_hosts", reader)
        self.assertNotIn("dns", reader)
        self.assertNotIn("NODE_EXTRA_CA_CERTS", reader["environment"])
        self.assertFalse(any("private-outside" in mount for mount in reader["volumes"]))

        # An update that needs a yes writes the policies and every service again.
        self.setup.__globals__.update(compose=MagicMock(), revision=lambda: "test", detach=lambda: None,
                                      write_pages=lambda site, output: (output / "dist").mkdir())
        (state / "dist").mkdir()
        roles = (self.site / "roles.json").read_bytes()
        self.confirm.return_value = "sí"
        args.action, args.outside = "update-app", None
        for name in ("plane-tasks", "adverts"):
            args.id, args.directory = name, state.parent / name
            shutil.copytree(REPO / "deploy" / name, args.directory)
            file = args.directory / module.MANIFEST
            candidate = {**module.read(file), "descripcion": "Otras palabras."}
            if name == "plane-tasks":
                candidate["servidor"]["salida"]["rutas"].append({"metodo": "GET", "ruta": "/{proyecto}/history", "accion": "leer"})
            file.write_text(json.dumps(candidate))
            args.digest = module.digest(file.read_bytes(), args.directory / "server")
            with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), \
                    patch("sys.stdout.isatty", return_value=True), patch.object(module, "probe_service"):
                self.ops["change_application"](args)
            if name == "plane-tasks":
                self.assertIn("Salida privada a 10.10.30.12", output.getvalue())
                self.assertNotIn("DNS público", output.getvalue())
            self.assertEqual(module.read(self.site / "modules" / name / module.MANIFEST), candidate)
            self.assertEqual((self.site / "roles.json").read_bytes(), roles)
            self.assertEqual(module.read(state / module.OVERLAY)["services"], services)
            # A code-only update also keeps the saved route, without a new approval.
            with patch("builtins.input", side_effect=AssertionError), patch.object(module, "probe_service"), redirect_stdout(StringIO()):
                self.ops["change_application"](args)
            self.assertEqual((self.site / "roles.json").read_bytes(), roles)
            self.assertEqual(module.read(state / module.OVERLAY)["services"], services)

    @patch("os.fchown")
    @patch("os.chown")
    def test_company_reader_is_off_during_an_update_even_when_only_the_code_changes(self, *_):
        module, args = self.going_out()
        state, name = self.state, "adverts"
        latest = REPO / "deploy/adverts"
        args.directory = state.parent / name
        shutil.copytree(latest, args.directory)
        file = args.directory / module.MANIFEST
        old = module.read(file)
        old["version"] = "2.0.2"
        del old["servidor"]["salida"]["rutas"][3:]
        file.write_text(json.dumps(old))
        args.outside = "https://graph.example.test"
        args.digest = module.digest(file.read_bytes(), args.directory / "server")
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, MagicMock())
        module.configure(state, "test")
        (state / "dist").mkdir()
        installed = self.site / "modules" / name / module.MANIFEST
        data = state / "applications/adverts/data"
        data.mkdir(exist_ok=True)
        sample = data / "adverts.db"
        sample.write_text("before")
        marker = state / "way-out/adverts/.trial"
        args.action, args.id, args.outside, args.directory = "update-app", name, None, latest
        args.digest = module.digest(module.manifest_bytes(latest), latest / "server")
        compose = MagicMock()
        self.setup.__globals__.update(compose=compose, revision=lambda: "test")
        for change in ("queries", "code", "place"):
            additions = change != "code"
            if change == "place":
                # Only this disposable candidate adds a place on the home page.
                candidate = module.read(installed)
                candidate["interfaz"]["inicio"] = "/api/panel-de-anuncios/v1/home"
                file.write_text(json.dumps(candidate))
                args.directory = file.parent
                args.digest = module.digest(file.read_bytes(), args.directory / "server")
            if additions:
                # Refusal happens before shutdown. There is nothing to restart in this case.
                compose.reset_mock()
                before = installed.read_bytes()
                self.confirm.return_value = "no"
                with redirect_stdout(StringIO()) as output, patch("sys.stdin.isatty", return_value=True), \
                        patch("sys.stdout.isatty", return_value=True), self.assertRaisesRegex(ValueError, "Sin confirmación"):
                    self.ops["change_application"](args)
                self.assertIn("Inicio" if change == "place" else "limit=100", output.getvalue())
                if change == "queries":
                    self.assertIn("DNS público", output.getvalue())
                compose.assert_not_called()
                self.assertFalse(marker.exists())
                self.assertEqual(installed.read_bytes(), before)
                self.confirm.return_value = "sí"
            for confirmed in (False, True):
                compose.reset_mock()
                before, contents = installed.read_bytes(), sample.read_text()
                with redirect_stdout(StringIO()), patch("sys.stdin.isatty", return_value=True), patch("sys.stdout.isatty", return_value=True):
                    module.prepare(state, "test", args)
                pending = state / ".application-change"
                self.assertEqual("additions" in module.read(pending / "plan"), additions)
                if additions:
                    (pending / "pages/dist").mkdir(parents=True)
                (state / "maintenance").write_text("application-update")
                with patch.object(module, "probe_service"):
                    module.try_update(state, "test", compose, None)
                calls = [call.args for call in compose.call_args_list]
                self.assertEqual(calls[0][:2], ("rm", "-sf"))
                self.assertIn("way-out-adverts", calls[0])
                self.assertEqual(marker.exists(), additions)
                self.assertEqual(any("way-out-adverts" in call for call in calls[1:]), additions)
                sample.write_text(contents + " updated")
                if confirmed:
                    (state / "maintenance").write_text("application-ready")
                compose.reset_mock()
                with redirect_stdout(StringIO()):
                    self.ops["repair"]()
                self.assertFalse(marker.exists())
                self.assertTrue(any("up" in call.args and "way-out-adverts" in call.args for call in compose.call_args_list))
                self.assertEqual(installed.read_bytes(), module.manifest_bytes(args.directory) if confirmed else before)
                self.assertEqual(sample.read_text(), contents + " updated" if confirmed else contents)

    @patch("os.fchown")
    @patch("os.chown")
    def test_company_reader_keeps_the_ties_and_reports_the_key_even_when_retirement_is_cut(self, *_):
        module, args = self.going_out()
        state, way = self.state, self.way_out
        args.directory, args.outside = REPO / "deploy/adverts", "https://graph.example.test"
        args.digest = module.digest(module.manifest_bytes(args.directory), args.directory / "server")
        with redirect_stdout(StringIO()) as output:
            module.prepare(state, "test", args)
        for text in ("clave de la empresa", "GET /act_{cuenta}/insights?fields=", "/pictures/", "sin clave"):
            self.assertIn(text, output.getvalue())
        module.apply(state, lambda *cmd: None)
        identity = state / "identity"
        identity.mkdir()
        for file in ("signing", "public.jwk"):
            (identity / file).write_text("placeholder")
        module.configure(state, "test")
        services = module.read(state / module.OVERLAY)["services"]
        self.assertEqual(services["way-out-adverts"]["environment"]["TZ"], module.time_zone(self.site))
        self.assertTrue(any(volume.endswith(":/data") for volume in services["app-adverts"]["volumes"]))
        with closing(sqlite3.connect(state / "way-out/adverts/accounts.db")) as db, db:
            db.executescript("""CREATE TABLE people(email, since, state);
                INSERT INTO people VALUES('company',1798455600000,'connected');
                CREATE TABLE rounds(at); CREATE TABLE outside(email, at);
                CREATE TABLE ties(id,network,account,client,first,last,publication,succeeded);
                INSERT INTO ties VALUES('old','Meta','100','cl_a',NULL,'2026-12-28','first',1798455600000);
                INSERT INTO ties VALUES('new','Meta','100','cl_b','2026-12-29',NULL,NULL,NULL);""")
        with redirect_stdout(StringIO()) as output:
            way.warn_door(state, module.policy(self.site))
            way.warn_restored(state)
        self.assertIn("sigue valiendo", output.getvalue())
        self.assertIn("conserva las cuentas", output.getvalue())
        module.prepare(state, "test", SimpleNamespace(action="remove-app", id="adverts"))
        with patch("subprocess.run"), patch.object(way, "erase", side_effect=InterruptedError()), self.assertRaises(InterruptedError):
            module.apply(state, lambda *cmd: None)
        with patch("subprocess.run"):
            module.apply(state, lambda *cmd: None)
        [folder] = (state / "retired").glob("adverts-*-keys")
        self.assertEqual([row["client"] for row in json.loads((folder / "ties.json").read_text())], ["cl_a", "cl_b"])
        self.assertIn("clave de empresa", (folder / way.LEFT).read_text())
        self.assertFalse((state / "way-out/adverts").exists())

    def leave_record(self, file, kind):
        """What the program of a way out can leave in the place of its record."""
        if kind == "bytes":
            file.write_bytes(b"not a database")
        elif kind == "pipe":
            os.mkfifo(file)
        elif kind == "link":
            file.symlink_to("/etc/passwd")
        else:
            with closing(sqlite3.connect(file)) as db, db:
                db.executescript({
                    "no tables": "CREATE TABLE another(one)",
                    "words": "CREATE TABLE people(email, since, state); CREATE TABLE outside(email, at); CREATE TABLE rounds(at);"
                             "INSERT INTO people VALUES('a', 'yesterday', 'connected'); INSERT INTO rounds VALUES('yesterday');",
                    "far": "CREATE TABLE people(email, since, state); CREATE TABLE outside(email, at); CREATE TABLE rounds(at);"
                           "INSERT INTO people VALUES('a', 9000000000000000000, 'connected'); INSERT INTO rounds VALUES(9000000000000000000);",
                    "endless": "CREATE VIEW rounds AS WITH RECURSIVE n(at) AS (SELECT 1 UNION ALL SELECT 1 FROM n) SELECT at FROM n WHERE at = 2;"
                               "CREATE TABLE outside(email, at); CREATE VIEW people AS SELECT '' AS email, at AS since, 'connected' AS state FROM rounds;",
                }[kind])

    @patch("os.fchown")
    @patch("os.chown")
    def test_whatever_a_way_out_leaves_its_application_is_taken_out_and_the_record_is_kept(self, *_):
        for kind in ("bytes", "pipe", "link", "no tables", "words", "far", "endless"):
            with self.subTest(kind):
                # An installation of its own for each one.
                self.doCleanups()
                self.setUp()
                module, args = self.going_out()
                state, way = self.state, self.way_out
                with redirect_stdout(StringIO()):
                    module.prepare(state, "test", args)
                module.apply(state, lambda *cmd: None)
                record = state / "way-out/plane-tasks/accounts.db"
                record.parent.mkdir(parents=True)
                self.leave_record(record, kind)
                before = record.lstat()
                with patch.object(way, "SECONDS", 0.2), redirect_stdout(StringIO()) as output:
                    way.warn_restored(state)
                    self.assertEqual(output.getvalue(), way.TEXT["unreadRestored"].format(name="plane-tasks") + "\n")
                    module.prepare(state, "test", SimpleNamespace(action="remove-app", id="plane-tasks"))
                    # The portal is closed here, and `start` comes back to the same step.
                    with patch("subprocess.run"):
                        with patch.object(way, "erase", side_effect=InterruptedError()), self.assertRaises(InterruptedError):
                            module.apply(state, lambda *cmd: None)
                        module.apply(state, lambda *cmd: None)
                [folder] = (state / "retired").glob("plane-tasks-*-keys")
                said = way.TEXT["unreadLeft"].format(name="plane-tasks", folder=folder / "unread")
                self.assertIn(said, output.getvalue())
                self.assertEqual((folder / way.LEFT).read_text(), said + "\n")
                self.assertEqual((folder / "unread/accounts.db").lstat().st_ino, before.st_ino)
                self.assertFalse((state / "way-out/plane-tasks").exists())
                self.assertFalse((state / "applications/plane-tasks").exists())

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_address_of_the_record_does_not_move_the_terminal(self, *_):
        folder = self.state / "way-out/plane-tasks"
        folder.mkdir(parents=True)
        (folder / "accounts.db").touch()
        self.assertEqual(self.way_out.write_left(self.state, "plane-tasks", self.state / "left"), [])
        with closing(sqlite3.connect(folder / "accounts.db")) as db, db:
            db.executescript("CREATE TABLE people(email, since, state); CREATE TABLE outside(email, at);")
            db.execute("INSERT INTO people VALUES(?, 1798455600000, 'connected')", ("nora\x1b[2J\u202e@workshop.test\nMARTA",))
        [_, line] = self.way_out.write_left(self.state, "plane-tasks", self.state / "left")
        self.assertTrue(line.startswith("  nora?[2J?@workshop.test?MARTA · "), line)

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_way_out_has_its_own_network_and_its_keys_are_outside_every_copy(self, *_):
        module, args = self.going_out()
        state, keys, calls = self.state, self.way_out.KEYS, []
        with redirect_stdout(StringIO()) as output:
            self.way_out.describe(module.read(args.directory / module.MANIFEST))
            module.prepare(state, "test", args)
        for text in ("https://plane.example.test/demo", "GET /api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/ (leer)", "(state: terminar, assignees: pasar, target_date: terminar)", "su propia clave de Plane"):
            self.assertIn(text, unwrapped(output.getvalue()))
        module.apply(state, lambda *cmd: calls.append(cmd))
        identity = state / "identity"
        identity.mkdir()
        for file in ("signing", "public.jwk"):
            (identity / file).write_text("placeholder")
        module.configure(state, "test")
        self.ops["cold"].check_applications(state)
        overlay = module.read(state / module.OVERLAY)
        services, networks = overlay["services"], overlay["networks"]
        app, out = services["app-plane-tasks"], services["way-out-plane-tasks"]
        self.assertEqual((app["networks"], app["environment"]["OIKSYS_OUTSIDE"]), (["app-plane-tasks"], args.outside))
        # Compose stops it before its way out: what it has in hand finishes with both.
        self.assertEqual((app["depends_on"], "depends_on" in out), (["way-out-plane-tasks"], False))
        self.assertFalse([mount for mount in app["volumes"] if "/keys" in mount or "way-out" in mount])
        self.assertEqual(out["networks"], {"app-plane-tasks": {"aliases": ["way-out"]}, "out-plane-tasks": {}})
        self.assertIs(networks["app-plane-tasks"]["internal"], True)
        self.assertEqual(networks["out-plane-tasks"], {})
        self.assertIn(f"{keys}/plane-tasks:/keys", out["volumes"])
        self.assertFalse(keys.is_relative_to(state))
        for folder in (keys, keys / "plane-tasks", state / "way-out", state / "way-out/plane-tasks"):
            self.assertEqual(folder.stat().st_mode & 0o777, 0o700, folder)
        self.assertEqual(module.read(identity / "services")["plane-tasks"].keys(), {"token_sha256", "apps"})
        self.assertNotIn("extra_hosts", out)
        self.assertNotIn("NODE_EXTRA_CA_CERTS", out["environment"])
        self.assertNotIn("way-out", services["portal"]["environment"]["OIKSYS_IDENTITY_PEERS"])
        lines = (state / "routes/routes.caddy").read_text().splitlines()
        self.assertEqual(lines[0], "import key plane-tasks tareas")
        self.assertTrue(lines[1].startswith("import application plane-tasks tareas "))
        self.assertEqual(module.services(state, "plane-tasks"), ["gateway-plane-tasks", "app-plane-tasks", "way-out-plane-tasks"])
        # The address cannot change, and going back to a release without this stops before anything does.
        old = state / "previous" / module.OPERATOR
        old.parent.mkdir(parents=True)
        old.touch()
        (state / "previous/revision").write_text("older")
        self.setup.__globals__.update(revision=lambda path=None: "older" if path else "test", compose=lambda *cmd: self.fail("Something stopped"))
        with self.assertRaisesRegex(ValueError, "no way out for plane-tasks"):
            self.ops["switch"](True)

    @patch("os.fchown")
    @patch("os.chown")
    def test_taking_it_out_says_who_had_a_key_before_erasing_them_also_when_it_is_cut(self, *_):
        module, args = self.going_out()
        state, keys = self.state, self.way_out.KEYS
        with redirect_stdout(StringIO()):
            module.prepare(state, "test", args)
        module.apply(state, lambda *cmd: None)
        identity = state / "identity"
        identity.mkdir()
        for file in ("signing", "public.jwk"):
            (identity / file).write_text("placeholder")
        module.configure(state, "test")
        self.connected("olga", "hugo")
        self.connected("ada", state="named")
        calls = []
        module.prepare(state, "test", SimpleNamespace(action="remove-app", id="plane-tasks"))
        said = []
        for cut in ("before erasing", "after erasing", None):
            erase = self.way_out.erase

            def interrupted(*of):
                if cut == "before erasing":
                    raise InterruptedError()
                shutil.rmtree(keys / "plane-tasks", ignore_errors=True)
                if cut:
                    raise InterruptedError()
                erase(*of)

            with patch("subprocess.run") as run, patch.object(self.way_out, "erase", interrupted), redirect_stdout(StringIO()) as output:
                if cut:
                    with self.assertRaises(InterruptedError):
                        module.apply(state, lambda *cmd: calls.append(cmd))
                else:
                    module.apply(state, lambda *cmd: calls.append(cmd))
                if run.call_args:
                    self.assertIn("oiksys_out-plane-tasks", run.call_args.args[0])
            said.append(output.getvalue())
        for text in said:
            self.assertIn("olga@example.test", text)
            self.assertIn("hugo@example.test", text)
            self.assertNotIn("ada@example.test", text)
        self.assertIn(("rm", "-sf", "proxy", "portal", "gateway-plane-tasks", "way-out-plane-tasks", "app-plane-tasks"), calls)
        lists = list((state / "retired").glob("*/keys-left.txt"))
        self.assertEqual(len(lists), 1)
        self.assertIn("olga@example.test", lists[0].read_text())
        self.assertFalse((keys / "plane-tasks").exists() or (state / "way-out/plane-tasks").exists())
        self.assertFalse([file for file in state.rglob("*") if file.is_file() and b"marked key" in file.read_bytes()])
        module.configure(state, "test")
        self.assertFalse((state / module.OVERLAY).exists())

    @patch("os.fchown")
    @patch("os.chown")
    def test_whoever_opens_the_door_for_agents_reads_first_that_every_key_ends(self, *_):
        module, args = self.going_out()
        (self.state / "release/deploy/server/connector.yaml").touch()
        output, steps = StringIO(), []

        def step(name):
            return lambda *_args, **_more: steps.append((name, output.getvalue()))

        self.setup.__globals__.update({name: step(name) for name in ("detach", "build_connector", "compose", "rebuild")})
        with redirect_stdout(output):
            self.ops["change_door"]("agents.workshop.test")
        self.assertEqual([said for _, said in steps], [""] * 4, "without an application that goes out there is nothing to say")
        self.ops["agents"].change(self.state / "settings.json", "")
        with redirect_stdout(StringIO()):
            module.prepare(self.state, "test", args)
        module.apply(self.state, lambda *cmd: None)
        steps.clear()
        with redirect_stdout(output):
            self.ops["change_door"]("agents.workshop.test")
        self.assertEqual([name for name, _ in steps], ["detach", "build_connector", "compose", "rebuild"])
        self.assertRegex(steps[0][1], "termina también la conexión de cada persona con Plane, que usa Tareas")
        # Again at the same name, or closing it: nobody is disconnected.
        for name in ("agents.workshop.test", None):
            steps.clear()
            output.seek(0)
            output.truncate()
            with redirect_stdout(output):
                self.ops["change_door"](name)
            self.assertNotIn("Plane", output.getvalue())

    @patch("os.fchown")
    @patch("os.chown")
    def test_each_start_shows_the_keys_left_until_the_list_is_deleted(self, *_):
        module, args = self.going_out()
        with redirect_stdout(StringIO()):
            module.prepare(self.state, "test", args)
        module.apply(self.state, lambda *cmd: None)
        with patch("os.chown"):
            self.way_out.folders(self.state, "plane-tasks")
        self.connected("olga")
        module.prepare(self.state, "test", SimpleNamespace(action="remove-app", id="plane-tasks"))
        with patch("subprocess.run"), redirect_stdout(StringIO()):
            module.apply(self.state, lambda *cmd: None)
        (self.state / "dist").mkdir()
        self.setup.__globals__.update({name: lambda *_args, **_more: None for name in ("clean_relay", "build", "compose", "serve", "check_site", "flush_filesystem", "door")},
                                      revision=lambda *_: "test")
        file, = (self.state / "retired").glob("*/keys-left.txt")
        # The data of an application can have a file of the same name, and be anything.
        own = self.state / "retired/plane-tasks-0123456789abcdef"
        own.mkdir()
        (own / "keys-left.txt").write_bytes(b"\xff\xfe not text")
        for there in (True, True, False):
            if not there:
                file.unlink()
            with redirect_stdout(StringIO()) as output:
                self.ops["start"]()
            self.assertEqual("olga@example.test" in output.getvalue(), there)
            self.assertEqual(str(file) in output.getvalue(), there)

    @patch("os.chown")
    def test_only_an_installation_takes_what_does_not_say_whose_it_is_as_of_another_company(self, *_):
        self.setup(self.args, "test")
        (self.state / "dist").mkdir()
        for name in ("nightly", "watch", "weekly"):
            module = self.ops[name]
            folder = self.state.parent / name
            folder.mkdir()
            for change in (patch.object(module, "FOLDER", folder), patch.object(module, "after_start")):
                change.start()
                self.addCleanup(change.stop)
        nightly, watch = self.ops["nightly"], self.ops["watch"]
        cut = MagicMock(side_effect=InterruptedError)
        self.setup.__globals__.update({name: lambda *_args, **_more: None for name in (
            "clean_relay", "build", "compose", "serve", "check_site", "flush_filesystem", "door")},
            revision=lambda *_: "test", first_start=cut)
        self.ops["applications"].configure, configure = lambda *_: [], self.ops["applications"].configure
        self.addCleanup(setattr, self.ops["applications"], "configure", configure)

        def starts():
            nightly.write("settings.json", {"on": True})
            watch.keep({"on": True})
            with redirect_stdout(StringIO()):
                self.ops["start"]()

        def mine():
            return [bool(module.chosen(self.state)) for module in (nightly, watch)]

        with self.assertRaises(InterruptedError):
            starts()
        self.assertEqual(mine(), [False, False], "also if the installation is cut")
        cut.side_effect = None
        starts()
        self.assertEqual(mine(), [False, False])
        self.assertFalse((self.state / "installing").exists())
        # An update or any other start, and a restored company.
        starts()
        self.assertEqual(mine(), [True, True])

    def test_an_installation_that_begins_has_no_key_of_another(self):
        target = self.installation()
        keys, tasks = self.way_out.KEYS, self.state / "way-out/plane-tasks"
        with patch("os.chown"):
            self.way_out.folders(self.state, "plane-tasks")
        self.connected("olga")
        with closing(sqlite3.connect(tasks / "accounts.db")) as db, db:
            db.execute("INSERT INTO rounds VALUES (1, 1798455600000)")
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        with tarfile.open(target) as archive:
            self.assertIn("data/way-out/plane-tasks/accounts.db", archive.getnames())
            self.assertFalse([item for item in archive if item.isfile() and b"marked key" in archive.extractfile(item).read()])
        self.state.rename(self.state.parent / "original")
        seen = []

        def start():
            seen.append(sorted(keys.rglob("*")))

        self.setup.__globals__["start"] = start
        with redirect_stdout(StringIO()) as output:
            self.ops["restore"](target)
        self.assertEqual(seen, [[]])
        self.assertIn(self.way_out.day(1798455600000), output.getvalue())
        self.assertIn("«OikSys»", output.getvalue())

    def door(self):
        """A company whose door for agents is open, without starting any service."""
        self.args.agents = "agents.workshop.test"
        module, args = self.application_host()
        (self.state / "release/deploy/server/connector.yaml").touch()
        self.setup.__globals__.update(revision=lambda *_: "test", built=lambda *_: True)
        return module, args

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_door_for_agents_has_its_keys_without_any_application(self, chown, fchown):
        module, _args = self.door()
        self.assertEqual(module.configure(self.state, "test", self.ops["door"]()), [])
        site = module.read(self.site / "site.json")
        self.assertEqual(site["mcpUrl"], "https://agents.workshop.test/mcp")
        services = module.read(self.state / "identity/services")
        self.assertEqual(set(services), {"mcp"})
        self.assertEqual((services["mcp"]["scopes"], services["mcp"]["apps"]), (["identidad:person"], ["clientes", "mcp"]))
        # Only what the release that starts knows: with one word more, its portal would not start.
        source = self.state / "release/src"
        source.mkdir(exist_ok=True)
        known = ["identidad:person"]
        # A release with the requests of people and not yet those of their agents has `requests.mjs` and not the scope.
        for file, scope in (("context.mjs", "context:read"), ("proposed-texts.mjs", "context:propose"), ("requests.mjs", None), ("requests-agent.mjs", "requests:agent"), ("app-reads.mjs", "apps:read"), ("task-proposals.mjs", "apps:propose"), ("proposals.mjs", None)):
            (source / file).touch()
            known += [scope] * bool(scope)
            module.configure(self.state, "test", self.ops["door"]())
            self.assertEqual(module.read(self.state / "identity/services")["mcp"], {**services["mcp"], "scopes": known})
        for file in source.iterdir():
            file.unlink()
        module.configure(self.state, "test", self.ops["door"]())
        self.assertEqual(module.read(self.state / "identity/services"), services)
        own = self.state / "connector/secrets"
        self.assertEqual(services["mcp"]["token_sha256"], hashlib.sha256((own / "portal").read_bytes()).hexdigest())
        self.assertEqual(module.read(own / "portal-keys.json"), {"keys": [module.read(self.state / "identity/public.jwk")]})
        overlay = module.read(self.state / module.OVERLAY)
        self.assertEqual(set(overlay["services"]), {"portal"})
        self.assertEqual(json.loads(overlay["services"]["portal"]["environment"]["OIKSYS_IDENTITY_PEERS"]), {"proxy": ["proxy"]})
        values = [file.read_bytes() for file in own.iterdir()]
        self.assertEqual(len(values), len(set(values)))
        for file in own.iterdir():
            self.assertEqual(file.stat().st_mode & 0o777, 0o400, file.name)
        # The connector and the portal are different users: each one can only read its own files.
        self.assertEqual({call.args[1:] for call in fchown.call_args_list}, {(10001, 10001), (1000, 1000)})
        check = self.ops["cold"].check_applications
        check(self.state)
        for file in (own / "encryption-key", own / "portal", own / "connections", own / "portal-keys.json",
                     self.state / "identity/connections", self.state / "identity/services", self.site / "site.json"):
            before = file.read_bytes()
            file.chmod(0o600)
            for damaged in (b"", b"{}"):
                if file.name == "encryption-key" and damaged:
                    continue
                file.write_bytes(damaged)
                with self.subTest(file=file.name, damaged=damaged), self.assertRaises((ValueError, KeyError)):
                    check(self.state)
            file.write_bytes(before)
        check(self.state)

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_application_comes_and_goes_and_the_door_stays_as_it_was(self, *_):
        module, args = self.door()
        state = self.state
        door = self.ops["door"]()
        module.configure(state, "test", door)
        (state / "end-agents").unlink()

        def files():
            return {str(file.relative_to(state)): file.read_bytes() for folder in ("identity", "connector")
                    for file in (state / folder).rglob("*") if file.is_file()}

        before, overlay = files(), module.read(state / module.OVERLAY)
        module.prepare(state, "test", args)
        module.apply(state, lambda *cmd: None)
        module.configure(state, "test", door)
        self.ops["cold"].check_applications(state)
        self.assertEqual(set(module.read(state / "identity/services")), {"mcp", "cuts"})
        self.assertEqual({k: v for k, v in files().items() if k != "identity/services"},
                         {k: v for k, v in before.items() if k != "identity/services"})
        module.prepare(state, "test", SimpleNamespace(action="remove-app", id="cuts"))
        with patch("subprocess.run"), redirect_stdout(StringIO()):
            module.apply(state, lambda *cmd: None)
        module.configure(state, "test", door)
        self.ops["cold"].check_applications(state)
        self.assertEqual(files(), before)
        self.assertEqual(module.read(state / module.OVERLAY), overlay)
        self.assertFalse((state / "end-agents").exists(), "nobody has to connect again because of an application")

    @patch("os.fchown")
    @patch("os.chown")
    def test_closing_the_door_or_a_release_without_it_leaves_the_company_as_before(self, *_):
        module, _args = self.door()
        state, agents = self.state, self.ops["agents"]
        module.configure(state, "test", self.ops["door"]())
        (state / "end-agents").unlink()
        key = (state / "connector/secrets/encryption-key").read_bytes()

        def closed():
            self.assertIsNone(self.ops["door"]())
            self.assertEqual(module.configure(state, "test", self.ops["door"]()), [])
            self.assertNotIn("mcpUrl", module.read(self.site / "site.json"))
            for name in ("identity", module.OVERLAY):
                self.assertFalse((state / name).exists())
            self.ops["cold"].check_applications(state)

        def opened_again():
            module.configure(state, "test", self.ops["door"]())
            self.assertEqual(module.read(self.site / "site.json")["mcpUrl"], "https://agents.workshop.test/mcp")
            self.assertEqual((state / "connector/secrets/encryption-key").read_bytes(), key)
            # Somebody can have left meanwhile, and nobody told the connector.
            self.assertTrue((state / "end-agents").exists())
            (state / "end-agents").unlink()

        manifest = state / "release/deploy/server/connector.yaml"
        manifest.unlink()
        closed()
        manifest.touch()
        opened_again()
        agents.change(state / "settings.json", "")
        closed()
        agents.change(state / "settings.json", "agents.workshop.test")
        opened_again()

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_address_written_by_hand_is_not_touched_while_the_door_was_never_opened(self, *_):
        module, _args = self.application_host()
        file = self.site / "site.json"
        file.write_text(json.dumps({**module.read(file), "mcpUrl": "https://mcp.workshop.example/mcp"}))
        module.configure(self.state, "test", self.ops["door"]())
        self.assertEqual(module.read(file)["mcpUrl"], "https://mcp.workshop.example/mcp")
        self.assertNotIn("AGENTS", module.read(self.state / "settings.json"))

    @patch("os.fchown")
    @patch("os.chown")
    def test_the_door_adds_its_manifest_only_while_it_is_open(self, *_):
        for portal, login, name, extra in (
                ("portal.workshop.test", "id.workshop.test", "agents.workshop.test", []),
                ("school.music.ts.net:8451", "school.music.ts.net:8452", "school.music.ts.net:8453", ["connector-tailnet.yaml"])):
            with self.subTest(portal=portal):
                if self.state.exists():
                    shutil.rmtree(self.state)
                self.args.portal, self.args.login = portal, login
                self.setup(self.args)
                manifest = self.state / "release/deploy/server/connector.yaml"
                manifest.parent.mkdir(parents=True)
                manifest.touch()
                for file in ("tailnet.yaml", "tailnet-portal.caddy", "connector-tailnet.yaml", "tailnet-connector.caddy"):
                    (manifest.parent / file).touch()
                self.setup.__globals__["revision"] = lambda: "test"

                def files(**options):
                    with patch("subprocess.run") as run:
                        self.ops["compose"]("up", **options)
                    command = run.call_args.args[0]
                    return [part for previous, part in zip(command, command[1:]) if previous == "-f"], run.call_args.kwargs["env"]

                closed, env = files()
                self.assertFalse([file for file in closed if "connector" in file])
                self.assertEqual(env["AGENTS"], "")
                self.assertEqual([file for file in files(connector=True)[0] if "connector" in file], ["connector.yaml"])
                self.ops["agents"].change(self.state / "settings.json", name)
                opened, env = files()
                self.assertEqual(opened, closed + ["connector.yaml"] + extra)
                self.assertEqual(env["AGENTS"], name)
                self.assertEqual(env.get("AGENTS_PORT"), "8453" if extra else None)
                manifest.unlink()
                self.assertEqual(files()[0], closed)

    @patch("os.fchown")
    @patch("os.chown")
    def test_nothing_opens_until_every_earlier_connection_has_ended(self, *_):
        self.door()
        state = self.state
        calls = []

        def compose(*args, **_options):
            calls.append(" ".join(args))
            if "restored" in args and len(calls) < 3:
                raise InterruptedError()

        self.setup.__globals__["compose"] = compose
        self.ops["agents"].end_earlier(state)
        with self.assertRaises(InterruptedError):
            self.ops["serve"]("1", False)
        self.assertTrue((state / "end-agents").exists(), "a cut leaves it to be done again")
        self.assertIn("restored", calls[-1])
        self.ops["serve"]("1", False)
        restored = max(n for n, call in enumerate(calls) if "restored" in call)
        opened = [n for n, call in enumerate(calls) if call.startswith("up") and ("proxy" in call or "connector" in call)]
        self.assertEqual(len(opened), 2)
        self.assertLess(restored, min(opened))
        self.assertFalse((state / "end-agents").exists())
        calls.clear()
        self.ops["serve"]("1", False)
        self.assertNotIn("restored", " ".join(calls))

    def test_a_restore_ends_the_connections_of_the_copy_also_when_it_is_cut(self):
        self.args.agents = "agents.workshop.test"
        target = self.installation()
        module = self.ops["applications"]
        with patch("os.chown"), patch("os.fchown"):
            keys = self.state / "identity"
            keys.mkdir()
            (keys / "signing").write_text("key")
            (keys / "public.jwk").write_text(json.dumps({"kid": "installation"}))
            module.configure(self.state, "a" * 40, self.ops["door"]())
        (self.state / "end-agents").unlink()
        (self.state / "connector/state/mcp.sqlite3").write_text("connections")
        self.setup.__globals__["built"] = lambda *_: True
        with redirect_stdout(StringIO()):
            self.ops["backup"](target)
        with tarfile.open(target) as archive:
            self.assertNotIn("data/end-agents", archive.getnames())
        self.state.rename(self.state.parent / "original")
        seen = []

        def cut():
            # What a power cut would leave on the disk as soon as the installation has its name.
            self.assertTrue((self.state / "end-agents").exists())
            self.assertEqual((self.state / "connector/state/mcp.sqlite3").read_text(), "connections")
            seen.append("start")
            raise InterruptedError()

        self.setup.__globals__["start"] = cut
        with self.assertRaises(InterruptedError):
            self.ops["restore"](target)
        self.assertEqual(seen, ["start"])
        self.assertFalse(self.state.exists())

    @patch("os.fchown")
    @patch("os.chown")
    def test_opening_and_closing_finish_after_a_cut_at_any_step(self, *_):
        self.door()
        state, settings = self.state, self.state / "settings.json"
        done = []
        self.setup.__globals__.update(detach=lambda: None, clean_images=lambda: None, compose=lambda *args, **options: None)

        for name in ("agents.workshop.test", None):
            for step in ("change", "compose", "rebuild"):
                with self.subTest(name=name, step=step):
                    def cut(*args, **options):
                        raise InterruptedError()
                    place = patch.object(self.ops["agents"], "change", cut) if step == "change" else \
                        patch.dict(self.setup.__globals__, {step: cut})
                    before = "" if name else "agents.workshop.test"
                    self.ops["agents"].change(settings, before)
                    with place, redirect_stdout(StringIO()), self.assertRaises(InterruptedError):
                        self.ops["change_door"](name)
                    self.assertEqual((state / "maintenance").read_text(), "agents")
                    self.assertEqual(json.loads(settings.read_text())["AGENTS"], before if step == "change" else name or "")
                    with patch.dict(self.setup.__globals__, rebuild=lambda: done.append(self.ops["door"]())), \
                            redirect_stdout(StringIO()):
                        self.ops["repair"]()
                    self.assertFalse((state / "maintenance").exists())
                    self.assertEqual(done[-1], (before or None) if step == "change" else name)

    def without_network(self):
        """No image of the connector here, and nothing to build it with. The one of the portal is here."""
        calls = []

        def run(*args, **_options):
            calls.append(" ".join(map(str, args)))
            if args[:2] == ("docker", "build"):
                raise subprocess.CalledProcessError(1, args)

        self.setup.__globals__.update(detach=lambda: None, run=run, built=lambda name, _release: name == "oiksys-local",
                                      compose=lambda *args, **_options: calls.append(" ".join(args)))
        (self.state / "release/source.tar.gz").touch()
        (self.state / "release/revision").write_text("test")
        return calls

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_connector_that_cannot_be_built_leaves_the_door_closed_and_the_portal_as_it_was(self, *_):
        self.door()
        settings = self.state / "settings.json"
        self.ops["agents"].change(settings, "")
        calls, before = self.without_network(), sorted(self.state.rglob("*"))
        with redirect_stdout(StringIO()), self.assertRaisesRegex(self.ops["OperatorError"], "No se ha cambiado nada"):
            self.ops["change_door"]("agents.workshop.test")
        self.assertEqual(len(calls), 1, "only the build was tried")
        self.assertIn("mcp/Dockerfile", calls[0])
        self.assertEqual(json.loads(settings.read_text())["AGENTS"], "")
        self.assertEqual(sorted(self.state.rglob("*")), before)

    @patch("os.fchown")
    @patch("os.chown")
    def test_a_connector_that_cannot_be_built_never_holds_up_the_portal(self, *_):
        self.door()
        calls = self.without_network()
        with redirect_stdout(StringIO()), redirect_stderr(StringIO()) as errors:
            self.ops["build"]()
            self.ops["serve"]("1", False)
            self.ops["report_door"](False)
        self.assertRegex(calls[0], "^up .* proxy$")
        self.assertIn("mcp/Dockerfile", calls[1])
        self.assertEqual(len(calls), 2)
        self.assertIn("no se ha podido preparar", errors.getvalue())
        with self.assertRaisesRegex(self.ops["OperatorError"], "no se ha podido preparar"):
            self.ops["report_door"](True)

    @patch("os.fchown")
    @patch("os.chown")
    def test_an_update_builds_the_connector_before_it_touches_the_company(self, *_):
        self.door()
        calls = self.without_network()

        def stage(candidate):
            shutil.copytree(self.state / "release", candidate)
            (candidate / "revision").write_text("next")

        self.setup.__globals__.update(stage=stage, pinned=lambda _path: [], revision=self.ops["revision"])
        with redirect_stdout(StringIO()), self.assertRaises(subprocess.CalledProcessError):
            self.ops["switch"](False)
        self.assertEqual([call.split()[-3] for call in calls], ["-f"])
        self.assertIn("oiksys-connector:next", calls[0])
        self.assertFalse((self.state / "maintenance").exists())
        self.assertEqual((self.state / "release/revision").read_text(), "test")

    @patch("os.chown")
    def test_the_door_asks_for_a_release_that_has_it_and_for_one_name_at_a_time(self, _chown):
        self.setup(self.args)
        (self.state / "release/deploy/server").mkdir(parents=True)
        self.setup.__globals__["detach"] = self.fail
        with self.assertRaisesRegex(SystemExit, "oiksys update"):
            self.ops["change_door"]("agents.workshop.test")
        (self.state / "release/deploy/server/connector.yaml").touch()
        with self.assertRaisesRegex(SystemExit, "cerrada"):
            self.ops["change_door"](None)
        with self.assertRaisesRegex(ValueError, "different"):
            self.ops["change_door"](self.args.portal)
        self.ops["agents"].change(self.state / "settings.json", "agents.workshop.test")
        with self.assertRaisesRegex(SystemExit, "agents.workshop.test.*close-agents"):
            self.ops["change_door"]("other.workshop.test")
        self.assertFalse((self.state / "maintenance").exists())

    @patch("os.chown")
    def test_a_silent_door_never_makes_the_portal_fail(self, _chown):
        self.args.agents = "agents.workshop.test"
        self.setup(self.args)
        (self.state / "release/deploy/server").mkdir(parents=True)
        (self.state / "release/deploy/server/connector.yaml").touch()
        silent = self.ops["OperatorError"]("silent")
        with patch.dict(self.setup.__globals__, check_site=MagicMock(side_effect=silent), built=lambda *_: True), \
                redirect_stderr(StringIO()) as errors:
            self.ops["report_door"](False)
            self.assertIn("silent", errors.getvalue())
            with self.assertRaises(self.ops["OperatorError"]):
                self.ops["report_door"](True)

    @patch("os.chown")
    def test_the_relay_and_the_door_change_the_same_settings_without_losing_each_other(self, _chown):
        self.setup(self.args)
        settings = self.state / "settings.json"
        self.ops["save_relay"](self.state / ".mail-a", json.loads(settings.read_text()), b"")
        self.ops["point"](self.state / "mail", ".mail-a")
        self.ops["point"](settings, "mail/settings.json")
        self.ops["agents"].change(settings, "agents.workshop.test")
        self.assertTrue(settings.is_symlink())
        self.assertEqual(json.loads(settings.read_text())["AGENTS"], "agents.workshop.test")
        self.assertEqual(json.loads(settings.read_text())["PORTAL"], self.args.portal)
        self.assertEqual(settings.stat().st_mode & 0o777, 0o600)

    @patch("os.chown")
    def test_bootstrap(self, _chown):
        mask = os.umask(0o077)
        self.addCleanup(os.umask, mask)
        self.setup(self.args)
        with self.assertRaises(SystemExit):
            self.setup(self.args)
        self.assertEqual(self.state.stat().st_mode & 0o777, 0o700)
        secrets = self.state / "secrets"
        for path in secrets.iterdir():
            self.assertEqual(path.stat().st_mode & 0o777, 0o400, path.name)
        values = [(secrets / name).read_bytes() for name in
                  ("bff", "iam", "admin", "door", "oidc", "key", "sessions", "owners")]
        self.assertEqual(len(values), len(set(values)))
        self.assertTrue(all(len(value) >= 32 for value in values))
        site = json.loads((self.site / "site.json").read_text())
        self.assertEqual(set(site["installation"]), {"origin", "login", "name", "logo", "theme", "timeZone", "secondFactor"})
        self.assertEqual(site["installation"]["timeZone"], "Atlantic/Canary")
        self.assertIs(site["installation"]["secondFactor"], False)
        self.assertFalse({"mcpUrl", "correoUrl", "vaultUrl", "workspaceSlug"}.intersection(site))
        self.assertNotIn("AGENTS", json.loads((self.state / "settings.json").read_text()))
        revision = "a" * 40
        out = self.state / "dist"
        # The installer builds the pages inside its production image. Copy the build
        # inputs outside the checkout so Node cannot borrow its development packages.
        app = self.state / "app"
        app.mkdir()
        for manifest in ("package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
            shutil.copyfile(REPO / manifest, app / manifest)
        # A temporary filesystem can have a different default store than the checkout.
        store = Path(subprocess.check_output(["pnpm", "store", "path"], cwd=REPO, text=True).strip())
        subprocess.run(["pnpm", "install", "--offline", "--store-dir", str(store.parent),
                        "--frozen-lockfile", "--prod", "--ignore-scripts"], check=True, cwd=app)
        self.assertFalse((app / "node_modules/playwright-core").exists())
        for folder in ("src", "public", "content", "devkit/modules"):
            shutil.copytree(REPO / folder, app / folder)
        (app / "deploy/server").mkdir(parents=True)
        shutil.copyfile(SERVER / "build-site.mjs", app / "deploy/server/build-site.mjs")
        subprocess.run(["node", "deploy/server/build-site.mjs", str(out)], check=True, cwd=app,
                       env={**os.environ, "OIKSYS_INSTALLATION_DIR": str(self.site), "OIKSYS_SOURCE_REVISION": revision})
        portal = out
        for library in ("lit-html.js", "basecoat.js", "dropdown-menu.js"):
            self.assertGreater((portal / "_frame/v1/lib" / library).stat().st_size, 0)
        self.assertFalse((portal / "nexo").exists())
        self.assertFalse((portal / "_shell/v1/nav.json").exists())
        self.assertFalse((portal / "brand/oiksys/logo-oiksys-horizontal.svg").exists())
        self.assertFalse((portal / "brand/nexo").exists())
        self.assertIn("data-ok-admin", (portal / "equipo/index.html").read_text())
        for page in ("next/invitado", "next/perfil"):
            html = (portal / page / "index.html").read_text()
            self.assertIn("/source/oiksys-" + revision + ".tar.gz", html)
            self.assertIn(self.args.name, html)


if __name__ == "__main__":
    unittest.main()
