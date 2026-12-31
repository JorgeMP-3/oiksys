"""The way out of an application (docs/contracts/oiksys-way-out-v1.md): its container, its folders and what whoever operates reads.
The one of the mail is another program with another contract (docs/contracts/oiksys-mail-v1.md), in the same place and with the same folders.
So is the one of a program with an MCP of its own (docs/contracts/oiksys-outside-mcp-v1.md), that is also the application: it has its container.
And the one of a bot of the company (docs/contracts/oiksys-telegram-v1.md), in the same way.

The keys of the people and the company are outside the folder of the installation, which is all that a copy takes.
"""
from contextlib import closing
import datetime
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import ssl
import stat
import subprocess
import textwrap
import time
import unicodedata
from urllib.parse import urlencode, urlsplit
from durable import flush_directory, store

KEYS = Path("/var/lib/oiksys-keys")
# Under the installation, and in its copies: who is who, what is left to delete outside and the record. Without a single key.
KEEP = "way-out"
PROGRAM = "deploy/server/way-out/index.mjs"
MAIL = "deploy/server/mail-out/index.mjs"
MCP = "deploy/server/mcp-out/index.mjs"
BOT = "deploy/server/telegram-out/index.mjs"
# In the place of an address: the mail only goes to the providers that come with the release.
LIST = "list"
# The user of its container (application.yaml).
USER = 1000
CA_LABEL = "org.oiksys.private-ca"
LEFT, LEFT_FOLDER = "keys-left.txt", "-keys"
# What is read of the record of a way out: so many rows, in so many seconds.
MOST, SECONDS = 50_000, 5
TEXT = json.loads(Path(__file__).with_name("way-out.es.json").read_text())


def service(name):
    return "way-out-" + name


def names(policies):
    """The installed applications that go out: the ones with an accepted address."""
    return sorted(name for name, policy in policies.items() if "outside" in policy)


def supported(release, program=PROGRAM):
    return (release / program).is_file()


def declared(manifest):
    """What an application says of where it goes: `salida`, to a program, `correo`, to a mail server, `mcp` or `bot`. None if it stays here."""
    server = manifest.get("servidor", {})
    return server.get("salida") or server.get("correo") or server.get("mcp") or server.get("bot")


def is_mail(manifest):
    return "correo" in manifest.get("servidor", {})


def is_mcp(manifest):
    return "mcp" in manifest.get("servidor", {})


def is_bot(manifest):
    return "bot" in manifest.get("servidor", {})


def is_card(manifest):
    """Only its manifest: what runs is of the release, and its way out is also the application."""
    return is_mcp(manifest) or is_bot(manifest)


def program(manifest):
    return MAIL if is_mail(manifest) else MCP if is_mcp(manifest) else BOT if is_bot(manifest) else PROGRAM


def called(policy):
    """The accepted addresses that the way out itself calls. The first one of `sign_in` is only opened by a browser, if there are two.
    The providers that come with the release are not here: they are public, and nobody types them."""
    outside = policy.get("outside")
    return [*([outside] if outside != LIST else []), *policy.get("sign_in", [])[-1:],
            *(server for one in policy.get("mail", []) for server in (one["read"], one.get("send")) if server)]


def providers(release):
    """The providers of mail that come with a release, with their names and their servers."""
    return shipped(release, "providers.json")


def pages(release):
    """The ones of a release where each person signs in with the page of the provider, and not with a password."""
    return shipped(release, "pages.json")


def shipped(release, name):
    file = (release / MAIL).with_name(name)
    return json.loads(file.read_text()) if file.is_file() else []


def server_lines(more):
    for one in more:
        yield TEXT["mailServer"].format(name=one["name"], read=one["read"], send=one.get("send") or "smtps://" + urlsplit(one["read"]).hostname)


def key(manifest):
    """Where the application says how a person makes their key: `pasos`."""
    out = declared(manifest) or {}
    return out.get("clave", out)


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


def mcp_lines(manifest, address=None, sign_in=None):
    """A program with an MCP: where it goes and each action that it can ask for. They are accepted later, in the portal."""
    out = declared(manifest)
    yield TEXT["mcpGoes"].format(program=out["programa"], address=address or TEXT["noAddress"], sign_in=" y ".join(sign_in or [TEXT["noAddress"]]))
    for name, action in out["actions"].items():
        yield TEXT["mcpWrites" if action["writes"] else "mcpReads"].format(words=action["words"], name=name)
    sign = out["sign_in"]
    extra = "?" + urlencode(sign["fixed"]) if sign.get("fixed") else ""
    yield TEXT["mcpScope"].format(scope=sign["scope"], authorize=sign["authorize"] + extra, token=sign["token"])
    yield TEXT["mcpKey"].format(program=out["programa"])


