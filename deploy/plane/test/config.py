"""Small checks that run without Docker."""
import importlib.machinery
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

here = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(here), str(here.parent / "server")]
import board
import stack
import way_out


class Config(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.example = board.read(here / "example.json")

    def test_kinds(self):
        value = board.tasks(self.example)
        self.assertEqual(value["schema_version"], "oiksys.plane-tasks.kinds.v1")
        self.assertEqual(value["kinds"][0]["steps"], self.example["kinds"][0]["steps"])
        self.assertNotIn("owner", value)

    def test_invalid(self):
        path = self.root / "board.json"
        for key, value in (("columns", ["a", "b", "c"]), ("columns", ["Publicado", "b", "Publicado"]),
                           ("columns", ["a", "A", "Publicado"]), ("kinds", []), ("choices", [1]),
                           ("projects", [["X", "A"], ["X", "B"]]), ("projects", [["X", "A"], ["Y", "A"]]),
                           ("labels", []), ("months", ["2027-13"]), ("workspace", "../"), ("host", "bad host"),
                           ("kinds", [{"id": "test", "name": "A", "steps": ["A", "a"]}]),
                           ("timezone", "/etc"), ("extra", True), ("file_limit_mib", 0),
                           ("file_limit_mib", 1.1), ("file_limit_mib", True), ("file_limit_mib", 4097)):
            path.write_text(json.dumps({**self.example, key: value}))
            with self.subTest(key=key), self.assertRaises(SystemExit):
                board.read(path)
        path.write_text('{"host":1,"host":2}')
        with self.assertRaisesRegex(SystemExit, "JSON"):
            board.read(path)

    def test_network_and_images(self):
        for version in ("1.5.1", "1.5.3"):
            config = stack.compose(self.example, version)
            self.assertTrue(config["networks"]["default"]["internal"])
            services = config["services"]
            for item in services.values():
                self.assertNotIn("ports", item)
                self.assertRegex(item["image"], "@sha256:[a-f0-9]{64}$")
                self.assertEqual(item["dns"], ["127.0.0.1"])
            self.assertEqual(int(services["api"]["environment"]["FILE_SIZE_LIMIT"]), 256 * 1024**2)
            self.assertGreater(int(services["proxy"]["environment"]["FILE_SIZE_LIMIT"]), 256 * 1024**2)
            larger = stack.compose({**self.example, "file_limit_mib": 512}, version)["services"]
            for name in ("api", "proxy"):
                self.assertGreaterEqual(int(larger[name]["environment"]["FILE_SIZE_LIMIT"]), 512 * 1024**2)

    def test_one_way_out(self):
        with patch.object(way_out, "folders", return_value=(self.root, self.root)):
            def get(name="plane-tasks", private=True):
                return way_out.configure(self.root, name, "https://plane.example.test/equipo", "private", self.root, private_host=private)
            self.assertNotIn("extra_hosts", get(private=False))
            folder = self.root / "private-outside/plane-tasks"
            folder.mkdir(parents=True)
            for host in ("another.test 10.1.1.1", "plane.example.test 127.0.0.1", "plane.example.test 198.51.100.1"):
                (folder / "host").write_text(host)
                with self.assertRaises(ValueError):
                    get()
            (folder / "host").write_text("plane.example.test 10.1.1.1")
            with self.assertRaises(ValueError):
                get()
            (folder / "root.crt").write_bytes(Path("/etc/ssl/certs/ca-certificates.crt").read_bytes())
            self.assertEqual(get()["extra_hosts"], {"plane.example.test": "10.1.1.1"})
            self.assertNotIn("NODE_EXTRA_CA_CERTS", get("other", private=False)["environment"])

    def test_interrupted_dump(self):
        loader = importlib.machinery.SourceFileLoader("installer", str(here / "plane"))
        module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
        loader.exec_module(module)
        module.DUMP = self.root / "plane.dump"
        module.DUMP.write_bytes(b"good")
        for failure in (0, 1):
            with patch.object(module, "dc", side_effect=[None] * failure + [RuntimeError()]):
                with self.assertRaises(RuntimeError):
                    module.backup()
                self.assertEqual(module.DUMP.read_bytes(), b"good")


if __name__ == "__main__":
    unittest.main()
