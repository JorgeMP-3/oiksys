"""Generate the private application services and proxy routes from the installed catalogue."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
from types import SimpleNamespace
from typing import NamedTuple
import unicodedata
import zoneinfo
import agents
import way_out
from durable import flush_directory, flush_filesystem, store

MANIFEST = "oiksys-modulo.json"
OPERATOR = "deploy/server/application.mjs"
OVERLAY = "applications.json"
GATEWAY_MODE = "com.docker.network.bridge.gateway_mode_ipv4"
CHANGE = ".application-change"
# The applications that change with the portal, in one closing: a folder for each one, like the one of a change alone.
TOGETHER = ".application-updates"


def read(path):
    return json.loads(path.read_text())


def policy(site):
    return read(site / "roles.json").get("applications", {})


def known_zone(name):
    """Node takes a name it does not know for UTC and says nothing, so it is refused here."""
    zones = zoneinfo.available_timezones()
    # A minimal server may have no list. The zone of an installation that does not name one needs none.
    if not zones and name != "Europe/Madrid":
        raise ValueError(f"This server has no list of time zones to look for {name} in. Install tzdata and try again.")
    if not isinstance(name, str) or not name or zones and name not in zones:
        raise ValueError(f"Unknown time zone {name}. Use a name such as Europe/Madrid, "
                         "Atlantic/Canary or America/Mexico_City.")
    return name


def time_zone(site):
    """Where the company's day begins and ends. Installations made before it was asked for are in Madrid."""
    return known_zone(read(site / "site.json")["installation"].get("timeZone", "Europe/Madrid"))


def services(state, name):
    """What runs for one application: its gateway, itself and, if it goes out, its way out. For a program with an MCP the last two are the same."""
    entry = policy(state / "site").get(name, {})
    return ["gateway-" + name, "app-" + name, *([way_out.service(name)] if "outside" in entry and "sign_in" not in entry else [])]


def installed(state):
    return [p.name for p in (state / "applications").glob("*")]


