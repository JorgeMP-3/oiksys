"""Configuration, rotation, turning them off and on, an interrupted change, and acceptance of a release before downtime."""
from contextlib import redirect_stderr, redirect_stdout
from io import BytesIO, StringIO
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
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

    def test_draft_clients_have_their_own_switch_and_survive_a_retry(self):
        settings = self.state / "settings.json"
        settings.write_text(json.dumps({"LAB": "1", "PORTAL": "portal.example.test", "LOGIN": "login.example.test"}))
        choose, compose = OPS["change_draft_clients"], OPS["compose"]
        restarts, calls = [], []

        def run(*args, env, **kwargs):
            calls.append((env["PAGE_DRAFTS"], env["DRAFT_CLIENTS"], "drafts.yaml" in args))

        with patch.dict(choose.__globals__, STATE=self.state, RELEASE=self.release, SETTINGS=settings,
                        revision=lambda: "example", detach=lambda: None, start=lambda: restarts.append(True), run=run):
            compose("config")
            self.assertEqual(calls[-1], ("0", "0", False))
            choose(True)
            compose("config")
            self.assertEqual(calls[-1], ("0", "1", False))
            self.assertEqual(restarts, [])
            OPS["agents"].change(settings, "1", "PAGE_DRAFTS")
            compose("config")
            self.assertEqual(calls[-1], ("1", "1", True))
            with patch.dict(choose.__globals__, start=lambda: sys.exit("interrupted")):
                with self.assertRaises(SystemExit):
                    choose(False)
            for value in (False, False, True, True):
                choose(value)
                compose("config")
                self.assertEqual(calls[-1], ("1", str(int(value)), True))
            self.assertEqual(len(restarts), 4)

    def test_off_by_default_and_no_exit_in_a_lab(self):
        files, config = [], {}
        tools.compose(self.state, self.release, config, files, False)
        self.assertEqual((files, config, list(self.state.iterdir())), ([], {}, []))
        self.save()
        tools.compose(self.state, self.release, config, files, True)
        self.assertEqual(files, ["-f", "tools.yaml"])
        self.assertEqual(config, {"TOOLS_ADDRESS": "http://localhost/workshop"})
        files.clear()
        tools.compose(self.state, self.release, config, files, False)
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
        tools.compose(self.state, self.release, config, [], False)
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