def bot_lines(manifest, address=None, sign_in=None):
    """A bot of the company: where it goes, what leaves by it and who has its key."""
    out = declared(manifest)
    yield TEXT["botGoes"].format(program=out["programa"], address=address or TEXT["noAddress"], sign_in=(sign_in or [TEXT["noAddress"]])[0])
    yield TEXT["botDoes"].format(program=out["programa"])
    yield TEXT["botReads"]
    yield TEXT["botKey"].format(program=out["programa"])


def describe(manifest, address=None, routes=None, *, include_steps=True, private_ip=None, sign_in=None, mail=(), listed=(), own_pages=()):
    """What whoever installs reads before accepting it. `mail`, more servers accepted by their names, `listed`, the ones of the release, and `own_pages`, the ones of it with a page of their own."""
    out = declared(manifest)
    if address and address != LIST:
        print(TEXT["privateRoute"].format(ip=private_ip) if private_ip else TEXT["publicRoute"], flush=True)
    if is_card(manifest):
        for line in (mcp_lines if is_mcp(manifest) else bot_lines)(manifest, address, sign_in):
            package_line(line)
        return
    if is_mail(manifest):
        if address != LIST:
            package_line(TEXT["mailGoes"].format(program=out["programa"], address=address or TEXT["noAddress"]))
        if manifest["interfaz"].get("cliente"):
            package_line(TEXT["mailRecent"])
        for line in server_lines(mail):
            package_line(line)
        if listed:
            package_line(TEXT["mailList"].format(names=", ".join(one["name"] for one in listed)))
        package_line(TEXT["mailKey"])
        for one in own_pages:
            package_line(TEXT["mailPage"].format(name=one["name"], servers=", ".join(one["servers"])))
        if include_steps:
            print(TEXT["steps"])
            describe_steps(out["pasos"])
        return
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


def looks(name):
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def more_mail(given, current, mail, release, outside):
    """The servers of `--mail NAME IMAP [SMTP]`, after the ones that were accepted before. An accepted one stays as it is: keys are tied to it."""
    if not given:
        return current.get("mail", [])
    if not mail:
        raise ValueError(TEXT["noMail"])
    if any(len(one) not in (2, 3) for one in given):
        raise ValueError(TEXT["mailShape"])
    fresh = [dict(zip(("name", "read", "send"), one)) for one in given]
    if any(not one["read"].startswith("imaps://") or not one.get("send", "smtps://").startswith("smtps://") for one in fresh):
        raise ValueError(TEXT["mailShape"])
    # A sign that is not drawn would make two names of one, or write in the terminal of whoever reads this.
    if any(not looks(one["name"]) or any(unicodedata.category(sign)[0] == "C" for sign in one["name"]) for one in fresh):
        raise ValueError(TEXT["mailName"])
    listed, saved = providers(release), current.get("mail", [])
    if not listed:
        raise ValueError(TEXT["updateFirst"])
    listed = [*listed, *pages(release)]

    def server(one):
        at = urlsplit(one["read"])
        return at.hostname, at.port or 993

    more, alone = list(saved), urlsplit(outside or "").hostname
    for one in fresh:
        if one in more:
            continue
        # The people choose by the name. The password of one must not end in the other because they are called the same. Only a new one is refused:
        # a later release can bring a name that was already given here, and none can be taken out.
        names = [*(other["name"] for other in [*listed, *more]), *([alone] if alone else [])]
        if looks(one["name"]) in map(looks, names):
            raise ValueError(TEXT["mailTwice"].format(names=", ".join(names)))
        same = next((other["name"] for other in more if server(other) == server(one)), None)
        if same:
            raise ValueError(TEXT["mailSame"].format(name=same))
        more.append(one)
    return more