def status(state):
    names = sorted(installed(state))
    policies = policy(state / "site") if names else {}
    for name in names:
        package = state / "applications" / name
        version = read(state / "site/modules" / name / MANIFEST)["version"]
        # A running application can remove a file while du is visiting it.
        usage = subprocess.run(["du", "-sk", package], text=True, capture_output=True)
        if usage.returncode:
            print(f"Application {name} disk usage unavailable. Version {version}.")
        else:
            print(f"Application {name} uses {usage.stdout.split()[0]} KiB including private data. Version {version}.")
        container = "oiksys-app-" + name + "-1"
        result = subprocess.run(["docker", "inspect", "-f",
                                 "{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}", container],
                                capture_output=True, text=True)
        if "outside" in policies.get(name, {}):
            way_out.status(state, name, policies[name])
        if result.returncode:
            print("  No container found. Run oiksys start.")
            continue
        phase, code, oom = result.stdout.split()
        if phase != "running":
            print(f"  {phase}, exit {code}." + (" Memory limit exceeded." if oom == "true" else ""))
            diagnostic = subprocess.run(["docker", "logs", "--tail", "1", container],
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            if not diagnostic.returncode and diagnostic.stdout.strip():
                print("  Last error:", diagnostic.stdout.strip())
    if names:
        print(f"Free on the installation filesystem: {shutil.disk_usage(state).free // 1024} KiB.")


def application_label(site, name):
    if re.fullmatch("[a-z][a-z0-9-]{1,30}[a-z0-9]", name):
        try:
            return f'{visible(read(site / "modules" / name / MANIFEST)["titulo"])} ({name})'
        except (OSError, ValueError, KeyError, TypeError):
            pass
    return visible(name)


def incompatible(site, names):
    labels = ", ".join(application_label(site, name) for name in sorted(names))
    return ValueError(way_out.TEXT["incompatible"].format(names=labels))


def check_private_routes(site, *, removing=None):
    policies = policy(site)
    for name, entry in policies.items():
        if "private_outside" in entry and name != removing:
            try:
                way_out.private_target(site.parent, name, entry)
            except ValueError as error:
                raise ValueError(f"{application_label(site, name)}: {error}") from error
    return policies


def require_support(release, site=None, *, removing=None):
    if not (release / OPERATOR).is_file():
        if site and policy(site):
            raise incompatible(site, policy(site))
        raise ValueError("This release cannot host applications. Use a compatible release or retire "
                         "the installed applications first with remove-app --keep-data.")
    policies = check_private_routes(site, removing=removing) if site else {}
    going = [name for name in way_out.names(policies) if not way_out.supported(release, way_out.program(read(site / "modules" / name / MANIFEST)))]
    if going:
        raise ValueError("This release has no way out for " + ", ".join(going) + ". Use a compatible release or retire "
                         "it first with remove-app --keep-data.")


def require_isolation():
    # Some engines silently ignore the isolated mode. Test the actual bridge
    # before stopping the portal or committing to an installation.
    network = "oiksys-check-" + secrets.token_hex(8)
    message = "Docker must support isolated internal bridges without a host gateway."
    try:
        subprocess.run(["docker", "network", "create", "--internal", "--opt", GATEWAY_MODE + "=isolated",
                        network], check=True, stdout=subprocess.DEVNULL)
    except subprocess.CalledProcessError as error:
        raise ValueError("Could not create a test network. " + message) from error
    try:
        pools = json.loads(subprocess.check_output([
            "docker", "network", "inspect", "-f", "{{json .IPAM.Config}}", network]))
        if not pools or any(pool.get("Gateway") for pool in pools):
            raise ValueError(message)
    finally:
        subprocess.run(["docker", "network", "rm", network], check=True, stdout=subprocess.DEVNULL)


def catalogue(site, revision, names, *, switching=False):
    try:
        routes = json.loads(subprocess.check_output([
            "docker", "run", "--rm", "--network=none", "-v", f"{site}:/site:ro",
            "oiksys-local:" + revision, "node", OPERATOR, "routes", "--private-outside"]))
    except (subprocess.CalledProcessError, ValueError) as error:
        if switching:
            raise incompatible(site, names) from error
        raise
    different = (set(names) ^ {route["id"] for route in routes}) | (set(names) ^ set(policy(site)))
    if different:
        if switching:
            raise incompatible(site, different)
        raise ValueError("Check the application manifest, route and allowed roles.")
    # The page of the keys of an application with a way out has an audience of its own.
    if len(routes) + sum("outside" in route for route in routes) > 128:
        raise ValueError("The portal signer supports at most 128 application audiences.")
    for route in routes:
        # The source download belongs to Caddy and is not in the portal's reserved list.
        if route["page"] and route["path"] == "source":
            raise ValueError("The server reserves /source/ for release downloads.")
    return routes


def server_files(source):
    if source.is_symlink() or not source.is_dir():
        raise ValueError(f"Expected a regular server directory at {str(source)!r}.")
    # Match the kit's bundleDigest order (JavaScript sorts UTF-16 code units).
    for file in sorted(source.iterdir(), key=lambda p: p.name.encode("utf-16-be")):
        mode = file.lstat().st_mode
        if stat.S_ISDIR(mode):
            yield from server_files(file)
        elif stat.S_ISREG(mode):
            yield file
        else:
            raise ValueError(f"Expected a regular file or directory at {str(file)!r}.")


def manifest_bytes(directory):
    source = directory / MANIFEST
    if not stat.S_ISREG(source.lstat().st_mode) or source.stat().st_size > 65536:
        raise ValueError(f"Expected a regular manifest up to 64 KiB at {str(source)!r}.")
    return source.read_bytes()


def digest(content, server):
    """Same framing as src/tool-registry.mjs, for exactly the files we install."""
    result = hashlib.sha256()

    def header(name, size):
        frame = json.dumps([name, size], ensure_ascii=False, separators=(",", ":"))
        result.update((frame + "\n").encode())

    header(MANIFEST, len(content))
    result.update(content)
    if only_card(content):
        if server.is_symlink() or server.exists():
            raise ValueError("This application is only its manifest. Take its server folder out.")
        return result.hexdigest()
    for file in server_files(server):
        header("server/" + file.relative_to(server).as_posix(), file.stat().st_size)
        with file.open("rb") as stream:
            while block := stream.read(1024 * 1024):
                result.update(block)
    if not (server / "index.mjs").is_file():
        raise ValueError("Expected server/index.mjs.")
    return result.hexdigest()


# What is not seen, or moves or erases what is beside it in a terminal: one character of each match. A label needs none of them, so what joins several
# emojis is here too, and an emoji only keeps, once, the one that gives it its colours. The rest are the ones that the portal refuses in a question
# (src/characters.mjs): of the lists of Unicode, Python only has the categories, and what is of no category of them is written here.
SELECTOR = "\ufe0e\ufe0f"
UNDRAWN = "\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2065\ufe00-\ufe0d\ufff0-\ufff8\U000e0000-\U000e0fff"


def hides(label):
    """The characters of a text that nobody would see, in their order."""
    found = []
    for at, letter in enumerate(label):
        before, after = label[at - 1:at], label[at + 1:at + 2]
        if letter in SELECTOR:
            own = before and (unicodedata.category(before) in ("So", "Sm", "Sk") or before in "\u203c\u2049\u2139\u3030\u303d"
                              or before in "0123456789#*" and letter == "\ufe0f" and after == "\u20e3")
        else:
            own = unicodedata.category(letter) not in ("Cc", "Cf", "Cs", "Zl", "Zp") and not re.match(f"[{UNDRAWN}]", letter)
        if not own:
            found.append(at)
    return found


def visible(label):
    """Older installations may still have terminal controls in their wording."""
    unseen = set(hides(label))
    return "".join(ascii(c)[1:-1] if at in unseen else c for at, c in enumerate(label))


def package_manifest(content):
    """What a package asks for, before any of it is printed. Only a package that is going to be added or to update another is
    refused here: the portal goes on reading what is already installed (devkit/modules/application.mjs)."""
    manifest = json.loads(content.decode("utf8"))
    if not isinstance(manifest, dict):
        raise ValueError("Expected an application manifest.")
    waiting, found = [manifest], set()
    while waiting:
        value = waiting.pop()
        if isinstance(value, dict):
            waiting.extend([*value, *value.values()])
        elif isinstance(value, list):
            waiting.extend(value)
        elif isinstance(value, str):
            found.update(value[at] for at in hides(value))
    if found:
        raise ValueError("The manifest has characters that are not seen or that change what is read: "
                         + ", ".join(f"U+{ord(letter):04X}" for letter in sorted(found)) + ". Ask whoever made the application to take them out.")
    return manifest


def review(directory):
    content = manifest_bytes(directory)
    manifest = package_manifest(content)
    print("Application pages share the portal origin and can act with the visitor's session.")
    print(way_out.TEXT["marked"])
    way_out.package_line(json.dumps({key: manifest.get(key) for key in ("nombre", "titulo", "version", "dueno")}))
    if way_out.declared(manifest):
        way_out.describe(manifest)
    try:
        describe_operations(read_keys(manifest), manifest)
    except (KeyError, TypeError, AttributeError, ValueError) as error:
        raise ValueError("Check the agent_operations in the manifest.") from error
    print("SHA-256", digest(content, directory / "server"))


def released_digest(state, revision, directory):
    """What comes with OikSys was reviewed with its commit, and the running release is that commit."""
    bundled = state / "release/deploy" / directory.resolve().name
    if not (bundled / MANIFEST).is_file():
        raise ValueError("This application does not come with the running release. "
                         "Supply --digest with the SHA-256 its reviewer recorded.")
    expected = digest(manifest_bytes(bundled), bundled / "server")
    if digest(manifest_bytes(directory), directory / "server") != expected:
        raise ValueError(f"These files are not the ones of the running release, {revision}. Use the checkout of that "
                         "commit. If this checkout is a newer release, run oiksys update first.")
    print(f"Application of the running release {revision}. SHA-256 {expected}")
    return expected


def only_card(content):
    """A program with an MCP of its own, or a bot, is only its manifest: what runs is of the release (docs/contracts/oiksys-outside-mcp-v1.md)."""
    manifest = json.loads(content)
    return isinstance(manifest, dict) and isinstance(manifest.get("servidor"), dict) and way_out.is_card(manifest)


def copy_server(source, target):
    for file in server_files(source):
        destination = target / file.relative_to(source)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, destination)
        destination.chmod(0o644)
    for directory, _, _ in os.walk(target):
        os.chmod(directory, 0o755)


def read_keys(manifest):
    return {op["id"] + "@" + op["version"]: op for op in manifest.get("agent_operations", [])}


def describe_read(key, op):
    text = way_out.TEXT
    fields = op["output"]["fields"]
    count = op["output"]["maxItems"]
    one = "client" in op["input"] and not op["input"]["client"].get("optional")
    scope = text["ofPerson"] if not op["por_cliente"] else text["oneClient"] if one else text["allClients"]
    rows = text["oneRow"] if count == 1 else text["rows"].format(count=count)
    limits = [text["fieldLength"].format(field=name, limit=spec["maxLength"])
              for name, spec in fields.items() if spec["type"] == "string"]
    nullable = [name for name, spec in fields.items() if spec.get("nullable")]
    statuses = [text["statuses"][status] for status in op["output"]["statuses"]]
    way_out.package_line(text["read"].format(purpose=visible(op["purpose"]), key=key))
    way_out.package_line(f"  {scope} {rows}")
    for name, said in input_help(op["input"]):
        way_out.package_line(text["changeHelp"].format(name=name, help=visible(said)))
    way_out.package_line(text["fields" if op["por_cliente"] else "ownFields"].format(fields=", ".join(fields), limits=", ".join(limits) or text["noText"]))
    outside = [name for name, spec in fields.items() if spec.get("outside")]
    if outside:
        way_out.package_line(text["outsideFields"].format(fields=", ".join(outside)))
    way_out.package_line(text["nullable"].format(fields=", ".join(nullable)) if nullable else text["required"])
    way_out.package_line(text["responses"].format(statuses=", ".join(statuses)))
    way_out.package_line(text["readFrom"].format(path=op["path"], data=text["personal"] if op["datos_personales"] else text["notPersonal"]))


