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
sys.path.insert(0, str(here))
import board
import stack


def installer():
    loader = importlib.machinery.SourceFileLoader("installer", str(here / "plane"))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(module)
    return module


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
        self.assertEqual(value["kinds"][0]["waits"], {"Publicar": ["Diseño"]})
        self.assertEqual(value["kinds"][1]["waits"], {"Publicar": ["Diseño"], "Publicar vídeo": ["Vídeo"]})
        self.assertEqual(value["finishes"], {"step": "Hecho", "piece": "Publicado"})
        self.assertNotIn("owner", value)

    def test_waits(self):
        path = self.root / "board.json"
        image, video = self.example["kinds"]
        for waits in (None, [], {"Publicar": []}, {"No": ["Diseño"]}, {"Publicar": ["Vídeo"]},
                      {"Publicar": ["Diseño", "Diseño"]}, {"Publicar": [{}]}, {"Diseño": ["Diseño"]},
                      {"Diseño": ["Publicar"], "Publicar": ["Diseño"]}):
            image["waits"] = waits
            path.write_text(json.dumps(self.example))
            with self.subTest(waits=waits), self.assertRaisesRegex(SystemExit, "Imagen"):
                board.read(path)
        del image["waits"]
        video["waits"]["Publicar vídeo"] = ["Publicar", "Vídeo"]
        path.write_text(json.dumps(self.example))
        self.assertEqual(board.read(path), self.example)
        video["waits"]["Diseño"] = ["Publicar vídeo"]
        path.write_text(json.dumps(self.example))
        with self.assertRaisesRegex(SystemExit, "sí mismo"):
            board.read(path)

    def test_finishes(self):
        path = self.root / "board.json"
        for field, value in (("columns", ["A", "B", "Publicado", "Hecho"]),
                             ("columns", ["A", "B", "Publicado"]), ("columns", ["A", "Publicado", "Hecho", "Publicado"]),
                             ("finishes", None), ("finishes", {"step": "Hecho"}),
                             ("finishes", {"step": "Diseño", "piece": "Publicado"}),
                             ("finishes", {"step": "Publicado", "piece": "Hecho"})):
            path.write_text(json.dumps({**self.example, field: value}))
            with self.subTest(field=field, value=value), self.assertRaises(SystemExit):
                board.read(path)
        finishes = self.example.pop("finishes")
        path.write_text(json.dumps(self.example))
        self.assertEqual(board.tasks(board.read(path))["finishes"], finishes)

    def test_publish_only_after_board(self):
        module = installer()
        module.KINDS = self.root / "kinds.json"
        with patch.object(module, "dc") as dc:
            module.seed(self.example, make_board=False)
            self.assertFalse(module.KINDS.exists())
            self.assertFalse(json.loads(dc.call_args_list[0].kwargs["input"])[2])
            for failure in (0, 1):
                dc.side_effect = [None] * failure + [RuntimeError()]
                with self.assertRaises(RuntimeError):
                    module.seed(self.example)
                self.assertFalse(module.KINDS.exists())
            dc.side_effect = None
            module.seed(self.example)
            self.assertEqual(json.loads(module.KINDS.read_text()), board.tasks(self.example))
            with self.assertRaises(SystemExit):
                module.seed(self.example)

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

    def test_unreadable_board_and_email(self):
        path = self.root / "board.json"
        with self.assertRaisesRegex(SystemExit, "ruta"):
            board.read(path)
        path.write_bytes(b"\xff")
        with self.assertRaisesRegex(SystemExit, "UTF-8"):
            board.read(path)
        for email in ("first..last@example.test", "user@example..test", "user@-host.test", "a" * 65 + "@example.test"):
            path.write_text(json.dumps({**self.example, "owner": email}))
            with self.subTest(email=email), self.assertRaisesRegex(SystemExit, "correo"):
                board.read(path)
        path.write_text(json.dumps({**self.example, "owner": "first.last+plane@example.test"}))
        self.assertEqual(board.read(path)["owner"], "first.last+plane@example.test")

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

    def test_interrupted_dump(self):
        module = installer()
        module.DUMP = self.root / "plane.dump"
        module.DUMP.write_bytes(b"good")
        for failure in (0, 1):
            with patch.object(module, "dc", side_effect=[None] * failure + [RuntimeError()]):
                with self.assertRaises(RuntimeError):
                    module.backup()
                self.assertEqual(module.DUMP.read_bytes(), b"good")

    def test_request_limits(self):
        for version in ("1.5.1", "1.5.3"):
            services = stack.compose(self.example, version)["services"]
            env = services["api"]["environment"]
            self.assertEqual(env["API_KEY_RATE_LIMIT"], "300/minute")
            self.assertEqual(env["AUTHENTICATION_RATE_LIMIT"], "10/minute")
            self.assertEqual(env["NUM_PROXIES"], "1")
            web = services["web"]
            self.assertEqual(web["environment"]["WEB_ASSET_RATE_LIMIT"], "3000")
            if version == "1.5.1":
                self.assertEqual(web["volumes"], [f"{here}/web-1.5.1.caddy:/etc/caddy/Caddyfile:ro"])
                self.assertIn("events {$WEB_ASSET_RATE_LIMIT}", (here / "web-1.5.1.caddy").read_text())
            else:
                self.assertEqual(web["volumes"], [])


if __name__ == "__main__":
    unittest.main()
