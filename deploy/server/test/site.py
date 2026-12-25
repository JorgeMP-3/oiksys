#!/usr/bin/env python3
"""Rehearse file generation and the standalone build without a Docker daemon or an SMTP relay."""
import json
import os
from pathlib import Path
import runpy
import subprocess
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
        self.setup = runpy.run_path(str(SERVER / "oiksys"))["setup"]
        self.setup.__globals__.update(STATE=self.state, SITE=self.site, SETTINGS=self.state / "settings.json")
        self.args = SimpleNamespace(lab=True, name="Taller Azul", owner="owner@workshop.test",
                                    portal="portal.workshop.test", login="id.workshop.test",
                                    logo=SERVER / "test/workshop.svg")

    def test_bad_addresses_leave_no_partial_installation(self):
        for portal in [self.args.login, "portal.workshop.example", "portal.workshop.test/foo", "https://test"]:
            self.args.portal = portal
            with self.assertRaises(SystemExit):
                self.setup(self.args)
            self.assertFalse(self.state.exists())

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
        self.assertEqual(set(site["installation"]), {"origin", "login", "name", "logo", "theme"})
        self.assertFalse({"mcpUrl", "correoUrl", "vaultUrl", "workspaceSlug"}.intersection(site))
        revision = "a" * 40
        out = self.state / "dist"
        subprocess.run(["node", "--input-type=module", "-e",
                        "import {buildAll} from './src/build.mjs'; await buildAll(process.argv[1])", str(out)],
                       check=True, cwd=REPO, env={**os.environ, "OIKSYS_INSTALLATION_DIR": str(self.site),
                                                "OIKSYS_SOURCE_REVISION": revision})
        portal = out / "oiksys"
        self.assertIn("data-local", (portal / "equipo/index.html").read_text())
        self.assertIn("PLANE = null", (portal / "equipo/installation.js").read_text())
        for page in ("tu-proyecto", "next/perfil"):
            html = (portal / page / "index.html").read_text()
            self.assertIn("/source/oiksys-" + revision + ".tar.gz", html)
            self.assertIn(self.args.name, html)


if __name__ == "__main__":
    unittest.main()