def describe_search(key, op):
    """The search of the portal for an agent looks here too (docs/contracts/oiksys-agent-search-v1.md)."""
    text = way_out.TEXT
    way_out.package_line(text["search"].format(purpose=visible(op["purpose"]), key=key))
    way_out.package_line(text["searchHow"])
    way_out.package_line(text["readFrom"].format(path=op["path"], data=text["personal"] if op["datos_personales"] else text["notPersonal"]))


def describe_rows(key, op):
    """The lines an application sends to Inicio or the company record."""
    text = way_out.TEXT
    activity = op["tipo"] == "activity"
    way_out.package_line(text["activity" if activity else "home"].format(purpose=visible(op["purpose"]), key=key))
    way_out.package_line(text["activityHow" if activity else "homeHow"])
    way_out.package_line(text["readFrom"].format(path=op["path"], data=text["personal"] if op["datos_personales"] else text["notPersonal"]))
    if "salida" in op:
        way_out.package_line(text["homeLeaves"])
        for route in ([op["salida"]] if activity else op["salida"]):
            way_out.package_line(f"      {route['metodo']} {route['ruta']} {route['query']}")


def input_names(fields):
    """What the agent says, with what each list has inside."""
    return ", ".join(name + (f" ({input_names(spec['fields'])})" if spec["type"] == "list" else "") for name, spec in fields.items())


def input_help(fields):
    """What the package tells the agent of each name. It is read before installing, as anything that an agent reads."""
    for name, spec in fields.items():
        if "help" in spec:
            yield name, spec["help"]
        if spec["type"] == "list":
            yield from input_help(spec["fields"])


def describe_change(key, op, manifest):
    """A change that an agent only prepares (docs/contracts/oiksys-proposals-v1.md): what it needs, what leaves, and that it cannot be undone."""
    text = way_out.TEXT
    action = op["permisos"][0].split(":")[1]
    way_out.package_line(text["change"].format(purpose=visible(op["purpose"]), key=key))
    way_out.package_line(text["changeYes"].format(label=visible(manifest["acceso"]["acciones"][action]), action=action))
    way_out.package_line(text["changeAsks"].format(inputs=input_names(op["input"]), data=text["personal"] if op["datos_personales"] else text["notPersonal"]))
    for name, said in input_help(op["input"]):
        way_out.package_line(text["changeHelp"].format(name=name, help=visible(said)))
    way_out.package_line(text["changeShows"].format(shows=", ".join(text["shows"][what] for what in op["shows"]), count=op["maxItems"]))
    if key == "mail.reply@1":
        way_out.package_line(text["mailReply" if op.get("smtp") == 465 else "mailDraft"])
    elif key == "mail.write@1":
        way_out.package_line(text["mailWrite"])
    elif "mcp" in op:
        way_out.package_line(text["mcpSay"].format(program=visible(manifest["servidor"]["mcp"]["programa"])))
    elif way_out.is_bot(manifest):
        way_out.package_line(text["botSay"].format(program=visible(manifest["servidor"]["bot"]["programa"])))
    elif op["leaves"]:
        way_out.package_line(text["changeLeaves"].format(program=visible(manifest["servidor"]["salida"]["programa"])))
        for when, title in (("prepare", "changePrepare"), ("do", "changeDo")):
            way_out.package_line(text[title])
            for route in op["salida"][when]:
                detail = route["query"] if "query" in route else ", ".join(route["campos"])
                way_out.package_line(f"      {route['metodo']} {route['ruta']} {detail}".rstrip())
    else:
        way_out.package_line(text["changeStays"])
    if op["undo"] is False:
        way_out.package_line(text["changeNoUndo"])
    way_out.package_line(text["changeCheck"].format(prepare=op["prepare"], do=op["do"], check=op["check"]))


def describe_operations(operations, manifest, previous=None, before=None):
    """What an agent can ask for, new or changed. `previous` and `before`, the operations and the manifest that are installed."""
    text = way_out.TEXT

    def describe(key, op, whole):
        if op["tipo"] == "accion":
            describe_change(key, op, whole)
        else:
            {"busqueda": describe_search, "inicio": describe_rows, "activity": describe_rows}.get(op["tipo"], describe_read)(key, op)

    for key, op in operations.items():
        if previous and key in previous:
            print(text["beforeRead"])
            describe(key, previous[key], before)
            print(text["afterRead"])
        describe(key, op, manifest)
    kinds = {op["tipo"] for op in operations.values()}
    for kind, line in (("lectura", "optIn"), ("busqueda", "searchOptIn"), ("inicio", "homeOptIn"), ("activity", "activityOptIn"), ("accion", "changeOptIn")):
        if kind in kinds:
            print(text[line], flush=True)


def prepare_reads(policy, manifest, previous=None):
    """One installation identity per read. Never revive a removed, changed or reinstalled grant."""
    old, instances, changed = read_keys(previous or {}), policy.get("read_instances", {}), {}
    current = read_keys(manifest)
    if not old.keys() <= current.keys():
        raise ValueError("The package must keep the same manifest including existing agent reads.")
    for key, op in current.items():
        if old.get(key) != op or key not in instances:
            changed[key] = op
            instances[key] = secrets.token_hex(16)
    if current:
        policy["read_instances"] = instances
    return changed


def label_key(label):
    return " ".join(unicodedata.normalize("NFKC", label).casefold().split())


def distinct_labels(actions):
    labels = {label_key(label) for label in actions.values()}
    if len(labels) != len(actions):
        raise ValueError(way_out.TEXT["duplicate"])


class Presentation(NamedTuple):
    texts: list[str]
    places: list[str]
    steps_changed: bool


def presentation_changes(previous, kept):
    """Set aside only display text and newly declared places. Existing endpoints stay in the comparison."""
    text, lines = way_out.TEXT, []
    for field in ("titulo", "descripcion"):
        if previous[field] != kept[field]:
            lines.append(text[field].format(before=visible(previous[field]), after=kept[field]))
            kept[field] = previous[field]

    # The words of what it keeps. Where, whether it is of people and for how long stay in the comparison.
    keeps, now = previous["datos_propios"], kept["datos_propios"]
    if keeps and now and keeps["que"] != now["que"]:
        lines.append(text["que"].format(before=visible(keeps["que"]), after=now["que"]))
        now["que"] = keeps["que"]

    before, after = way_out.key(previous), way_out.key(kept)
    steps_changed = "pasos" in before and "pasos" in after and before["pasos"] != after["pasos"]
    if steps_changed:
        after["pasos"] = before["pasos"]

    ui = kept["interfaz"]
    places = [key for key in ("inicio", "cliente") if key in ui and key not in previous["interfaz"]]
    # Only the read that the search asks for. Any other action there is still reserved.
    if ui.get("busqueda") == ["leer"] and "busqueda" not in previous["interfaz"]:
        places.append("busqueda")
    if places:
        if not ui["menu"] or "leer" not in kept["acceso"]["acciones"]:
            raise ValueError(text["needsPage"])
        for key in places:
            del ui[key]
    return Presentation(lines, places, steps_changed)