def accept(manifest, address, lab, release, *, private_outside, current, sign_in=None, mail_servers=None, state=None):
    """Check the operator's choice against the saved policy and files. Only the policy goes into roles.json.
    `state`: the folder of the company. A release that is still coming is not inside it."""
    state = state or release.parent
    saved = current.get("outside")
    names, bot = current.get("sign_in") or sign_in, is_bot(manifest)
    if saved and sign_in is not None and sign_in != current.get("sign_in", [])[:1 if bot else None]:
        raise ValueError(TEXT["sameAddress"])
    if bool(names) != is_card(manifest):
        raise ValueError(TEXT["needsSignIn" if is_mcp(manifest) else "botSignIn" if bot else "noSignIn"])
    if bot and not saved:
        if len(names) != 1:
            raise ValueError(TEXT["botSignIn"])
        # As in a program with an MCP: the first one is opened by a browser, and the last one is the one that is called.
        names = [*names, *([address] if address else [])]
    if any(not name.startswith("https://") and not (lab and name.startswith("http://")) for name in names or []):
        raise ValueError(TEXT["onlyHttps"])
    chosen = {"sign_in": names} if names else {}
    if saved and address is not None and address != saved:
        raise ValueError(TEXT["sameAddress"])
    address = saved or address
    declares, mail = declared(manifest) is not None, is_mail(manifest)
    scheme = "imap" if mail else "http"
    more = more_mail(mail_servers, current, mail, release, address)
    if more:
        chosen["mail"] = more
    if mail and not address and providers(release):
        address = LIST
    if declares and not address:
        raise ValueError(TEXT["needsAddress"])
    if (address or private_outside) and not declares:
        raise ValueError(TEXT["noWayOut"])
    if address and not (mail and address == LIST) and not address.startswith(scheme + "s://") and not (lab and address.startswith(scheme + "://")):
        raise ValueError(TEXT["onlyImaps" if mail else "onlyHttps"])
    if address and not supported(release, program(manifest)):
        raise ValueError(TEXT["updateFirst"])
    name = manifest["nombre"]
    folder = state / "private-outside" / name
    was_private = current.get("private_outside") is True
    # Only a missing entry means public DNS. A dangling link or a failed lookup must stop the command.
    if not (private_outside or was_private or folder.parent.is_symlink()):
        try:
            folder.lstat()
        except FileNotFoundError:
            return ({"outside": address, **chosen} if address else {}), None
        except OSError as error:
            raise ValueError(TEXT["privateHost"].format(name=name)) from error
    if not declares:
        raise ValueError(TEXT["unusedPrivate"].format(name=name))
    try:
        whose = "persona" if mail or is_card(manifest) else manifest["servidor"]["salida"]["clave"]["de"]
    except (KeyError, TypeError) as error:
        raise ValueError(TEXT["privateKeyType"]) from error
    if whose != "persona":
        raise ValueError(TEXT["companyPublic"].format(name=name))
    if saved and not was_private:
        raise ValueError(TEXT["fixedPublic"].format(name=name))
    if not (private_outside or was_private):
        raise ValueError(TEXT["unexpectedPrivate"].format(name=name))
    policy = {"outside": address, **chosen, "private_outside": True}
    hosts, _, _ = private_target(state, name, policy)
    return policy, ", ".join(dict.fromkeys(hosts.values()))


def certificate_digest(ca):
    """OpenSSL can ignore other objects in a PEM file. Nothing but public certificates may enter a mount or copy."""
    info = ca.stat()
    # A bind mount checks the owner's or group's bits instead if the IDs match the container user.
    read = stat.S_IRUSR if info.st_uid == USER else stat.S_IRGRP if info.st_gid == USER else stat.S_IROTH
    if not info.st_mode & stat.S_IROTH or not info.st_mode & read:
        raise ValueError()
    content = ca.read_bytes()
    end = b"-----END CERTIFICATE-----"
    blocks = content.strip().split(end)
    if len(blocks) < 2 or blocks[-1]:
        raise ValueError()
    trust = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    for block in blocks[:-1]:
        pem = block.lstrip()
        if not re.fullmatch(rb"-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+\n", pem):
            raise ValueError()
        trust.load_verify_locations(cadata=(pem + end + b"\n").decode("ascii"))
    return hashlib.sha256(content).hexdigest()