class TurningThemOff(unittest.TestCase):
    """The operator's orders with every service pretended: what is on the disk, in which order, and what a cut leaves."""
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.state = Path(temporary.name) / "installation"
        self.release = SERVER.parents[1]
        (self.state / "site").mkdir(parents=True)
        (self.state / "settings.json").write_text(json.dumps({"LAB": "0"}))
        (self.state / "site/roles.json").write_text("{}")
        self.key = secrets.token_urlsafe(32).encode()
        # Root gives the files to the service account. Anybody else is taken for it.
        for name in ("os.chown", "os.fchown") if os.getuid() else ():
            mocked = patch(name)
            mocked.start()
            self.addCleanup(mocked.stop)
        tools.save(self.state, "workshop", self.key)
        published = self.state / "tools/published"
        (published / "summary/0.1.0").mkdir(parents=True)
        (published / "summary/0.1.0/index.html").write_text("published")
        (published / ".handed-in/index.json").write_text("waiting")
        self.did, self.cut = [], None
        self.globals = dict(STATE=self.state, SITE=self.state / "site", RELEASE=self.release, SETTINGS=self.state / "settings.json",
                            compose=self.compose, start=self.start, detach=lambda: None, build_tools=lambda release: self.did.append("build"),
                            clean_images=lambda: None)

    def compose(self, *args):
        self.step("compose " + " ".join(args))

    def start(self):
        self.step("start")

    def step(self, name):
        """Each one says which folder there was at that moment."""
        self.did.append((name, tools.place(self.state)))
        if self.cut == name:
            self.cut = None
            raise InterruptedError(name)

    def order(self, *args):
        self.did.clear()
        name, *rest = args
        with patch.dict(OPS[name].__globals__, self.globals), redirect_stdout(StringIO()) as output, redirect_stderr(output):
            try:
                OPS[name](*rest)
            finally:
                self.said = output.getvalue()
                self.assertNotIn(self.key.decode(), self.said)
        return self.said

    def tree(self):
        root = self.state / tools.place(self.state)
        return {str(path.relative_to(root)): path.read_bytes() if path.is_file() else None for path in root.rglob("*")}

    def test_off_and_on_again_moves_one_folder_and_deletes_nothing(self):
        before = self.tree()
        taken = "compose rm -sf portal collector publisher rebuilder git-api"
        said = self.order("disable_tools", True)
        # The containers go away first: Docker makes the folder of one that starts and does not find it.
        self.assertEqual(self.did, [(taken, "tools"), ("start", "tools-kept")])
        for text in ("off", "pagesKept", "team", "on"):
            self.assertIn(tools.TEXT[text], said)
        said = self.order("disable_tools", False)
        self.assertEqual(self.did, [("compose rm -sf portal", "tools-kept"), ("start", "tools-closed")])
        self.assertIn(tools.TEXT["pagesClosed"], said)
        # The same order again changes nothing and closes nothing.
        self.assertEqual((self.order("disable_tools", False), self.did), (said, []))
        self.assertEqual(self.tree(), before)
        said = self.order("enable_tools", None)
        self.assertEqual(self.did, ["build", ("compose rm -sf portal", "tools-closed"), ("start", "tools")])
        self.assertIn(tools.TEXT["again"], said)
        self.assertIn("datos inventados", said)
        self.assertEqual(self.tree(), before)
        self.assertFalse((self.state / "maintenance").exists())
        self.assertIn(tools.TEXT["already"], self.order("enable_tools", None))

    def test_a_cut_anywhere_ends_as_it_was_ordered(self):
        for keep, target in ((True, "tools-kept"), (False, "tools-closed")):
            for cut in ("compose rm -sf portal collector publisher rebuilder git-api", "start"):
                with self.subTest(target=target, cut=cut):
                    before, self.cut = self.tree(), cut
                    with self.assertRaises(InterruptedError):
                        self.order("disable_tools", keep)
                    self.assertEqual((self.state / "maintenance").read_text(), target)
                    said = self.order("repair")
                    self.assertEqual(tools.place(self.state), target)
                    self.assertEqual(self.did[-1], ("start", target))
                    self.assertIn(tools.TEXT["off"], said)
                    self.assertFalse((self.state / "maintenance").exists())
                    self.assertEqual(self.tree(), before)
                    self.order("enable_tools", None)

    def test_the_portal_is_told_which_applications_are_left_and_when_one_cannot_be_read(self):
        self.order("disable_tools", False)
        app = self.state / "tools-closed/app"
        for texts, left in (({"connection.json": {"organisation": "Workshop", "slug": "oiksys-workshop", "pem": "PRIVATE KEY"}}, "Workshop/oiksys-workshop"),
                            ({"pending.json": {"organisation": "workshop", "slug": "oiksys-other"}}, "Workshop/oiksys-workshop workshop/oiksys-other"),
                            ({"pending.json": {"organisation": "workshop", "slug": "with ${MONEY} and spaces"}}, "Workshop/oiksys-workshop ?")):
            for name, value in texts.items():
                (app / name).write_text(json.dumps(value))
            config = {}
            tools.compose(self.state, self.release, config, [], False)
            self.assertEqual(config, {"TOOLS_LEFT": left})
        # Turned on, the portal looks for itself.
        self.order("enable_tools", None)
        config = {}
        tools.compose(self.state, self.release, config, [], False)
        self.assertNotIn("TOOLS_LEFT", config)

    def test_a_release_from_before_opens_neither_the_deliveries_nor_the_pages(self):
        older = self.state / "older"
        (older / "deploy/server").mkdir(parents=True)
        for keep in (True, False):
            self.order("disable_tools", keep)
            # This is all that it asks (deploy/server/tools.py until December 2026), also in the timers that it leaves.
            self.assertFalse((self.state / "tools").exists())
            files, config = [], {}
            tools.compose(self.state, older, config, files, False)
            self.assertEqual((files, config), ([], {}))
            tools.compose(self.state, self.release, config, files, False)
            self.assertEqual((files, config), (["-f", "tools-kept.yaml" if keep else "tools-closed.yaml"], {"TOOLS_LEFT": ""}))
            self.order("enable_tools", None)
        with patch.dict(self.globals, RELEASE=older), self.assertRaisesRegex(OPS["OperatorError"], "--close-pages"):
            self.order("disable_tools", True)
        self.assertEqual((tools.place(self.state), self.did), ("tools", []))
        with patch.dict(self.globals, RELEASE=older):
            self.order("disable_tools", False)
        self.assertEqual(tools.place(self.state), "tools-closed")

    def test_the_pages_go_on_without_anything_that_brings_or_publishes(self):
        text = (SERVER / tools.OFF[tools.KEPT]).read_text()
        self.assertEqual(re.findall(r"^  (\w[\w-]*):$", text, re.M), ["portal"])
        self.assertEqual(re.findall(r"^      - (.*)$", text, re.M), ["${STATE}/tools-kept/published:/tools:ro"])
        self.assertNotIn("OIKSYS_TOOL_SERVICES", text)

    def test_what_an_earlier_release_enabled_meanwhile_is_put_aside_whole(self):
        self.order("disable_tools", True)
        before = self.tree()
        tools_now = self.state / "tools"
        shutil.copytree(self.state / "tools-kept", tools_now)
        (tools_now / "published/other").mkdir()
        said = self.order("disable_tools", False)
        self.assertEqual(tools.place(self.state), "tools-closed")
        self.assertIn("published/other", self.tree())
        [aside] = self.state.glob("tools-kept-*")
        self.assertIn(str(aside), said)
        self.assertEqual({str(path.relative_to(aside)): path.read_bytes() if path.is_file() else None for path in aside.rglob("*")}, before)

    def test_status_names_every_folder_and_what_each_one_gave_access_to(self):
        def connected(folder, organisation, slug):
            (self.state / folder / "app/connection.json").write_text(json.dumps({"organisation": organisation, "slug": slug, "pem": self.key.decode()}))
        def said():
            with redirect_stdout(StringIO()) as output:
                tools.status(self.state)
            return output.getvalue()
        connected("tools", "First-Org", "oiksys-first")
        (self.state / "tools/organization").write_text(tools.NOBODY)
        self.order("disable_tools", False)
        self.assertNotIn("otra carpeta", said())
        # A release from before looks only for «tools», and turns them on again with another organisation.
        shutil.copytree(self.state / "tools-closed", self.state / "tools")
        # The same application in both is the one in use: nobody is told to delete it.
        self.assertIn(tools.TEXT["other"].format(folder=self.state / "tools-closed"), said())
        self.assertNotIn("First-Org", said())
        connected("tools", "Second-Org", "oiksys-second")
        self.assertIn(tools.TEXT["enabled"], said())
        self.assertIn("https://github.com/organizations/First-Org/settings/apps/oiksys-first", said())
        self.assertNotIn("Second-Org", said())
        # Closed again, the first one is put aside and still named, here and to whoever administers.
        self.order("disable_tools", False)
        [aside] = self.state.glob("tools-closed-*")
        for text in (str(aside), "First-Org/settings/apps/oiksys-first", "Second-Org/settings/apps/oiksys-second"):
            self.assertIn(text, said())
        config = {}
        tools.compose(self.state, self.release, config, [], False)
        self.assertEqual(config, {"TOOLS_LEFT": "Second-Org/oiksys-second First-Org/oiksys-first"})
        # What the collector left in that one harms no more than in the one that counts.
        (aside / "app/connection.json").write_text("[" * 99_000)
        self.assertIn(tools.TEXT["leftUnknown"], said())

    def test_a_folder_that_its_program_opened_to_others_is_private_again_and_the_portal_opens(self):
        def start():
            tools.prepare(self.state)
            tools.check(self.state, self.release)
            self.step("start")
        self.globals["start"] = start
        for keep, target in ((True, "tools-kept"), (False, "tools-closed")):
            for folder in tools.FOLDERS:
                (self.state / "tools" / folder).chmod(0o755)
            self.order("disable_tools", keep)
            self.assertEqual(self.did[-1], ("start", target))
            self.order("enable_tools", None)
            self.assertEqual({(self.state / "tools" / folder).stat().st_mode & 0o777 for folder in tools.FOLDERS}, {0o700})

    def restore(self, place, damaged=False, **options):
        """A copy with the tools in that folder, on an empty server. What was said when the portal opened, and after."""
        if place != "tools":
            (self.state / "tools").rename(self.state / place)
        (self.state / OPS["cold"].INVENTORY).write_text("{}")
        if damaged:
            (self.state / "way-out/plane-tasks").mkdir(parents=True)
            (self.state / "way-out/plane-tasks/accounts.db").write_bytes(b"not a database")
        archive = self.state.parent / "copy.tar.gz"
        subprocess.run(["tar", "-C", self.state.parent, "-czf", archive, self.state.name], check=True)
        archive.chmod(0o600)
        shutil.rmtree(self.state)
        opened, output, names = [], StringIO(), OPS["restore"].__globals__
        def nothing(*_, **__):
            pass
        with patch.dict(names, STATE=self.state, start=lambda: opened.append((tools.place(self.state), output.getvalue())), compose=nothing,
                        private_installation=lambda *_: False, preflight=nothing, check_database=nothing), \
                patch.object(names["cold"], "verify", nothing), patch.object(names["cold"], "validate", return_value={"LAB": "0", "PORTAL": "", "LOGIN": ""}), \
                patch.object(names["watch"], "before_restore", nothing), patch.object(names["way_out"], "empty", nothing), \
                redirect_stdout(output), redirect_stderr(output):
            OPS["restore"](archive, **options)
        self.assertTrue(self.state.is_dir())
        [(place, before)] = opened
        return place, before, output.getvalue()[len(before):]

    def test_a_restore_says_that_the_pages_open_before_the_portal_does(self):
        self.assertEqual(self.restore("tools"), ("tools", tools.TEXT["restoredOn"] + "\n", ""))

    def test_a_restore_can_keep_the_pages_closed_in_the_same_order(self):
        before = self.tree()
        self.assertEqual(self.restore("tools", close_pages=True), ("tools-closed", tools.TEXT["restoredClosed"] + "\n", ""))
        self.assertEqual(self.tree(), before)

    def test_a_restore_with_the_pages_kept_says_it_too_and_with_them_closed_there_is_nothing_to_say(self):
        self.assertEqual(self.restore("tools-kept"), ("tools-kept", tools.TEXT["restoredKept"] + "\n", ""))
        (self.state / "tools-kept").rename(self.state / "tools")
        self.assertEqual(self.restore("tools-closed"), ("tools-closed", "", ""))

    def test_a_record_that_cannot_be_read_does_not_take_a_restored_company_away(self):
        place, _, after = self.restore("tools", damaged=True)
        self.assertEqual((place, after), ("tools", OPS["way_out"].TEXT["unreadRestored"].format(name="plane-tasks") + "\n"))

    def test_never_enabled_and_incomplete_change_nothing(self):
        self.order("disable_tools", True)
        (self.state / "tools-kept/key").chmod(0o644)
        with self.assertRaisesRegex(ValueError, tools.TEXT["incomplete"]):
            self.order("enable_tools", None)
        self.assertEqual((tools.place(self.state), self.did), ("tools-kept", []))
        shutil.rmtree(self.state / "tools-kept")
        with self.assertRaisesRegex(SystemExit, tools.TEXT["never"]):
            self.order("disable_tools", True)
        self.assertEqual(self.did, [])
        self.assertFalse((self.state / "maintenance").exists())

    def test_a_new_token_turns_them_on_with_that_one(self):
        self.order("disable_tools", False)
        self.key = secrets.token_urlsafe(32).encode()
        with patch.object(tools, "read_key", return_value=self.key):
            said = self.order("enable_tools", "workshop")
        self.assertIn(tools.TEXT["again"], said)
        self.assertEqual((tools.place(self.state), (self.state / "tools/key").read_bytes()), ("tools", self.key))
        self.assertEqual((self.state / "tools/published/.handed-in/index.json").read_text(), "waiting")

    def test_it_says_what_is_left_in_github_and_never_a_key(self):
        said = self.order("disable_tools", False)
        self.assertIn("leer workshop, que vale hasta que caduque", said)
        app = self.state / "tools-closed/app"
        used = {"state": "on", "organisation": "Taller-Azul", "slug": "oiksys-taller-azul-1a2b", "pem": self.key.decode()}
        (app / "connection.json").write_text(json.dumps(used))
        (app / "pending.json").write_text(json.dumps({**used, "slug": "oiksys-taller-azul-3c4d"}))
        (self.state / "tools-closed/organization").write_text(tools.NOBODY)
        said = self.order("disable_tools", False)
        for slug in ("1a2b", "3c4d"):
            self.assertIn(f"https://github.com/organizations/Taller-Azul/settings/apps/oiksys-taller-azul-{slug}", said)
        self.assertNotIn("caduque", said)
        # The collector writes in that folder: what is not a name is not repeated, and nothing there is followed nor waited for.
        (app / "pending.json").unlink()
        for bad in ('{"organisation": "\\u001b[2J", "slug": "a"}', '["organisation"]', "{", "", "[" * 99_000, '{"a":' * 19_000):
            (app / "connection.json").write_text(bad)
            said = self.order("disable_tools", False)
            self.assertIn(tools.TEXT["leftUnknown"], said)
            self.assertNotIn("\x1b", said)
        (app / "connection.json").unlink()
        (app / "connection.json").symlink_to(self.state / "settings.json")
        self.assertIn(tools.TEXT["leftUnknown"], self.order("disable_tools", False))
        (app / "connection.json").unlink()
        os.mkfifo(app / "connection.json")
        self.assertIn(tools.TEXT["leftUnknown"], self.order("disable_tools", False))
        (app / "connection.json").unlink()
        said = self.order("disable_tools", False)
        self.assertIn(tools.TEXT["leftNothing"], said)
        self.assertNotIn(tools.TEXT["left"], said)
        for bad in ("../x\\u001b[2J", ""):
            (self.state / "tools-closed/organization").write_text(bad)
            said = self.order("disable_tools", False)
            self.assertIn(tools.TEXT["leftUnknownKey"], said)
            self.assertNotIn(tools.TEXT["leftNothing"], said)
        (self.state / "tools-closed/organization").unlink()
        self.assertIn(tools.TEXT["leftUnknownKey"], self.order("disable_tools", False))


if __name__ == "__main__":
    unittest.main()