def additions(previous, manifest):
    """Set aside new requests and wording changes. The remaining declarations must still match in order."""
    kept = deepcopy(manifest)
    kept["version"] = previous["version"]
    changes = presentation_changes(previous, kept)
    # prepare_reads compares every versioned operation independently, after validation.
    if "agent_operations" in previous:
        kept["agent_operations"] = previous["agent_operations"]
    else:
        kept.pop("agent_operations", None)
    actions, old_actions = kept["acceso"]["acciones"], previous["acceso"]["acciones"]
    distinct_labels(actions)
    new = {key: actions.pop(key) for key in list(actions) if key not in old_actions}
    same = "The package must keep the same manifest apart from version, display text, new places, new actions, agent reads and new ways out."
    if list(actions) != list(old_actions):
        raise ValueError(same)
    for key, label in actions.items():
        if old_actions[key] != label:
            changes.texts.append(way_out.TEXT["rename"].format(action=key, before=visible(old_actions[key]), after=label))
    actions.update(old_actions)
    if way_out.is_mcp(previous) and way_out.is_mcp(kept) and kept["servidor"]["mcp"] != previous["servidor"]["mcp"]:
        # Whoever installs reads all of it again. Each action is still accepted in the portal, by what the program says of it.
        changes.texts.extend(way_out.mcp_lines(manifest))
        kept["servidor"]["mcp"] = previous["servidor"]["mcp"]
    if way_out.is_bot(previous) and way_out.is_bot(kept) and kept["servidor"]["bot"] != previous["servidor"]["bot"]:
        changes.texts.extend([*way_out.bot_lines(manifest), *manifest["servidor"]["bot"]["steps"]])
        kept["servidor"]["bot"] = previous["servidor"]["bot"]
    before = previous["servidor"].get("salida")
    routes = []
    if "salida" in kept["servidor"]:
        if not before:
            routes = kept["servidor"].pop("salida")["rutas"]
        else:
            # First match wins, so a new rule can only follow all the old ones.
            rules = kept["servidor"]["salida"]["rutas"]
            for old, rule in zip(before["rutas"], rules):
                fields = rule.get("campos", {})
                extra = {key: fields.pop(key) for key in list(fields) if key not in old.get("campos", {})}
                if list(fields) != list(old.get("campos", {})):
                    raise ValueError(same)
                if extra:
                    routes.append({**rule, "campos": extra})
            count = len(before["rutas"])
            routes.extend(rules[count:])
            del rules[count:]
    if kept != previous:
        raise ValueError(same)
    return new, routes, changes


def confirm_update(manifest, address, actions, routes, reads, changes, previous, *, private_ip=None):
    text = way_out.TEXT
    way_out.package_line(text["update"].format(name=manifest["titulo"], version=manifest["version"]))
    for line in changes.texts:
        way_out.package_line(line)
    first_outside = way_out.declared(previous) is None
    steps = way_out.key(manifest).get("pasos", [])
    if changes.steps_changed:
        print(text["oldSteps"])
        way_out.describe_steps(map(visible, way_out.key(previous)["pasos"]))
        print(text["newSteps"])
        way_out.describe_steps(steps)
    for place in changes.places:
        way_out.package_line(text[place].format(path=f"/api{manifest['ruta']}v1/buscar" if place == "busqueda" else manifest["interfaz"][place]))
    if "inicio" in changes.places:
        print(text["finish"])
        if manifest["nombre"] == "plane-tasks":
            print(text["proposals"])
    if changes.places:
        way_out.package_line(text["placeAccess"].format(label=manifest["acceso"]["acciones"]["leer"]))
        print(text["fixedPlace"])
    for key, label in actions.items():
        way_out.package_line(text["action"].format(label=label, action=key))
    if actions:
        print(text["grant"])
    describe_operations(reads, manifest, read_keys(previous), previous)
    if routes:
        way_out.describe(manifest, address, routes, include_steps=first_outside, private_ip=private_ip)
        if any(action not in actions for rule in routes
               for action in ([rule["accion"]] if "accion" in rule else rule["campos"].values())):
            print(text["existing"])
    print(text["marked"])
    print(text["pause"])
    print(text["summary"].format(actions=len(actions), places=len(changes.places), texts=len(changes.texts),
                                 steps=len(steps) if first_outside or changes.steps_changed else 0,
                                 reads=sum(op["tipo"] != "accion" for op in reads.values()),
                                 changes=sum(op["tipo"] == "accion" for op in reads.values()), routes=len(routes)))
    if not agreed(text["confirm"]):
        raise ValueError(text["cancelled"])


def agreed(question):
    """Only a «sí» written at a terminal."""
    try:
        return sys.stdin.isatty() and sys.stdout.isatty() and input(question).strip().casefold() in ("sí", "si")
    except EOFError:
        return False