def private_target(state, name, policy):
    """Only operator-supplied settings. Never fall back to public DNS on an unreadable private route.
    Gives the private address of each name that is called, with the certificate of its authority."""
    folder = state / "private-outside" / name
    try:
        # A backup would preserve a symlink without the settings it points to.
        ca, mapping = folder / "root.crt", folder / "host"
        if folder.parent.is_symlink() or folder.is_symlink() or any(
                file.is_symlink() or not file.is_file() for file in (mapping, ca)):
            raise ValueError()
        urls, mail = [urlsplit(address) for address in called(policy)], policy["outside"].startswith("imaps:")
        rows = [line.split() for line in mapping.read_text().splitlines() if line.strip()]
        hosts = {host: str(ipaddress.IPv4Address(ip)) for host, ip in rows}
        networks = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
        names = {url.hostname for url in urls}
        # The mail can have more servers later. The row of one that nobody has accepted yet waits here, and nothing goes there.
        if any(url.scheme not in ("https", "imaps", "smtps") for url in urls) or len(rows) != len(hosts) or not (
                hosts.keys() >= names if mail else hosts.keys() == names) or not all(
                any(ipaddress.IPv4Address(ip) in ipaddress.ip_network(net) for net in networks) for ip in hosts.values()):
            raise ValueError()
        return {host: ip for host, ip in hosts.items() if host in names}, ca, certificate_digest(ca)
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


def configure(state, name, policy, network, keys, *, mail=False, card=None):
    """The service of one way out. It is on the network of its application and on one of its own, the only one with exit.
    `card`, the program that it runs when it is also the application."""
    own, keep = folders(state, name)
    address = policy["outside"]
    config = {
        "extends": {"file": "application.yaml", "service": "way-out"},
        "environment": {"OIKSYS_APPLICATION": name, "OIKSYS_ORIGIN": "https://${PORTAL}", "OIKSYS_OUTSIDE": address},
        "networks": {network: {"aliases": ["way-out"]}, "out-" + name: {}},
        "volumes": [f"{state}/site/modules/{name}/oiksys-modulo.json:/run/application.json:ro",
                    f"{state}/applications/{name}/credential:/run/secrets/service:ro",
                    f"{keys}/public.jwk:/run/identity.jwk:ro", f"{own}:/keys", f"{keep}:/keep"],
    }
    if mail:
        config["command"] = ["sh", "-c", f"exec node --import /app/deploy/server/diagnose.mjs /app/{MAIL} 3>&2 >/dev/null 2>&1"]
        if "mail" in policy:
            # Compose reads a dollar as the start of a variable.
            config["environment"]["OIKSYS_MAIL"] = json.dumps(policy["mail"]).replace("$", "$$")
    if card:
        config["command"] = ["sh", "-c", f"exec node --import /app/deploy/server/diagnose.mjs /app/{card} 3>&2 >/dev/null 2>&1"]
        config["environment"]["OIKSYS_SIGN_IN"] = " ".join(policy["sign_in"])
    if "private_outside" in policy:
        hosts, ca, digest = private_target(state, name, policy)
        # Docker still resolves the internal proxy. Never forward an external lookup, but for the mail: the providers of the list are public.
        # Its private names are in the hosts file, which is read first.
        if not mail:
            config["dns"] = ["127.0.0.1"]
        config["extra_hosts"] = hosts
        # A replaced file leaves a running bind mount on the old inode. Recreate only this way out on renewal.
        config["labels"] = {CA_LABEL: digest}
        config["volumes"].append({"type": "bind", "source": str(ca), "target": "/run/outside.crt",
                                  "read_only": True, "bind": {"create_host_path": False}})
        # The one of the mail reads it for the private servers alone: this authority never says who a public provider is.
        if not mail:
            config["environment"]["NODE_EXTRA_CA_CERTS"] = "/run/outside.crt"
    return config


class Unread(Exception):
    """What its container left there is not its record."""


def read(state, name, query):
    """The container writes this file, with what comes from outside. It is read with the portal closed, or just restored: whatever it
    has, whoever reads it goes on (`Unread`). It never counts as «nobody»."""
    file = state / KEEP / name / "accounts.db"
    if not os.path.lexists(file):
        return []
    there = file.lstat()
    if not stat.S_ISREG(there.st_mode):
        raise Unread
    if not there.st_size:
        # Its program was cut before it wrote its first table.
        return []
    try:
        with closing(sqlite3.connect(file)) as db:
            # A view can have no end.
            until = time.monotonic() + SECONDS
            db.set_progress_handler(lambda: time.monotonic() > until, 10_000)
            db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 100_000)
            rows = db.execute(query).fetchmany(MOST + 1)
    except sqlite3.Error as error:
        raise Unread from error
    if len(rows) > MOST or any(isinstance(value, bytes) for row in rows for value in row):
        raise Unread
    return rows


def day(at):
    try:
        return datetime.datetime.fromtimestamp(at / 1000).strftime("%d/%m/%Y %H:%M")
    except (TypeError, ValueError, OverflowError, OSError) as error:
        raise Unread from error


