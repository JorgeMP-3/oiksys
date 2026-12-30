"""Configuration, rotation, an interrupted change, and acceptance of a release before downtime."""
from contextlib import redirect_stdout
from io import BytesIO, StringIO
import os
from pathlib import Path
import runpy
import secrets
import signal
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SERVER = Path(__file__).resolve().parents[1]
OPS = runpy.run_path(str(SERVER / "oiksys"))
tools = OPS["tools"]


class ToolInstallation(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.state = Path(temporary.name) / "installation"
        self.state.mkdir()
        self.release = SERVER.parents[1]
        self.key = secrets.token_urlsafe(32).encode()

    def save(self):
        with patch("os.chown"), patch("os.fchown"):
            tools.save(self.state, "workshop", self.key)

    def test_off_by_default_and_no_exit_in_a_lab(self):
        files, config = [], {}
        tools.compose(self.state, config, files, False)
        self.assertEqual((files, config, list(self.state.iterdir())), ([], {}, []))
        self.save()
        tools.compose(self.state, config, files, True)
        self.assertEqual(files, ["-f", "tools.yaml"])
        self.assertEqual(config, {"TOOLS_ADDRESS": "http://localhost/workshop"})
        files.clear()
        tools.compose(self.state, config, files, False)
        self.assertEqual(files, ["-f", "tools.yaml", "-f", "git-api.yaml"])
        self.assertEqual(config, {"TOOLS_ADDRESS": "https://github.com/workshop"})

    @unittest.skipUnless(os.getuid() == 0, "root assigns the folders to the service account")
    def test_without_a_token_an_owner_connects_it_and_every_release_still_starts(self):
        with redirect_stdout(StringIO()) as output:
            key = tools.read_key(self.state, self.release, None, False)
        self.assertIn("datos inventados", output.getvalue())
        tools.save(self.state, None, key)
        tools.check(self.state, self.release)
        root, config = self.state / "tools", {}
        tools.compose(self.state, config, [], False)
        # What a release that only knows tokens asks for: a name, and a key of the right size and shape.
        self.assertRegex(config["TOOLS_ADDRESS"], r"^https://github\.com/[a-z0-9-]+$")
        self.assertIn(f'const NOBODY = "{tools.NOBODY}"', (self.release / "deploy/herramientas/collector.mjs").read_text())
        self.assertRegex((root / "key").read_bytes(), rb"^[A-Za-z0-9_-]{16,512}$")
        info = (root / "app").stat()
        self.assertEqual((info.st_uid, info.st_mode & 0o777), (1000, 0o700))
        # A token for an organisation comes after: it counts, and what was connected goes.
        for file in ("connection.json", "pending.json"):
            (root / "app" / file).write_text("synthetic")
        tools.save(self.state, "workshop", self.key)
        self.assertEqual(tools.organization(self.state), "workshop")
        self.assertEqual(((root / "key").read_bytes(), list((root / "app").iterdir())), (self.key, []))
        with tempfile.TemporaryDirectory() as older:
            older = Path(older)
            for file in ("deploy/rebuild/server.mjs", "deploy/server/tools.yaml", "deploy/server/git-api.yaml"):
                (older / file).parent.mkdir(parents=True, exist_ok=True)
                (older / file).touch()
            tools.check(self.state, older)
            with self.assertRaisesRegex(ValueError, tools.TEXT["first"]):
                tools.read_key(self.state, older, None, False)

    @unittest.skipUnless(os.getuid() == 0, "root assigns the folders to the service account")
    def test_an_installation_from_before_gets_the_folder_when_it_starts(self):
        tools.prepare(self.state)
        self.assertEqual(list(self.state.iterdir()), [])
        tools.save(self.state, "workshop", self.key)
        app = self.state / "tools/app"
        app.rmdir()
        tools.check(self.state, self.release)
        tools.prepare(self.state)
        (app / "connection.json").write_text("synthetic")
        tools.prepare(self.state)
        self.assertEqual((app.stat().st_uid, (app / "connection.json").read_text()), (1000, "synthetic"))
        tools.check(self.state, self.release)
        app.chmod(0o755)
        with self.assertRaises(ValueError):
            tools.check(self.state, self.release)

    def test_status_counts_the_private_trials_only_when_enabled(self):
        with redirect_stdout(StringIO()) as output:
            tools.status(self.state)
        self.assertEqual(output.getvalue(), "")
        self.save()
        trials = self.state / "tools/published/.handed-in"
        (trials / "index.json").write_bytes(b"x" * 4096)
        with redirect_stdout(StringIO()) as output:
            tools.status(self.state)
        self.assertRegex(output.getvalue(), r"[1-9][0-9]* KiB")
        self.assertNotIn(self.key.decode(), output.getvalue())
        with patch("subprocess.run", return_value=SimpleNamespace(returncode=1)), redirect_stdout(StringIO()) as output:
            tools.status(self.state)
        self.assertIn(tools.TEXT["unavailable"], output.getvalue())

    def test_only_a_name_and_a_private_terminal_outside_the_lab(self):
        terminal = SimpleNamespace(isatty=lambda: False, buffer=BytesIO(self.key + b"\n"))
        with patch.object(tools.sys, "stdin", terminal), redirect_stdout(StringIO()) as output:
            for name in ("", "someone/else", "a?", "-other", "..", "https://workshop.test"):
                with self.assertRaises(ValueError):
                    tools.read_key(self.state, self.release, name, True)
            with self.assertRaises(ValueError):
                tools.read_key(self.state, self.release, "workshop", False)
            self.assertTrue(tools.read_key(self.state, self.release, "workshop", True) == self.key)
        self.assertNotIn(self.key.decode(), output.getvalue())
        self.assertIn("datos inventados", output.getvalue())
        self.save()
        with self.assertRaises(ValueError):
            tools.read_key(self.state, self.release, "another", True)

    @unittest.skipUnless(os.getuid() == 0, "root assigns the secret to the service account")
    def test_killing_first_activation_after_writing_the_key_leaves_nothing_outside(self):
        child = """
import os, secrets, signal, sys, tools
from pathlib import Path
tools.flush_filesystem = lambda path: os.kill(os.getpid(), signal.SIGKILL)
tools.save(Path(sys.argv[1]), "workshop", secrets.token_bytes(32))
"""
        killed = subprocess.run([sys.executable, "-c", child, self.state], cwd=SERVER, capture_output=True)
        self.assertEqual(killed.returncode, -signal.SIGKILL)
        self.assertEqual(list(self.state.parent.iterdir()), [self.state])
        self.assertFalse(tools.enabled(self.state))
        self.assertTrue((self.state / ".tools-incoming/key").is_file())
        tools.discard_staging(self.state)
        self.assertEqual(list(self.state.iterdir()), [])
        tools.save(self.state, "workshop", self.key)
        tools.check(self.state, self.release)

    def test_a_cut_keeps_one_key_and_no_staging_file_in_the_installation(self):
        self.save()
        root = self.state / "tools"
        before = set(root.iterdir())
        old = self.key
        self.key = secrets.token_urlsafe(32).encode()
        replace = Path.replace

        def interrupted(path, target):
            if target == root / "key":
                raise InterruptedError()
            return replace(path, target)

        with patch.object(Path, "replace", interrupted), self.assertRaises(InterruptedError):
            self.save()
        self.assertTrue((root / "key").read_bytes() == old)
        self.assertEqual(set(root.iterdir()), before)
        self.save()
        self.assertTrue((root / "key").read_bytes() == self.key)
        self.assertEqual((root / "key").stat().st_mode & 0o777, 0o400)

    @unittest.skipUnless(os.getuid() == 0, "root assigns the secret to the service account")
    def test_copy_validation_and_rollback_refuse_incomplete_state_before_stopping(self):
        tools.save(self.state, "workshop", self.key)
        tools.check(self.state, self.release)
        key = self.state / "tools/key"
        key.chmod(0o644)
        with self.assertRaises(ValueError):
            tools.check(self.state, self.release)
        key.chmod(0o400)
        for folder in ("release", "previous"):
            (self.state / folder).mkdir()
            (self.state / folder / "revision").write_text(folder)
        # A previous release can know how to collect without knowing how to rebuild.
        server = self.state / "previous/deploy/server"
        server.mkdir(parents=True)
        for file in (tools.MANIFEST, tools.EXIT):
            (server / file).touch()
        with patch.dict(OPS["switch"].__globals__, STATE=self.state, RELEASE=self.state / "release", compose=self.fail):
            with self.assertRaisesRegex(ValueError, tools.TEXT["first"]):
                OPS["switch"](True)
        self.assertFalse((self.state / "maintenance").exists())
        key.unlink()
        with self.assertRaises(FileNotFoundError):
            tools.check(self.state, self.release)


if __name__ == "__main__":
    unittest.main()