def prepare(state, revision, args, *, release=None, pending=None, before=None):
    """Check a complete candidate before interrupting any running service.

    With an update of the portal: the release that comes, a folder for this application, and the one prepared just before,
    whose site already has its changes.
    """
    release, pending = release or state / "release", pending or state / CHANGE
    require_support(release, state / "site", removing=args.id if args.action == "remove-app" else None)
    time_zone(state / "site")
    if pending.exists():
        shutil.rmtree(pending)
    pending.mkdir()
    site = pending / "site"
    shutil.copytree((before or state) / "site", site)
    roles = read(site / "roles.json")
    policies = roles.setdefault("applications", {})
    names = installed(state)
    if set(names) != set(policies):
        raise ValueError("Check the installed applications against roles.json.")
    adding, updating = args.action == "add-app", args.action == "update-app"
    if adding:
        eligible = [role["id"] for role in roles["roles"] if role["id"] != "client"]
        if len(set(args.roles)) != len(args.roles) or not set(args.roles) <= set(eligible):
            raise ValueError("Choose each role once from " + ", ".join(eligible) + ".")
    if adding or updating:
        if args.digest is None:
            args.digest = released_digest(state, revision, args.directory)
        content = manifest_bytes(args.directory)
        package = pending / "package"
        package.mkdir()
        card = only_card(content)
        if not card:
            copy_server(args.directory / "server", package / "server")
        if digest(content, (args.directory if card else package) / "server") != args.digest:
            raise ValueError("Package differs from the reviewed SHA-256 digest. Check with the reviewer.")
        manifest = package_manifest(content)
        name = manifest.get("nombre")
        if not isinstance(name, str) or not re.fullmatch("[a-z][a-z0-9-]{1,30}[a-z0-9]", name):
            raise ValueError("Check the application name.")
        module = site / "modules" / name
        if updating and (name != args.id or name not in policies):
            raise ValueError("Choose an installed application matching the package name.")
        if adding and (name in policies or module.exists()):
            raise ValueError("This name already belongs to an application.")
        accepted, private_ip = way_out.accept(manifest, args.outside, read(state / "settings.json")["LAB"] == "1",
                                              release, private_outside=args.private_outside, current=policies.get(name, {}),
                                              sign_in=getattr(args, "sign_in", None), mail_servers=getattr(args, "mail", None), state=state)
        if updating:
            previous, policy_before = read(module / MANIFEST), deepcopy(policies[name])
            address = accepted.get("outside")
            if address and "outside" not in policies[name]:
                if (state / way_out.KEEP / name).exists() or (way_out.KEYS / name).exists():
                    raise ValueError(way_out.TEXT["oldKeys"])
                policies[name].update(accepted)
                store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
            store(pending / "original.json", manifest_bytes(module))
            store(module / MANIFEST, content)
            route = next(row for row in catalogue(site, revision, names) if row["id"] == name)
            if previous["titulo"] != manifest["titulo"] and any(
                    label_key(read(site / "modules" / other / MANIFEST)["titulo"]) == label_key(manifest["titulo"])
                    for other in names if other != name):
                raise ValueError(way_out.TEXT["sameTitle"])
            actions, routes, changes = additions(previous, manifest)
            fresh = accepted.get("mail", [])[len(policy_before.get("mail", [])):]
            if fresh and address == policy_before.get("outside"):
                policies[name]["mail"] = accepted["mail"]
                store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
                # The names and the servers are checked with the package, before whoever installs reads them.
                catalogue(site, revision, names)
                changes.texts.extend([*way_out.server_lines(fresh), way_out.TEXT["privateRoute"].format(ip=private_ip) if private_ip else way_out.TEXT["publicRoute"]])
            reads = prepare_reads(policies[name], manifest, previous)
            if reads:
                store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
            if actions or routes or reads or any(changes):
                confirm_update(manifest, address, actions, routes, reads, changes, previous, private_ip=private_ip)
                route["additions"] = {"actions": list(actions), "firstOutside": bool(address and way_out.declared(previous) is None),
                                      "policy": {key: value for key, value in policies[name].items() if policy_before.get(key) != value}}
            store(pending / "plan", json.dumps(route).encode())
            flush_filesystem(pending)
            return
        module.mkdir(parents=True)
        for directory in (module.parent, module):
            directory.chmod(0o755)
        store(module / MANIFEST, content)
        policies[name] = {"roles": args.roles, **accepted}
        names.append(name)
    else:
        name = args.id
        if name not in names:
            raise ValueError("Application not installed.")
        route = next(row for row in catalogue(site, revision, names) if row["id"] == name)
        del policies[name]
        names.remove(name)
        shutil.rmtree(site / "modules" / name)
    store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
    routes = catalogue(site, revision, names)
    if adding:
        distinct_labels(manifest["acceso"]["acciones"])
        reads = prepare_reads(policies[name], manifest)
        if reads or way_out.declared(manifest):
            print(way_out.TEXT["marked"])
        if reads:
            store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
            describe_operations(reads, manifest)
        route = next(row for row in routes if row["id"] == name)
        if manifest["datos_propios"] is not None:
            data = package / "data"
            data.mkdir()
            os.chown(data, 1000, 1000)
        store(package / "credential", secrets.token_hex(40).encode(), private=True)
        if "outside" in route:
            way_out.describe(manifest, route["outside"], private_ip=private_ip, sign_in=accepted.get("sign_in"),
                             mail=accepted.get("mail", []), listed=way_out.providers(release), own_pages=way_out.pages(release))
    # The name of the retired folder is chosen once: a change that is cut and resumed leaves one.
    store(pending / "plan", json.dumps({"id": name, "add": adding, "path": route["path"], "retired": name + "-" + secrets.token_hex(8),
                                        "page": route["page"], "digest": args.digest if adding else None}).encode())
    # The maintenance marker must never point to a partly written package.
    flush_filesystem(pending)


def intact_package(module, source, expected):
    try:
        content = manifest_bytes(module)
        return (digest(content, source / "server") == expected
                and re.fullmatch(b"[0-9a-f]{80}", (source / "credential").read_bytes()) is not None
                and (json.loads(content)["datos_propios"] is None or (source / "data").is_dir()))
    except (FileNotFoundError, NotADirectoryError, IsADirectoryError, ValueError):
        return False


def apply(state, compose, recovering=False):
    """Resume the same change after interruption. Never restart a withdrawn server."""
    pending = state / CHANGE
    plan = read(pending / "plan")
    name = plan["id"]
    root = state / "applications"
    root.mkdir(exist_ok=True)
    package = root / name
    module = state / "site/modules" / name
    if plan["add"]:
        source = package if package.exists() else pending / "package"
        descriptor = module if module.exists() else pending / "site/modules" / name
        if not intact_package(descriptor, source, plan.get("digest")):
            if not recovering:
                raise ValueError("Pending application failed its SHA-256 or storage check. "
                                 "Run oiksys start to cancel the installation.")
            # A cut can leave the package on either side of the rename. Use
            # the retirement path, even if the original add already stopped
            # the portal. Make this decision durable before changing anything.
            plan.update(add=False, cancelled=True)
            store(pending / "plan", json.dumps(plan).encode())
            flush_directory(pending)
    cancelled = plan.get("cancelled", False)
    stopped = pending / ("cancelled" if cancelled else "stopped")
    if cancelled:
        print(f"Cancelled installation of {name}. The package failed its SHA-256 or storage check.")
    if not stopped.exists():
        # Before the overlay exists the new application has never been live.
        retire = not plan["add"] and (not cancelled or (
            (state / OVERLAY).exists() and "app-" + name in read(state / OVERLAY)["services"]))
        overlay = read(state / OVERLAY) if (state / OVERLAY).exists() else {"services": {}}
        going = [way_out.service(name)] if way_out.service(name) in overlay["services"] else []
        leaves = bool(going) or "out-" + name in overlay.get("networks", {})
        targets = ["gateway-" + name, *going, "app-" + name] if retire else []
        compose("rm", "-sf", "proxy", "portal", *targets)
        if retire:
            compose("up", "-d", "--wait", "--wait-timeout", "180", "postgres")
            compose("run", "--rm", "--no-deps", "-T", "portal", "node", OPERATOR, "revoke", name)
            # Even a targeted Compose run can create every network of the old project.
            subprocess.run(["docker", "network", "rm", "--force", "oiksys_app-" + name, *(["oiksys_out-" + name] if leaves else [])], check=True)
        store(stopped, b"")
        flush_directory(pending)
    if plan["add"]:
        if not package.exists():
            # Nothing of an earlier application with this name is of this one.
            way_out.erase(state, name)
            (pending / "package").rename(package)
        if not module.exists():
            module.parent.mkdir(exist_ok=True)
            module.parent.chmod(0o755)
            (pending / "site/modules" / name).rename(module)
    else:
        retired = state / "retired"
        destination = retired / plan.get("retired", name + "-" + secrets.token_hex(8))
        if (package / "data").exists():
            retired.mkdir(exist_ok=True)
            (package / "data").rename(destination)
            print("Private data retained at", destination)
        # Written before it is erased, so a cut in between says it again and never loses it.
        for line in way_out.write_left(state, name, destination.with_name(destination.name + way_out.LEFT_FOLDER)):
            print(line)
        way_out.erase(state, name)
        for folder in (package, module):
            if folder.exists():
                shutil.rmtree(folder)
    # Only its entry. The rest may have changed since this was prepared, and stays as it is now.
    roles_file = state / "site/roles.json"
    roles = read(roles_file)
    policies = roles.setdefault("applications", {})
    if plan["add"]:
        policies.setdefault(name, policy(pending / "site")[name])
    else:
        # Also when it is cancelled: nothing of the candidate's site is read.
        policies.pop(name, None)
    store(roles_file, json.dumps(roles, ensure_ascii=False).encode())
    # Keep retired addresses closed even for guests and signed-out visitors.
    path = plan["path"]
    withdrawn = state / "caddy/withdrawn"
    withdrawn.mkdir(exist_ok=True)
    if plan["add"]:
        (withdrawn / (path + ".caddy")).unlink(missing_ok=True)
    else:
        pages = f" /{path} /{path}/*" if plan["page"] else ""
        store(withdrawn / (path + ".caddy"), (
            f"@withdrawn-{path} path /api/{path} /api/{path}/*{pages}\n"
            f"handle @withdrawn-{path} {{\n\trespond 404\n}}\n").encode())
    return name if plan["add"] else None


