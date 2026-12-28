#!/usr/bin/env python3
"""Checks the way out of an installed application (docs/contracts/oiksys-way-out-v1.md, sections 3 and 4), as root on a lab host.

    sudo python3 deploy/server/test/outside.py plane-tasks [PATTERN]

PATTERN is what a key looks like outside, such as `plane_api_[0-9a-f]{32}`. With a key connected, it is searched for in every
file and log of the server. It changes nothing, and can be repeated after a restart.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import secrets
import socket
import stat
import subprocess
import sys
import time

APP, PATTERN = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None
STATE, KEYS = Path("/var/lib/oiksys"), Path("/var/lib/oiksys-keys")
application, way, private, own = f"oiksys-app-{APP}-1", f"oiksys-way-out-{APP}-1", f"oiksys_app-{APP}", f"oiksys_out-{APP}"
PROBE = """
import { connect } from "node:net"; import { lookup } from "node:dns/promises"; import { existsSync, readFileSync } from "node:fs";
const tcp = (host, port) => new Promise((done) => { const s = connect({ host, port, timeout: 2500 }, () => { s.destroy(); done("answers"); });
  s.on("timeout", () => { s.destroy(); done("timeout"); }).on("error", (e) => done(e.code)); });
const name = (host) => Promise.race([lookup(host).then(() => "answers", (e) => e.code), new Promise((r) => setTimeout(r, 6000, "timeout"))]);
const said = {}; await Promise.all(Object.entries(JSON.parse(process.argv[1])).map(async ([k, [host, port]]) => { said[k] = await (port ? tcp(host, port) : name(host)); }));
said.route = readFileSync("/proc/net/route", "utf8").trim().split("\\n").slice(1).map((l) => l.split("\\t")).some((r) => r[1] === "00000000" && r[7] === "00000000");
said.keys = existsSync("/keys") || existsSync("/keep"); said.forward = readFileSync("/proc/sys/net/ipv4/ip_forward", "utf8").trim(); said.outside = process.env.OIKSYS_OUTSIDE ?? null;
console.log(JSON.stringify(said));"""


def docker(*args):
    return subprocess.run(["docker", *args], check=True, text=True, capture_output=True, timeout=60).stdout.strip()


def ip(container, network):
    return docker("inspect", "-f", '{{(index .NetworkSettings.Networks "%s").IPAddress}}' % network, container)


def gateway(network):
    return json.loads(docker("network", "inspect", "-f", "{{json .IPAM.Config}}", network))[0].get("Gateway")


def probe(container, targets):
    return json.loads(docker("exec", container, "node", "--input-type=module", "-e", PROBE, json.dumps(targets)))


def leaves(seconds, marks):
    """Which of these marks cross the interface of the server, to another machine, for that long."""
    end, seen = time.monotonic() + seconds, set()
    with socket.socket(socket.AF_PACKET, socket.SOCK_DGRAM, socket.htons(3)) as wire:
        wire.bind((interface, 0))
        wire.settimeout(0.5)
        while time.monotonic() < end:
            try:
                packet = wire.recv(65535)
            except TimeoutError:
                continue
            seen |= {mark for mark in marks if mark.encode() in packet}
    return seen


def expect(what, good):
    print("ok  " if good else "BAD ", what)
    if not good:
        bad.append(what)


bad = []
interface = json.loads(subprocess.check_output(["ip", "-j", "route", "show", "default"]))[0]["dev"]
host = json.loads(subprocess.check_output(["ip", "-j", "-4", "addr", "show", interface]))[0]["addr_info"][0]["local"]
settings = json.loads((STATE / "settings.json").read_text())
address = json.loads(docker("inspect", "-f", "{{json .Config.Env}}", way))
address = next(one.split("=", 1)[1] for one in address if one.startswith("OIKSYS_OUTSIDE="))

# A program of the server that anybody could reach, if the network let them.
listener = socket.create_server(("0.0.0.0", 0), backlog=64)
port = listener.getsockname()[1]
closed = {"an address outside, by its number": ["1.1.1.1", 443], "the server, by its address": [host, port], "the server, by the bridge of Docker": [gateway("bridge"), port],
          "the server, by the bridge of the way out": [gateway(own), port], "the way out, on its own network": [ip(way, own), 8082],
          "the server, where a bridge would be": [ip(application, private).rsplit(".", 1)[0] + ".1", port]}
mark = {who: f"{who}-{secrets.token_hex(6)}" for who in ("application", "wayout", "router")}
names = {"the data, by name": ["postgres", None], "a name outside": [mark["application"] + ".example.com", None], "the name of the accepted address": [address.split("/")[2].split(":")[0], None]}
# Worse than any application: root, with the right to change its routes. It sends everything through the way out.
router = f"""ip route replace default via {ip(way, private)}
for t in "1.1.1.1 443" "{host} {port}" "{ip(way, own)} 8082"; do nc -w 2 $t </dev/null >/dev/null 2>&1 && echo "$t"; done; echo {mark["router"]} | nc -u -w 1 192.0.2.1 53; true"""
with ThreadPoolExecutor(6) as many:
    wire = many.submit(leaves, 12, mark.values())
    time.sleep(0.3)
    inside = many.submit(probe, application, {**closed, **names, "the way out": ["way-out", 8082]})
    out = many.submit(probe, way, {"an address outside": ["1.1.1.1", 443], "a name": [mark["wayout"] + ".example.com", None]})
    routed = many.submit(docker, "run", "--rm", "--user", "0", "--cap-add", "NET_ADMIN", "--cap-add", "NET_RAW", "--network", private, "--entrypoint", "sh",
                         docker("inspect", "-f", "{{.Image}}", f"oiksys-gateway-{APP}-1"), "-c", router)
    inside, out, routed, wire = inside.result(), out.result(), routed.result(), wire.result()
for name in (*closed, *names):
    expect(f"from the application, {name}: {inside[name]}", inside[name] != "answers")
expect("the application reaches the way out", inside["the way out"] == "answers")
expect("the application has no way to the outside and no folder of keys", not inside["route"] and not inside["keys"])
expect("the application knows the accepted address, to write links", inside["outside"] == address)
expect("the way out reaches the outside", out["an address outside"] == "answers")
expect("the way out does not pass packets between its networks", out["forward"] == "0")
expect(f"a container with root goes nowhere through the way out: {routed or 'nothing answers'}", not routed)
expect("no name that the application asks for leaves the server, nor a packet through the way out", not wire & {mark["application"], mark["router"]})
expect("and the ones of the way out do, or this sees nothing", mark["wayout"] in wire)

expect("only the way out has the folder of the keys", [c for c in docker("ps", "-a", "--format", "{{.Names}}").split()
       if str(KEYS) in docker("inspect", "-f", "{{range .Mounts}}{{println .Source}}{{end}}", c)] == [way])
modes = [(one, one.stat()) for one in (KEYS, KEYS / APP)]
expect("root only, and the user of the way out", [(stat.S_IMODE(s.st_mode), s.st_uid) for _, s in modes] == [(0o700, 0), (0o700, 1000)])
for user, folder in ((65534, KEYS), (65534, KEYS / APP), (1000, KEYS)):
    listed = subprocess.run(["setpriv", f"--reuid={user}", f"--regid={user}", "--clear-groups", "ls", str(folder)], capture_output=True).returncode == 0
    expect(f"the user {user} of the server cannot list {folder}", not listed)

if PATTERN:
    files = list((KEYS / APP).iterdir())
    expect(f"there is a key to search for ({len(files)} kept)", bool(files))
    needle, where = re.compile(PATTERN.encode()), []

    def files_of_the_server():
        for top, folders, inside_ in os.walk("/", followlinks=False):
            # Not a disk, or the same files again as the containers see them.
            folders[:] = [one for one in folders if os.path.join(top, one) not in ("/proc", "/sys", "/dev", "/run/containerd")]
            for one in inside_:
                path = os.path.join(top, one)
                if os.path.isfile(path) and not os.path.islink(path):
                    yield path

    def look(path):
        last = b""
        try:
            with open(path, "rb") as file:
                while block := file.read(1 << 20):
                    if needle.search(last + block):
                        where.append(path)
                        return
                    last = block[-256:]
        except OSError:
            pass
    paths = list(files_of_the_server())
    with ThreadPoolExecutor(4) as many:
        list(many.map(look, paths))
    expect(f"no file of the server has a key ({len(paths)} files): {where}", not where)
    logs = "".join(subprocess.run(["docker", "logs", one], capture_output=True, text=True, errors="replace").stdout for one in docker("ps", "-aq").split())
    logs += subprocess.run(["journalctl", "--no-pager", "-o", "cat"], capture_output=True, text=True, errors="replace").stdout
    expect("nor any log", not re.search(PATTERN, logs))
listener.close()
print("THE WAY OUT HOLDS" if not bad else f"{len(bad)} BAD")
sys.exit(bool(bad))
