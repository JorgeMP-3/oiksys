#!/usr/bin/env python3
"""Rehearse file generation and the standalone build without a Docker daemon or an SMTP relay."""
from contextlib import redirect_stderr, redirect_stdout
from io import BytesIO, StringIO
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import mock_open, patch


SERVER = Path(__file__).resolve().parents[1]
REPO = SERVER.parents[1]


class Installation(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.state = Path(work.name) / "data"
        self.site = self.state / "site"
        self.ops = runpy.run_path(str(SERVER / "oiksys"))
        self.setup = self.ops["setup"]
        self.setup.__globals__.update(STATE=self.state, SITE=self.site, SETTINGS=self.state / "settings.json",
                                      RELEASE=self.state / "release")
        self.args = SimpleNamespace(lab=True, name="Taller Azul", owner="owner@workshop.test", owner_name="Irene  Roble",
                                    portal="portal.workshop.test", login="id.workshop.test",
                                    logo=SERVER / "test/workshop.svg", time_zone="Atlantic/Canary")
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
        self.setup.__globals__.update(open=mock_open(), head=lambda: "original", preflight=lambda: None,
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
        self.args.owner = "other@workshop.test"
        with self.assertRaisesRegex(SystemExit, "oiksys start"):
            self.ops["install"](self.args)

    def test_rehearsal_links_each_capture_under_one_name(self):
        guide = REPO / "docs/installation-rehearsal.md"
        captures = set(re.findall(r"\((images/install/[^)]+\.png)\)", guide.read_text()))
        self.assertIn("images/install/login.png", captures)
        hashes = {hashlib.sha256((guide.parent / file).read_bytes()).digest() for file in captures}
        self.assertEqual(len(captures), len(hashes))

    def test_publish_only_ipv4_to_preserve_client_addresses_for_sign_in(self):
        manifest = (SERVER / "compose.yaml").read_text()
        ports = re.findall(r"^    ports: (.+)$", manifest, re.M)
        self.assertEqual([json.loads(line) for line in ports], [["0.0.0.0:80:80", "0.0.0.0:443:443"]])

    def test_bad_addresses_leave_no_partial_installation(self):
        for portal in [self.args.login, "portal.workshop.example", "portal.workshop.test/foo", "https://test"]:
            self.args.portal = portal
            with self.assertRaises(SystemExit):
                self.setup(self.args)
            self.assertFalse(self.state.exists())

    def test_bad_name_or_missing_logo_leaves_no_state(self):
        self.args.name = "Muebles Ñandú & Faro"
        with self.assertRaisesRegex(SystemExit, "company name"):
            self.setup(self.args)
        self.args.name = "Muebles Ñandú y Faro"
        self.args.logo = self.site / "missing.svg"
        with self.assertRaisesRegex(SystemExit, "Cannot read the logo"):
            self.setup(self.args)
        self.assertFalse(self.state.exists())

    def test_the_owner_has_their_own_name(self):
        for bad in ["owner@workshop.test", "1", "Irene\u0000", "<b>Irene</b>", "a_b"]:
            self.args.owner_name = bad
            with self.assertRaisesRegex(SystemExit, "your name"):
                self.setup(self.args)
            self.assertFalse(self.state.exists())
        for given, kept in [("Irene  Roble", "Irene Roble"), ("Mª José O'Neill", "Mª José O'Neill"), ("", "")]:
            self.args.owner_name = given
            with redirect_stderr(StringIO()):
                self.assertEqual(self.ops["owner_name"](self.args), kept)

    def test_unknown_time_zone_leaves_no_state(self):
        self.args.time_zone = "Canarias"
        with self.assertRaisesRegex(SystemExit, "Unknown time zone Canarias.*Atlantic/Canary"):
            self.setup(self.args)
        self.assertFalse(self.state.exists())

    @patch("socket.create_connection", side_effect=ConnectionRefusedError)
    def test_missing_public_certificate_fails_setup(self, _connect):
        with self.assertRaisesRegex(self.ops["OperatorError"], "HTTPS.*oiksys-proxy-1.*oiksys stop.*oiksys start"):
            self.ops["check_https"]({"LAB": "0", "PORTAL": self.args.portal, "LOGIN": self.args.login}, timeout=0)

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

    def installation(self):
        with patch("os.chown"):
            self.setup(self.args)
        self.setup.__globals__.update(compose=lambda *args: None, start=lambda: None)
        release = self.state / "release"
        server = release / "deploy/server"
        server.mkdir(parents=True)
        for name in ("compose.yaml", "Caddyfile", "init.sql", "Dockerfile", "bootstrap.mjs", "iam/configure.py",
                     "iam/invitations.py", "iam/theme.css", "iam/es.json", "test/lab.yaml"):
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
        caddy = self.state / "caddy/caddy"
        for prefix in ("pki/authorities/local/root", *(f"certificates/local/{name}/{name}"
                                                      for name in (self.args.login, self.args.portal))):
            for suffix in (".key", ".crt"):
                file = caddy / (prefix + suffix)
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(secrets.token_bytes(32))
        return self.state.parent / "copy.tgz"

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
    def test_restore_detaches_before_creating_a_private_candidate(self, *_):
        self.addCleanup(os.umask, os.umask(0o077))
        calls = []
        self.setup.__globals__.update(open=mock_open(), detach=lambda: calls.append("detach"),
                                      restore=lambda archive: calls.append(archive))
        with patch("sys.argv", ["oiksys", "restore", "copy.tar.gz"]):
            self.ops["main"]()
        self.assertEqual(calls, ["detach", Path("copy.tar.gz")])

    def test_incomplete_restore_does_not_claim_the_server(self):
        source = self.state.parent / "empty.tgz"
        with tarfile.open(source, "w:gz"):
            pass
        source.chmod(0o600)
        with self.assertRaisesRegex(self.ops["OperatorError"], "incompleta"):
            self.ops["restore"](source)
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

        release(self.state / "release", "previous")
        self.setup.__globals__.update(stage=lambda path: release(path, "broken"),
                                      compose=record, rebuild=lambda: record("start"))
        with redirect_stderr(StringIO()) as errors, self.assertRaises(subprocess.CalledProcessError):
            self.ops["switch"](False)
        self.assertIn("Returning to the previous version.", errors.getvalue())
        self.assertEqual(self.ops["revision"](), "previous")
        self.assertEqual(calls, [("down", "previous"), ("start", "broken"),
                                 ("down", "broken"), ("start", "previous")])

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
            self.assertEqual(command[-1], "routes")
            directory = command[command.index("-v") + 1].split(":")[0]
            return original(["node", SERVER / "application.mjs", "routes"],
                            env={**os.environ, "OIKSYS_INSTALLATION_DIR": directory}, stderr=subprocess.PIPE)

        docker = patch("subprocess.check_output", side_effect=node)
        docker.start()
        self.addCleanup(docker.stop)
        args = SimpleNamespace(action="add-app", directory=self.state.parent / "cuts", roles=["admin", "member"])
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
        with patch("sys.argv", ["oiksys", "add-app", str(args.directory), "--roles", "admin"]), \
                redirect_stderr(StringIO()) as errors, self.assertRaises(SystemExit):
            self.ops["main"]()
        self.assertIn("--digest", errors.getvalue())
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
    def test_application_restart_checks_the_pending_package(self, *_):
        module, args = self.application_host()
        module.prepare(self.state, "test", args)
        (self.state / ".application-change/package/server/index.mjs").write_text("changed")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            module.apply(self.state, self.fail)
        self.assertEqual(module.installed(self.state), [])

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
        started = module.read(state / module.OVERLAY)["services"]["app-reserve"]["environment"]
        self.assertEqual(started["TZ"], module.read(self.site / "site.json")["installation"]["timeZone"])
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
        self.assertEqual(set(site["installation"]), {"origin", "login", "name", "logo", "theme", "secondFactor", "timeZone"})
        self.assertIs(site["installation"]["secondFactor"], False)
        self.assertEqual(site["installation"]["timeZone"], "Atlantic/Canary")
        self.assertFalse({"mcpUrl", "correoUrl", "vaultUrl", "workspaceSlug"}.intersection(site))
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
        for folder in ("src", "public", "content", "modulos/equipo/web", "devkit/modules"):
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
        self.assertIn('data-installed="clientes"', (portal / "equipo/index.html").read_text())
        for page in ("next/invitado", "next/perfil"):
            html = (portal / page / "index.html").read_text()
            self.assertIn("/source/oiksys-" + revision + ".tar.gz", html)
            self.assertIn(self.args.name, html)


if __name__ == "__main__":
    unittest.main()