def shown(text):
    """An address as it is, without what would move the cursor or turn the line around."""
    return "".join(c if c.isprintable() else "?" for c in str(text))


def company_reader(state, name):
    return bool(read(state, name, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='ties'"))


def mcp_reader(state, name):
    return bool(read(state, name, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='registration'"))


def bot_reader(state, name):
    return bool(read(state, name, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='bot'"))


def mail_reader(state, name):
    return bool(read(state, name, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='mailboxes'"))


def write_left(state, name, folder):
    """Who had a key, before it is erased: erasing it here does not end it outside. Gives the lines, which are also in `folder`."""
    record, aside = state / KEEP / name, folder / "unread"
    try:
        lines = who_had(state, name, folder)
    except Unread:
        lines = [TEXT["unreadLeft"].format(name=name, folder=aside)]
    else:
        aside = None
    if not lines:
        return []
    folder.mkdir(parents=True, exist_ok=True)
    store(folder / LEFT, ("\n".join(lines) + "\n").encode())
    flush_directory(folder)
    if aside:
        # Not erased: it is the only record. Without it in its place, whoever repeats this after a cut finds nothing more to say.
        record.rename(aside)
        flush_directory(record.parent)
        flush_directory(folder)
    return lines


def who_had(state, name, folder):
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
        lines = [TEXT["mailLeft" if mail_reader(state, name) else "botLeft" if bot_reader(state, name) else "mcpLeft" if mcp_reader(state, name) else "left"].format(name=name), *(f"  {shown(email)} · {day(at)}" for email, at in rows)]
    # The key of a bot is still good there, also when nobody had linked theirs.
    if not rows and not (bot_reader(state, name) and read(state, name, "SELECT 1 FROM registration")):
        return []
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
        try:
            rounds = read(state, folder.name, "SELECT at FROM rounds")
            message = "companyRestored" if company_reader(state, folder.name) else "mailRestored" if mail_reader(state, folder.name) else "botRestored" if bot_reader(state, folder.name) else "mcpRestored" if mcp_reader(state, folder.name) else "restored"
            print(TEXT[message].format(name=folder.name, at=day(rounds[0][0]) if rounds else TEXT["neverLooked"]))
        except Unread:
            print(TEXT["unreadRestored"].format(name=folder.name))


def warn_door(state, policies):
    """Opening the door for agents ends every connection of before, and these ones too: whoever opens it knows it first."""
    for name in names(policies):
        manifest = json.loads((state / "site/modules" / name / "oiksys-modulo.json").read_text())
        out = declared(manifest)
        message = "mailDoor" if is_mail(manifest) else "mcpDoor" if is_mcp(manifest) else "botDoor" if is_bot(manifest) else "companyDoor" if out["clave"]["de"] == "empresa" else "door"
        print(TEXT[message].format(name=manifest["titulo"], program=out["programa"]))


def show_left(state):
    """What an application taken out left valid outside, until whoever operates deletes its list. The data that the application wrote
    are next to it: only the folder that write_left() makes is read."""
    for file in sorted((state / "retired").glob("*" + LEFT_FOLDER + "/" + LEFT)):
        print(file.read_text().rstrip())
        print(TEXT["forget"].format(file=file))


def status(state, name, policy):
    container = "oiksys-" + ("app-" + name if "sign_in" in policy else service(name)) + "-1"
    fields = '{{.State.Status}}\n{{json .HostConfig.ExtraHosts}}\n{{index .Config.Labels "' + CA_LABEL + '"}}'
    result = subprocess.run(["docker", "inspect", "-f", fields, container], capture_output=True, text=True)
    phase, _, details = result.stdout.partition("\n")
    print(TEXT["status"].format(phase=phase if not result.returncode else TEXT["missing"]))
    if "private_outside" not in policy:
        print(TEXT["publicRoute"])
        return
    try:
        hosts, _, digest = private_target(state, name, policy)
    except ValueError as error:
        print(error)
        return
    print(TEXT["privateRoute"].format(ip=", ".join(dict.fromkeys(hosts.values()))))
    if not result.returncode:
        known, _, mounted = details.partition("\n")
        mappings = [item.replace("=", ":", 1) for item in (json.loads(known) or [])]
        if any(f"{host}:{ip}" not in mappings for host, ip in hosts.items()) or mounted.strip() != digest:
            print(TEXT["restartPrivate"].format(name=name))