def stop_update(state, compose, route, door):
    name = route["id"]
    services = ["gateway-" + name, "app-" + name]
    if "additions" in route:
        # The portal and connector keep the catalogue in memory. The way out
        # binds the file itself, so replacing its name alone leaves the old rules.
        services.extend(["proxy", "portal"])
        if door:
            services.append("connector")
    # Even a code-only update tries a private copy. No new publication may point at it.
    if "outside" in route and way_out.service(name) in read(state / OVERLAY)["services"]:
        services.append(way_out.service(name))
    compose("rm", "-sf", *services)


def check_unused(compose, name, actions):
    """Nobody can write grants now. Even a dormant row must not become a live grant."""
    if not actions:
        return
    query = """
        SELECT NOT EXISTS (
          SELECT FROM (
            SELECT app, action FROM permisos_rol
            UNION ALL SELECT app, action FROM permisos_persona
            UNION ALL SELECT app, action FROM agent_grants
          ) grants WHERE app = :'app' AND action = ANY(string_to_array(:'actions', ','))
        );
    """
    result = compose("exec", "-T", "postgres", "psql", "-U", "bff", "-d", "bff", "-qAtX",
                     "-v", "ON_ERROR_STOP=1", "-v", "app=" + name, "-v", "actions=" + ",".join(actions),
                     "-f", "-", input=query, stdout=subprocess.PIPE, text=True)
    if result.stdout.strip() != "t":
        raise ValueError(way_out.TEXT["conflict"])


def probe_service(state, revision, app, url, timeout, expected):
    # Probe from a separate network peer, so a loopback-only listener also fails.
    with Path(__file__).with_name("probe.mjs").open("rb") as script:
        probe = subprocess.run([
            "docker", "run", "--rm", "-i", "--network=oiksys_" + app, "oiksys-local:" + revision,
            "node", "--input-type=module", "-", url,
            str(timeout * 1000), str(expected)], stdin=script)
    if probe.returncode:
        status(state)
        raise ValueError(f"{url} failed its health check.")


def take_package(state, pending, name):
    """Put the new package in the place of the installed one, which stays whole in `pending`. Nothing of it may be running."""
    current, candidate = state / "applications" / name, pending / "package"
    # Copy only after the last write. A failed startup may already have migrated /data.
    for item in ("credential", "data"):
        if (current / item).exists():
            subprocess.run(["cp", "-a", "--reflink=auto", current / item, candidate], check=True)
    current.rename(pending / "original")
    flush_directory(pending)
    flush_directory(current.parent)
    candidate.rename(current)


def give_package_back(state, pending, name):
    """The untouched package returns with its data, however far it had gone. It can be repeated."""
    if (pending / "package").exists():
        # A failed data copy can leave no room to restart the original.
        shutil.rmtree(pending / "package")
    current, previous = state / "applications" / name, pending / "original"
    if previous.exists():
        if current.exists():
            current.rename(pending / "failed")
        previous.rename(current)
    if (pending / "failed").exists():
        shutil.rmtree(pending / "failed")
    if (pending / "original.json").exists():
        (pending / "original.json").replace(state / "site/modules" / name / MANIFEST)


def put_policy(state, pending, route):
    """What the application adds to its entry in `roles.json`, over the file of now. Between the question and this somebody can have
    taken a role out of it, or let one in: the yes was not for undoing that."""
    file, new = state / "site/roles.json", pending / "site/roles.json"
    now = file.read_bytes()
    roles = json.loads(now)
    roles["applications"][route["id"]].update(route["additions"]["policy"])
    store(new, json.dumps(roles, ensure_ascii=False).encode())
    store(pending / "original-roles.json", now)
    flush_directory(pending)
    store(file, new.read_bytes())


def take_policy_back(state, pending, route):
    """The file as it was or, if somebody has changed it since then, only without what was added. It can be repeated."""
    file, original = state / "site/roles.json", pending / "original-roles.json"
    # A change that the release of before left halfway does not say what it added.
    added = route["additions"].get("policy", {}) if "additions" in route else {}
    if not original.exists():
        return
    if file.read_bytes() == (pending / "site/roles.json").read_bytes():
        original.replace(file)
        return
    now, before = read(file), read(original)["applications"]
    entry = now.get("applications", {}).get(route["id"])
    if entry is None:
        return
    kept = {key: value for key, value in entry.items() if key not in added}
    kept.update({key: value for key, value in before[route["id"]].items() if key in added})
    if kept != entry:
        now["applications"][route["id"]] = kept
        store(file, json.dumps(now, ensure_ascii=False).encode())


def installed_digest(state, name):
    return digest(manifest_bytes(state / "site/modules" / name), state / "applications" / name / "server")


def bundled_digest(release, name):
    """The package that comes with that release, or None."""
    source = release / "deploy" / name
    return digest(manifest_bytes(source), source / "server") if (source / MANIFEST).is_file() else None


def changed(state, release):
    """The installed applications that come with that release with another package."""
    return [name for name in sorted(installed(state)) if bundled_digest(release, name) not in (None, installed_digest(state, name))]


def choose_together(state, release):
    """The ones that change with the portal, said with both versions. Two of them stay as they are unless somebody says otherwise: one
    that is newer than what comes, which can have changed its data, and one that is not the package of a release that was here, which can
    have what the company did in it."""
    names, lines = [], []

    def number(version):
        return [int(part) for part in re.findall("[0-9]+", version)]

    for name in changed(state, release):
        old, new = (visible(str(read(folder / MANIFEST)["version"])) for folder in (state / "site/modules" / name, release / "deploy" / name))
        label = application_label(state / "site", name)
        ours = installed_digest(state, name) in [bundled_digest(state / folder, name) for folder in ("release", "previous")]
        lower = number(new) < number(old)
        if lower or not ours:
            print(way_out.TEXT["olderComes" if lower else "notOurs"].format(name=label, old=old, new=new))
            if not agreed(way_out.TEXT["goBack" if lower else "replace"].format(old=old, new=new)):
                print(way_out.TEXT["stays"].format(name=label, old=old))
                continue
        names.append(name)
        lines.append(way_out.TEXT["fromTo" if old != new else "sameVersion"].format(name=label, old=old, new=new))
    if names:
        print("\n".join([way_out.TEXT["together"], *lines]), flush=True)
    return names


