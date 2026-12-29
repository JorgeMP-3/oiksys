#!/usr/bin/env python3
"""Read the final Docker Compose bindings without starting a service or using an installation."""
from itertools import product
import json
from pathlib import Path
import runpy
import tempfile

repo = Path(__file__).resolve().parents[3]
compose = runpy.run_path(str(repo / "deploy/server/oiksys"))["compose"]

with tempfile.TemporaryDirectory() as folder:
    state = Path(folder)
    settings = state / "settings.json"
    compose.__globals__.update(STATE=state, SETTINGS=settings, RELEASE=repo, revision=lambda: "test")
    for private, lab, agents in product((False, True), repeat=3):
        portal, login, door = ("school.music.ts.net:8451", "school.music.ts.net:8452", "school.music.ts.net:8453") \
            if private else ("school.test", "login.school.test", "agents.school.test")
        settings.write_text(json.dumps(dict(PORTAL=portal, LOGIN=login, AGENTS=door if agents else "",
                                            LAB="1" if lab else "0", TLS="tls internal" if lab and not private else "",
                                            SMTP_HOST="mailbox" if lab else "smtp.school.test", SMTP_PORT="587",
                                            SMTP_USER="" if lab else "sender", SMTP_FROM="sender@school.test")))
        services = json.loads(compose("config", "--format", "json", capture_output=True).stdout)["services"]
        bindings = [(name, port["host_ip"], int(port["published"]), port["target"], port["protocol"])
                    for name, service in services.items() for port in service.get("ports", [])]
        expected = [("proxy", "127.0.0.1", 8451 + i, 8083 + i, "tcp") for i in range(2 + agents)] if private else [
            ("proxy", "0.0.0.0", port, port, "tcp") for port in (80, 443)]
        assert sorted(bindings) == expected, bindings
        assert ("mailbox" in services) == lab
        assert ("connector" in services) == agents
        assert services["invitations"]["environment"]["LAB"] == str(int(lab))
        proxy = services["proxy"]["environment"]
        if private:
            assert proxy["HSTS"] == "-Strict-Transport-Security"
            assert proxy["COOKIE_PREFIX"] == ("lab" if lab else "oiksys")
        else:
            assert "HSTS" not in proxy  # Keep the Caddyfile's default for separate names.
        print(f"{private=} {lab=} {agents=} OK")
