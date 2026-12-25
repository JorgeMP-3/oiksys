#!/usr/bin/env python3
"""Rehearse file generation and the standalone build without a Docker daemon or an SMTP relay."""
from contextlib import redirect_stderr
from io import StringIO
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import subprocess
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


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
        with self.assertRaisesRegex(self.ops["OperatorError"], "HTTPS unavailable.*oiksys-proxy-1"):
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

    def test_incomplete_restore_does_not_claim_the_server(self):
        source = self.state.parent / "empty.tgz"
        with tarfile.open(source, "w:gz"):
            pass
        source.chmod(0o600)
        with self.assertRaisesRegex(SystemExit, "Incomplete archive"):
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
        self.assertEqual(set(site["installation"]), {"origin", "login", "name", "logo", "theme", "timeZone"})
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