def can_return(state, release, revision, names):
    """Whether the portal that is leaving can read these applications as they will be. It is what `rollback` asks it afterwards."""
    with tempfile.TemporaryDirectory(dir=state) as folder:
        site = Path(folder) / "site"
        shutil.copytree(state / "site", site)
        roles = read(site / "roles.json")
        try:
            for name in names:
                file, content = site / "modules" / name / MANIFEST, manifest_bytes(release / "deploy" / name)
                prepare_reads(roles["applications"][name], json.loads(content), read(file))
                store(file, content)
            store(site / "roles.json", json.dumps(roles, ensure_ascii=False).encode())
            catalogue(site, revision, installed(state), switching=True)
        except ValueError:
            return False
    return True


def forget_together(state):
    """What an order prepared, if it died before it closed anything. Nobody else asked for it, and what it was prepared from may have
    changed. Whoever calls this has seen that no change is halfway. Says whether there was something."""
    root = state / TOGETHER
    if not root.exists():
        return False
    (root / "order").unlink(missing_ok=True)
    shutil.rmtree(root, ignore_errors=True)
    return True


def prepare_together(state, release, revision, names, compose):
    """Check and ask everything while the company is open. The list is written at the end: without it there is nothing to do."""
    root, before = state / TOGETHER, None
    if root.exists():
        shutil.rmtree(root)
    root.mkdir()
    for name in names:
        source, pending = release / "deploy" / name, root / name
        # It was reviewed with the commit of the release that comes.
        args = SimpleNamespace(action="update-app", id=name, directory=source, outside=None, private_outside=False,
                               digest=digest(manifest_bytes(source), source / "server"))
        try:
            prepare(state, revision, args, release=release, pending=pending, before=before)
            # It is looked at again once nobody can write. A company that is stopped waits for that one.
            with suppress(subprocess.CalledProcessError):
                check_unused(compose, name, read(pending / "plan").get("additions", {}).get("actions"))
        except ValueError as error:
            raise ValueError(way_out.TEXT["togetherStops"].format(name=application_label(state / "site", name), problem=error)) from error
        before = pending
    store(root / "order", json.dumps(names).encode())
    flush_filesystem(root)


def together(state):
    """What was prepared to change with the portal, in its order: the folder of each application and its route."""
    root = state / TOGETHER
    if not (root / "order").exists():
        return []
    return [(root / name, read(root / name / "plan")) for name in read(root / "order")]


def take_together(state):
    """With the company closed. The files of the site are the ones of a change alone, one after another."""
    for pending, route in together(state):
        take_package(state, pending, route["id"])
        module = Path("site/modules") / route["id"] / MANIFEST
        store(state / module, (pending / module).read_bytes())
        if "additions" in route:
            put_policy(state, pending, route)
    flush_filesystem(state)


def give_together_back(state):
    """Before the previous release returns, so that a cut in between finds the mark of that release and repeats this."""
    for pending, route in reversed(together(state)):
        give_package_back(state, pending, route["id"])
        take_policy_back(state, pending, route)
    flush_filesystem(state)


def trials(state):
    """What goes out and has to answer without looking at anybody's account: its mark, and the service that is told. A program that is only
    its card is tried whole, as in `try_update`."""
    for pending, route in together(state):
        name = route["id"]
        card = only_card((pending / "site/modules" / name / MANIFEST).read_bytes())
        if "outside" in route and ("additions" in route or card):
            yield state / way_out.KEEP / name / ".trial", "app-" + name if card else way_out.service(name)


def start_together(state, compose):
    """The new servers start beside the accounts, which take longer. Their gateways stay closed, so nobody reaches them."""
    services = ["app-" + route["id"] for _, route in together(state)]
    for mark, service in trials(state):
        store(mark, b"")
        flush_directory(mark.parent)
        services.append(service)
    compose("up", "-d", "--no-deps", *dict.fromkeys(services))


def check_together(state, revision, compose):
    """Before the portal reads the new catalogue. After this, only the gateways are missing. All at once: the company is closed meanwhile."""
    tried, probes = list(trials(state)), []
    for _, route in together(state):
        name = route["id"]
        check_unused(compose, name, route.get("additions", {}).get("actions"))
        probes.append(("app-" + name, f"http://app-{name}:8080{route['health']}", route["timeout"], 200))
    # The way out must answer on the private network and refuse an unsigned request.
    probes += [("app-" + mark.parent.name, "http://way-out:8082/_account", 5, 401) for mark, _ in tried]
    with ThreadPoolExecutor(len(probes)) as pool:
        list(pool.map(lambda probe: probe_service(state, revision, *probe), probes))
    if tried:
        # Its trial ends here, with nothing to finish. It starts again in earnest when its application opens, once the release is confirmed.
        services = [service for _, service in tried]
        compose("kill", *services)
        compose("rm", "-f", *services)


def end_together(state):
    """Confirmed or given back: nothing is on trial any more. The names of the applications that it had."""
    for mark, _ in trials(state):
        if mark.exists():
            mark.unlink()
            flush_directory(mark.parent)
    names = [route["id"] for _, route in together(state)]
    # The list goes first: a folder half removed has nothing to say.
    (state / TOGETHER / "order").unlink(missing_ok=True)
    shutil.rmtree(state / TOGETHER, ignore_errors=True)
    return names


def try_update(state, revision, compose, door):
    """Keep the original offline and the candidate out of public routing until it answers."""
    pending = state / CHANGE
    route = read(pending / "plan")
    name = route["id"]
    app = "app-" + name
    stop_update(state, compose, route, door)
    if "additions" in route:
        check_unused(compose, name, route["additions"]["actions"])
    take_package(state, pending, name)
    module = Path("site/modules") / name / MANIFEST
    if "additions" in route:
        store(state / module, (pending / module).read_bytes())
        put_policy(state, pending, route)
        (state / "dist").rename(pending / "original-dist")
        flush_directory(pending)
        flush_directory(state)
        (pending / "pages/dist").rename(state / "dist")
        configure(state, revision, door)
    card = only_card((state / module).read_bytes())
    if card:
        # It is the application and its way out: it is tried without looking at anybody's account.
        store(state / module, (pending / module).read_bytes())
        folder = state / way_out.KEEP / name
        store(folder / ".trial", b"")
        flush_directory(folder)
    compose("up", "-d", "--no-deps", app)
    probe_service(state, revision, app, f"http://{app}:8080{route['health']}", route["timeout"], 200)
    if card:
        probe_service(state, revision, app, "http://way-out:8082/_account", 5, 401)
    if "additions" in route:
        # Load the new catalogue while the public listener is still down.
        compose("up", "-d", "--wait", "--wait-timeout", "120", "portal")
        if "outside" in route and not card:
            # The probe starts the real service, including its startup timer, with the gateway closed.
            folder = state / way_out.KEEP / name
            store(folder / ".trial", b"")
            flush_directory(folder)
            compose("up", "-d", "--no-deps", way_out.service(name))
            # The way out must answer on the private network and refuse an unsigned request.
            probe_service(state, revision, app, "http://way-out:8082/_account", 5, 401)
    else:
        store(state / module, (pending / module).read_bytes())
    # The first successful health response may follow a data migration.
    # Do not let the caller confirm or delete the original until it is durable.
    flush_filesystem(state)


