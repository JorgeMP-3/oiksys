"""The way out of an application (docs/contracts/oiksys-way-out-v1.md): its container, its folders and what whoever operates reads.

The keys of the people and the company are outside the folder of the installation, which is all that a copy takes.
"""
from contextlib import closing
import datetime
import ipaddress
import json
import os
from pathlib import Path
import shutil
import sqlite3
import ssl
import subprocess
import textwrap
from urllib.parse import urlsplit
from durable import flush_directory, store

KEYS = Path("/var/lib/oiksys-keys")
# Under the installation, and in its copies: who is who, what is left to delete outside and the record. Without a single key.
KEEP = "way-out"
PROGRAM = "deploy/server/way-out/index.mjs"
# The user of its container (application.yaml).
USER = 1000
LEFT, LEFT_FOLDER = "keys-left.txt", "-keys"
TEXT = json.loads(Path(__file__).with_name("way-out.es.json").read_text())


def service(name):
    return "way-out-" + name


def names(policies):
    """The installed applications that go out: the ones with an accepted address."""
    return sorted(name for name, policy in policies.items() if "outside" in policy)


def supported(release):
    return (release / PROGRAM).is_file()


def package_line(line):
    """Keep the mark on every physical row, including when a transcript is read at 80 columns."""
    try:
        columns = os.get_terminal_size().columns or 80
    except OSError:
        columns = 80
    # Allow two cells per character when the line may contain wide characters.
    cells = 1 if all(ord(c) <= 255 for c in line) else 2
    width = max(1, (min(columns, 80) - 2) // cells)
    for row in textwrap.wrap(line, width, break_on_hyphens=False, drop_whitespace=False):
        print("| " + row)


def describe_steps(steps):
    for number, step in enumerate(steps, 1):
        package_line(f"  {number}. {step}")


def describe(manifest, address=None, routes=None, *, include_steps=True, private_ip=None):
    """What whoever installs reads before accepting it."""
    out = manifest["servidor"]["salida"]
    if address:
        print(TEXT["privateRoute"].format(ip=private_ip) if private_ip else TEXT["publicRoute"], flush=True)
    package_line(TEXT["goes"].format(program=out["programa"], address=address or TEXT["noAddress"]))
    if out["clave"]["de"] == "empresa":
        for route in routes or out["rutas"]:
            package_line(f"  GET {route['ruta']}?{route['query']} ({route['accion']})")
        package_line(TEXT["companyKey"].format(program=out["programa"], pictures=out["clave"]["imagenes"]))
        return
    for route in routes or out["rutas"]:
        needs = route["accion"] if "accion" in route else ", ".join(f"{field}: {action}" for field, action in route["campos"].items())
        package_line(f"  {route['metodo']} {route['ruta']} ({needs})")
    package_line(TEXT["key"].format(program=out["programa"]))
    if include_steps:
        print(TEXT["steps"])
        describe_steps(out["clave"]["pasos"])


def accept(manifest, address, lab, release, *, private_outside, current):
    """Check the operator's choice against the saved policy and files. Only the policy goes into roles.json."""
    saved = current.get("outside")
    if saved and address is not None and address != saved:
        raise ValueError(TEXT["sameAddress"])
    address = saved or address
    declares = "salida" in manifest.get("servidor", {})
    if declares and not address:
        raise ValueError(TEXT["needsAddress"])
    if (address or private_outside) and not declares:
        raise ValueError(TEXT["noWayOut"])
    if address and not address.startswith("https://") and not (lab and address.startswith("http://")):
        raise ValueError(TEXT["onlyHttps"])
    if address and not supported(release):
        raise ValueError(TEXT["updateFirst"])
    name = manifest["nombre"]
    folder = release.parent / "private-outside" / name
    was_private = current.get("private_outside") is True
    # Only a missing entry means public DNS. A dangling link or a failed lookup must stop the command.
    if not (private_outside or was_private or folder.parent.is_symlink()):
        try:
            folder.lstat()
        except FileNotFoundError:
            return ({"outside": address} if address else {}), None
        except OSError as error:
            raise ValueError(TEXT["privateHost"].format(name=name)) from error
    if not declares:
        raise ValueError(TEXT["unusedPrivate"].format(name=name))
    try:
        key = manifest["servidor"]["salida"]["clave"]["de"]
    except (KeyError, TypeError) as error:
        raise ValueError(TEXT["privateKeyType"]) from error
    if key != "persona":
        raise ValueError(TEXT["companyPublic"].format(name=name))
    if saved and not was_private:
        raise ValueError(TEXT["fixedPublic"].format(name=name))
    if not (private_outside or was_private):
        raise ValueError(TEXT["unexpectedPrivate"].format(name=name))
    _, ip, _ = private_target(release.parent, name, address)
    return {"outside": address, "private_outside": True}, ip


def private_target(state, name, address):
    """Only operator-supplied settings. Never fall back to public DNS on an unreadable private route."""
    folder = state / "private-outside" / name
    try:
        # A backup would preserve a symlink without the settings it points to.
        ca, mapping = folder / "root.crt", folder / "host"
        if folder.parent.is_symlink() or folder.is_symlink() or any(
                file.is_symlink() or not file.is_file() for file in (mapping, ca)):
            raise ValueError()
        url = urlsplit(address)
        host, ip = mapping.read_text().split()
        target = ipaddress.IPv4Address(ip)
        networks = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
        if url.scheme != "https" or host != url.hostname or not any(target in ipaddress.ip_network(net) for net in networks):
            raise ValueError()
        ssl.create_default_context(cafile=str(ca))
        return host, str(target), ca
    except (ValueError, OSError, TypeError) as error:
        raise ValueError(TEXT["privateHost"].format(name=name)) from error


def private(folder):
    folder.mkdir(mode=0o700, exist_ok=True)
    folder.chmod(0o700)
    os.chown(folder, USER, USER)


def folders(state, name):
    """Root goes in alone, and each way out only sees its own."""
    KEYS.mkdir(mode=0o700, exist_ok=True)
    KEYS.chmod(0o700)
    (state / KEEP).mkdir(mode=0o700, exist_ok=True)
    keys, keep = KEYS / name, state / KEEP / name
    private(keys)
    private(keep)
    return keys, keep


def configure(state, name, address, network, keys, *, private_host=False):
    """The service of one way out. It is on the network of its application and on one of its own, the only one with exit."""
    own, keep = folders(state, name)
    config = {
        "extends": {"file": "application.yaml", "service": "way-out"},
        "environment": {"OIKSYS_APPLICATION": name, "OIKSYS_ORIGIN": "https://${PORTAL}", "OIKSYS_OUTSIDE": address},
        "networks": {network: {"aliases": ["way-out"]}, "out-" + name: {}},
        "volumes": [f"{state}/site/modules/{name}/oiksys-modulo.json:/run/application.json:ro",
                    f"{state}/applications/{name}/credential:/run/secrets/service:ro",
                    f"{keys}/public.jwk:/run/identity.jwk:ro", f"{own}:/keys", f"{keep}:/keep"],
    }
    if private_host:
        host, target, ca = private_target(state, name, address)
        # Docker still resolves the internal proxy. Never forward an external lookup.
        config["dns"] = ["127.0.0.1"]
        config["extra_hosts"] = {host: target}
        config["volumes"].append(f"{ca}:/run/outside.crt:ro")
        config["environment"]["NODE_EXTRA_CA_CERTS"] = "/run/outside.crt"
    return config


def read(state, name, query):
    file = state / KEEP / name / "accounts.db"
    if not file.is_file():
        return []
    with closing(sqlite3.connect(file)) as db:
        return db.execute(query).fetchall()


def day(at):
    return datetime.datetime.fromtimestamp(at / 1000).strftime("%d/%m/%Y %H:%M")


def company_reader(state, name):
    return bool(read(state, name, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='ties'"))


def write_left(state, name, folder):
    """Who had a key, before it is erased: erasing it here does not end it outside. Gives the lines, which are also in `folder`."""
    rows = read(state, name, "SELECT email, since FROM people WHERE state IN ('connected', 'refused') UNION SELECT email, at FROM outside ORDER BY 1, 2")
    if company_reader(state, name):
        columns = ["id", "network", "account", "client", "first", "last", "publication", "succeeded"]
        ties = [dict(zip(columns, row)) for row in read(state, name, "SELECT " + ", ".join(columns) + " FROM ties ORDER BY rowid")]
        if ties:
            folder.mkdir(parents=True, exist_ok=True)
            file = folder / "ties.json"
            store(file, json.dumps(ties, indent=2).encode(), private=True)
            flush_directory(folder)
            print(TEXT["ties"].format(file=file))
        lines = [TEXT["companyLeft"].format(name=name), *(f"  {day(at)}" for _, at in rows)]
    else:
        lines = [TEXT["left"].format(name=name), *(f"  {email} · {day(at)}" for email, at in rows)]
    if not rows:
        return []
    folder.mkdir(parents=True, exist_ok=True)
    store(folder / LEFT, ("\n".join(lines) + "\n").encode())
    flush_directory(folder)
    return lines


def erase(state, name):
    for folder in (KEYS / name, state / KEEP / name):
        if folder.exists():
            shutil.rmtree(folder)
            flush_directory(folder.parent)


def empty():
    """An installation that begins, new or from a copy, has no keys. They would be of another one."""
    if KEYS.exists():
        for folder in KEYS.iterdir():
            shutil.rmtree(folder) if folder.is_dir() and not folder.is_symlink() else folder.unlink()
        flush_directory(KEYS)


def warn_restored(state):
    """A copy only knows of the keys that there were when it was made."""
    for folder in sorted((state / KEEP).glob("*")):
        rounds = read(state, folder.name, "SELECT at FROM rounds")
        message = "companyRestored" if company_reader(state, folder.name) else "restored"
        print(TEXT[message].format(name=folder.name, at=day(rounds[0][0]) if rounds else TEXT["neverLooked"]))


def warn_door(state, policies):
    """Opening the door for agents ends every connection of before, and these ones too: whoever opens it knows it first."""
    for name in names(policies):
        manifest = json.loads((state / "site/modules" / name / "oiksys-modulo.json").read_text())
        out = manifest["servidor"]["salida"]
        message = "companyDoor" if out["clave"]["de"] == "empresa" else "door"
        print(TEXT[message].format(name=manifest["titulo"], program=out["programa"]))


def show_left(state):
    """What an application taken out left valid outside, until whoever operates deletes its list. The data that the application wrote
    are next to it: only the folder that write_left() makes is read."""
    for file in sorted((state / "retired").glob("*" + LEFT_FOLDER + "/" + LEFT)):
        print(file.read_text().rstrip())
        print(TEXT["forget"].format(file=file))


def status(name):
    container = "oiksys-" + service(name) + "-1"
    result = subprocess.run(["docker", "inspect", "-f", "{{.State.Status}}", container], capture_output=True, text=True)
    print(TEXT["status"].format(phase=result.stdout.strip() if not result.returncode else TEXT["missing"]))