def finish_update(state, compose, confirmed, revision, door):
    """An interruption before the private check commits always restores the untouched package."""
    pending = state / CHANGE
    route = read(pending / "plan")
    name = route["id"]
    if not confirmed:
        stop_update(state, compose, route, door)
        give_package_back(state, pending, name)
        if "additions" in route:
            take_policy_back(state, pending, route)
            if (pending / "original-dist").exists():
                if (state / "dist").exists():
                    shutil.rmtree(state / "dist")
                (pending / "original-dist").rename(state / "dist")
            if route["additions"]["firstOutside"]:
                subprocess.run(["docker", "network", "rm", "--force", "oiksys_out-" + name], check=True)
                way_out.erase(state, name)
            configure(state, revision, door)
        flush_filesystem(state)
    card = only_card((state / "site/modules" / name / MANIFEST).read_bytes())
    if "outside" in route and ("additions" in route or card):
        # A fresh start runs the first due round against the chosen data, also after repair.
        if confirmed:
            compose("rm", "-sf", "app-" + name if card else way_out.service(name))
        folder = state / way_out.KEEP / name
        if folder.exists():
            (folder / ".trial").unlink(missing_ok=True)
            flush_directory(folder)
    compose("up", "-d", "--no-deps", *services(state, name))
    if "additions" in route:
        if door:
            compose("up", "-d", "--no-deps", "connector")
        compose("up", "-d", "--wait", "--wait-timeout", "120", "proxy")
    return name


def identity(state, revision):
    folder = state / "identity"
    if not folder.exists():
        with tempfile.TemporaryDirectory(dir=state) as work:
            fresh = Path(work) / "identity"
            fresh.mkdir()
            os.chown(fresh, 1000, 1000)
            public = subprocess.check_output([
                "docker", "run", "--rm", "--network=none", "-v", f"{state}/site:/site:ro",
                "-v", f"{fresh}:/identity", "oiksys-local:" + revision, "node", OPERATOR, "key", "new"])
            store(fresh / "public.jwk", public)
            fresh.rename(folder)
    return folder


def configure(state, revision, door=None):
    """Only trusted, validated route fields enter Caddy or Compose. No package supplies deployment code."""
    # Also without applications: the portal takes its day from there, and does not start with a zone that does not exist.
    zone = time_zone(state / "site")
    agents.publish(state, door)
    names = installed(state)
    policies = policy(state / "site")
    applied = bool(names or policies)
    rules = state / "routes"
    if not applied:
        if rules.exists():
            shutil.rmtree(rules)
        if not door:
            (state / OVERLAY).unlink(missing_ok=True)
            if (state / "identity").exists():
                shutil.rmtree(state / "identity")
            return []
    routes = []
    if applied:
        require_support(state / "release", state / "site")
        routes = catalogue(state / "site", revision, names)
        rules.mkdir(exist_ok=True)
    keys = identity(state, revision)
    peers = {"proxy": ["proxy"]}
    credentials, networks, lines = {}, {}, []
    services = {"proxy": {"volumes": [f"{rules}:/etc/caddy/applications:ro"]}} if applied else {}
    if door:
        credentials[agents.SERVICE] = agents.configure(state, keys)
    else:
        (keys / "connections").unlink(missing_ok=True)
    for route in routes:
        name, path, timeout = route["id"], route["path"], route["timeout"]
        pages = f" /{path} /{path}/*" if route["page"] else ""
        # Before the application: whichever comes first in the file is the one that answers.
        if "outside" in route:
            lines.append(f"import key {name} {path}\n")
        lines.append(f"import application {name} {path} {route['health']} {timeout}{pages}\n")
        package = state / "applications" / name
        token = (package / "credential").read_bytes()
        if not re.fullmatch(b"[0-9a-f]{80}", token):
            raise ValueError("Invalid service credential.")
        credentials[name] = {"token_sha256": hashlib.sha256(token).hexdigest(), "apps": [name]}
        app, gateway = "app-" + name, "gateway-" + name
        peers[name] = [gateway]
        networks[app] = {"internal": True, "driver_opts": {GATEWAY_MODE: "isolated"}}
        services[gateway] = {
            "extends": {"file": "application.yaml", "service": "gateway"},
            "environment": {"APP": app, "TIMEOUT": str(timeout) + "s", "HEALTH": route["health"]},
            "networks": {"front": {}, app: {"aliases": ["proxy"]}},
        }
        if "sign_in" in policies[name]:
            networks["out-" + name] = {}
            services[app] = way_out.configure(state, name, policies[name], app, keys,
                                              card=way_out.program(read(state / "site/modules" / name / MANIFEST)))
            services[app]["environment"]["TZ"] = zone
            continue
        mounts = [f"{package}/server:/server:ro", f"{package}/credential:/run/secrets/service:ro",
                  f"{keys}/public.jwk:/run/identity.jwk:ro"]
        if (package / "data").is_dir():
            mounts.append(f"{package}/data:/data")
        services[app] = {
            "extends": {"file": "application.yaml", "service": "application"},
            "environment": {"OIKSYS_APPLICATION": name, "OIKSYS_ORIGIN": "https://${PORTAL}", "TZ": zone},
            "networks": [app], "volumes": mounts,
        }
        if "outside" in route:
            services[app]["environment"]["OIKSYS_OUTSIDE"] = route["outside"]
            networks["out-" + name] = {}
            services[way_out.service(name)] = way_out.configure(
                state, name, policies[name], app, keys,
                mail=way_out.is_mail(read(state / "site/modules" / name / MANIFEST)))
            services[way_out.service(name)]["environment"]["TZ"] = zone
            # Only for the order of stopping: the application finishes first, with its way out still there.
            services[app]["depends_on"] = [way_out.service(name)]
    services["portal"] = {
        "environment": {"OIKSYS_IDENTITY_PEERS": json.dumps(peers), "OIKSYS_IDENTITY_KID": "installation",
                        "OIKSYS_IDENTITY_KEY_FILE": "/identity/signing",
                        "OIKSYS_PERMISOS_SERVICES_FILE": "/identity/services"},
        "volumes": [f"{keys}:/identity:ro"],
    }
    store(keys / "services", json.dumps(credentials).encode(), private=True)
    if applied:
        store(rules / "routes.caddy", "".join(lines).encode())
    store(state / OVERLAY, json.dumps({"networks": networks, "services": services}).encode())
    return routes
