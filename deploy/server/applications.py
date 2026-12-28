"""Generate the private application services and proxy routes from the installed catalogue."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import subprocess
import tempfile
import zoneinfo
import agents
import way_out
from durable import flush_directory, flush_filesystem, store
import storage

MANIFEST = "oiksys-modulo.json"
OPERATOR = "deploy/server/application.mjs"
OVERLAY = "applications.json"
GATEWAY_MODE = "com.docker.network.bridge.gateway_mode_ipv4"
# Each application is another user of the system, and none is the one of the portal: what the kernel counts by user is
# not shared. The portal signs 128 at most.
USERS = range(20001, 20200)
PORTAL = 1000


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
    """What runs for one application: its gateway, itself and, if it goes out, its way out."""
    return ["gateway-" + name, "app-" + name, *([way_out.service(name)] if name in way_out.names(policy(state / "site")) else [])]


def installed(state):
    return [p.name for p in (state / "applications").glob("*")]


def user(package):
    """Whoever may read its credential."""
    return (package / "credential").stat().st_uid


def attach(state, name):
    image = state / "applications" / name / storage.IMAGE
    if image.is_file():
        storage.attach(name, image)


def detach(state):
    """With every application stopped, its data is a file like any other."""
    for name in installed(state):
        storage.detach(name)


def status(state):
    names = sorted(installed(state))
    for name in names:
        package = state / "applications" / name
        version = read(state / "site/modules" / name / MANIFEST)["version"]
        usage = storage.usage(name)
        if not (package / storage.IMAGE).exists():
            print(f"Application {name} keeps no data. Version {version}.")
        elif not usage:
            print(f"The data of application {name} is not available. Run oiksys start. Version {version}.")
        else:
            print(f"Application {name} uses {usage[0]} of the {usage[1]} MiB for its data. Version {version}.")
        container = "oiksys-app-" + name + "-1"
        result = subprocess.run(["docker", "inspect", "-f",
                                 "{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}", container],
                                capture_output=True, text=True)
        if result.returncode:
            print("  No container found. Run oiksys start.")
            continue
        if name in way_out.names(policy(state / "site")):
            way_out.status(name)
        phase, code, oom = result.stdout.split()
        if phase != "running":
            print(f"  {phase}, exit {code}." + (" Memory limit exceeded." if oom == "true" else ""))
            diagnostic = subprocess.run(["docker", "logs", "--tail", "1", container],
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            # The application can write there too. This is a terminal of the server's administrator.
            said = re.sub(r"[^ -~]+", " ", diagnostic.stdout).strip()[:120]
            if not diagnostic.returncode and said:
                print("  Last error, as the application tells it:", said)
    if names:
        print(f"Free on the installation filesystem: {shutil.disk_usage(state).free // 1024} KiB.")


def require_support(release, site=None):
    if not (release / OPERATOR).is_file():
        raise ValueError("This release cannot host applications. Use a compatible release or retire "
                         "the installed applications first with remove-app --keep-data.")
    going = way_out.names(policy(site)) if site else []
    if going and not way_out.supported(release):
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


def catalogue(site, revision, names):
    routes = json.loads(subprocess.check_output([
        "docker", "run", "--rm", "--network=none", "-v", f"{site}:/site:ro",
        "oiksys-local:" + revision, "node", OPERATOR, "routes"]))
    if set(names) != {route["id"] for route in routes} or set(names) != set(policy(site)):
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
    for file in server_files(server):
        header("server/" + file.relative_to(server).as_posix(), file.stat().st_size)
        with file.open("rb") as stream:
            while block := stream.read(1024 * 1024):
                result.update(block)
    if not (server / "index.mjs").is_file():
        raise ValueError("Expected server/index.mjs.")
    return result.hexdigest()


NOTICE = ("What an application receives, it may keep: what is written in it, and the names of the clients of whoever opens it. "
          "It cannot reach other applications, the session or the permissions. What this does not stop: "
          "docs/application-barrier.md.")


def review(directory):
    content = manifest_bytes(directory)
    manifest = json.loads(content.decode("utf8"))
    if not isinstance(manifest, dict):
        raise ValueError("Expected an application manifest.")
    print(NOTICE)
    print(json.dumps({key: manifest.get(key) for key in ("nombre", "titulo", "version", "dueno")}))
    if "salida" in manifest.get("servidor", {}):
        way_out.describe(manifest)
    print("SHA-256", digest(content, directory / "server"))


def copy_server(source, target):
    for file in server_files(source):
        destination = target / file.relative_to(source)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, destination)
        destination.chmod(0o644)
    for directory, _, _ in os.walk(target):
        os.chmod(directory, 0o755)


def prepare(state, revision, args):
    """Check a complete candidate before interrupting any running service."""
    require_support(state / "release", state / "site")
    time_zone(state / "site")
    pending = state / ".application-change"
    if pending.exists():
        shutil.rmtree(pending)
    pending.mkdir()
    site = pending / "site"
    shutil.copytree(state / "site", site)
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
    if adding:
        storage.require()
        amount = storage.size(args.data)
    if adding or updating:
        content = manifest_bytes(args.directory)
        package = pending / "package"
        package.mkdir()
        copy_server(args.directory / "server", package / "server")
        if digest(content, package / "server") != args.digest:
            raise ValueError("Package differs from the reviewed SHA-256 digest. Check with the reviewer.")
        manifest = json.loads(content.decode("utf8"))
        name = manifest.get("nombre") if isinstance(manifest, dict) else None
        if not isinstance(name, str) or not re.fullmatch("[a-z][a-z0-9-]{1,30}[a-z0-9]", name):
            raise ValueError("Check the application name.")
        module = site / "modules" / name
        if updating:
            if name != args.id or name not in policies:
                raise ValueError("Choose an installed application matching the package name.")
            previous = read(module / MANIFEST)
            # A correction cannot silently reinterpret grants, routes or stored records.
            if manifest != {**previous, "version": manifest.get("version")}:
                raise ValueError("The package must keep the same manifest apart from version.")
            store(pending / "original.json", manifest_bytes(module))
            store(module / MANIFEST, content)
            route = next(row for row in catalogue(site, revision, names) if row["id"] == name)
            store(pending / "plan", json.dumps(route).encode())
            flush_filesystem(pending)
            return
        if name in policies or module.exists():
            raise ValueError("This name already belongs to an application.")
        way_out.accept(manifest, args.outside, read(state / "settings.json")["LAB"] == "1", state / "release")
        module.mkdir(parents=True)
        for directory in (module.parent, module):
            directory.chmod(0o755)
        store(module / MANIFEST, content)
        policies[name] = {"roles": args.roles, **({"outside": args.outside} if args.outside else {})}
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
        route = next(row for row in routes if row["id"] == name)
        taken = {user(state / "applications" / other) for other in installed(state)}
        owner = next(number for number in USERS if number not in taken)
        if manifest["datos_propios"] is not None:
            storage.create(package / storage.IMAGE, amount, owner)
        store(package / "credential", secrets.token_hex(40).encode(), private=True, user=owner)
        if "outside" in route:
            way_out.may_read(package / "credential")
            way_out.describe(manifest, route["outside"])
    # The name of the retired disk is chosen once: a change that is cut and resumed leaves one.
    store(pending / "plan", json.dumps({"id": name, "add": adding, "path": route["path"], "retired": name + "-" + secrets.token_hex(8),
                                        "page": route["page"], "digest": args.digest if adding else None}).encode())
    # The maintenance marker must never point to a partly written package.
    flush_filesystem(pending)


def intact_package(module, source, expected):
    try:
        content = manifest_bytes(module)
        return (digest(content, source / "server") == expected
                and re.fullmatch(b"[0-9a-f]{80}", (source / "credential").read_bytes()) is not None
                and (json.loads(content)["datos_propios"] is None or (source / storage.IMAGE).is_file()))
    except (FileNotFoundError, NotADirectoryError, IsADirectoryError, ValueError):
        return False


def apply(state, compose, recovering=False):
    """Resume the same change after interruption. Never restart a withdrawn server."""
    pending = state / ".application-change"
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
    # Before the overlay exists the new application has never been live.
    lived = not cancelled or (state / OVERLAY).exists() and "app-" + name in read(state / OVERLAY)["services"]
    if not stopped.exists():
        retire = not plan["add"] and lived
        running = read(state / OVERLAY)["services"] if (state / OVERLAY).exists() else {}
        going = [way_out.service(name)] if way_out.service(name) in running else []
        targets = ["gateway-" + name, *going, "app-" + name] if retire else []
        compose("rm", "-sf", "proxy", "portal", *targets)
        if retire:
            compose("up", "-d", "--wait", "--wait-timeout", "180", "postgres")
            compose("run", "--rm", "--no-deps", "-T", "portal", "node", OPERATOR, "revoke", name)
            # Even a targeted Compose run can create every network of the old project.
            subprocess.run(["docker", "network", "rm", "--force", "oiksys_app-" + name, *(["oiksys_out-" + name] if going else [])], check=True)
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
        storage.detach(name, forget=True)
        retired = state / "retired"
        named = plan.get("retired", name + "-" + secrets.token_hex(8))
        # The room of one that has never run holds nothing.
        if lived and (package / storage.IMAGE).exists():
            retired.mkdir(exist_ok=True)
            destination = retired / (named + ".img")
            (package / storage.IMAGE).rename(destination)
            print("Private data retained at", destination)
        # Written before it is erased, so a cut in between says it again and never loses it.
        for line in way_out.write_left(state, name, retired / (named + way_out.LEFT_FOLDER)):
            print(line)
        way_out.erase(state, name)
        for folder in (package, module):
            if folder.exists():
                shutil.rmtree(folder)
    roles_file = state / "site/roles.json"
    if cancelled:
        # Do not rely on any of the candidate site's files during cancellation.
        roles = read(roles_file)
        roles.get("applications", {}).pop(name, None)
        store(roles_file, json.dumps(roles, ensure_ascii=False).encode())
    else:
        store(roles_file, (pending / "site/roles.json").read_bytes())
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


def try_update(state, revision, compose):
    """Keep the original offline and the candidate out of public routing until it answers."""
    pending = state / ".application-change"
    route = read(pending / "plan")
    name = route["id"]
    app = "app-" + name
    current, candidate = state / "applications" / name, pending / "package"
    compose("rm", "-sf", "gateway-" + name, app)
    storage.detach(name)
    # Copy only after the last write. A failed startup may already have migrated /data.
    for item in ("credential", storage.IMAGE):
        if (current / item).exists():
            subprocess.run(["cp", "-a", "--reflink=auto", current / item, candidate], check=True)
    current.rename(pending / "original")
    flush_directory(pending)
    flush_directory(current.parent)
    candidate.rename(current)
    attach(state, name)
    compose("up", "-d", "--no-deps", app)
    # Probe from a separate network peer, so a loopback-only listener also fails.
    with Path(__file__).with_name("probe.mjs").open("rb") as script:
        probe = subprocess.run([
            "docker", "run", "--rm", "-i", "--network=oiksys_" + app, "oiksys-local:" + revision,
            "node", "--input-type=module", "-", f"http://{app}:8080{route['health']}",
            str(route["timeout"] * 1000)], stdin=script)
    if probe.returncode:
        status(state)
        raise ValueError("The new application failed its health check.")
    module = Path("site/modules") / name / MANIFEST
    store(state / module, (pending / module).read_bytes())
    # The first successful health response may follow a data migration.
    # Do not let the caller confirm or delete the original until it is durable.
    flush_filesystem(state)


def grow(state, compose, name, amount):
    """More room for its data. Nobody else is interrupted."""
    if name not in installed(state) or not (state / "applications" / name / storage.IMAGE).is_file():
        raise ValueError("Choose an installed application that keeps data.")
    wanted, app = storage.size(amount), "app-" + name
    compose("stop", app)
    try:
        storage.detach(name)
        storage.grow(state / "applications" / name / storage.IMAGE, wanted)
        flush_filesystem(state)
    finally:
        attach(state, name)
        compose("up", "-d", "--no-deps", app)
    print(f"Application {name} has {storage.usage(name)[1]} MiB for its data.")


def finish_update(state, compose, confirmed):
    """An interruption before the private check commits always restores the untouched package."""
    pending = state / ".application-change"
    name = read(pending / "plan")["id"]
    app, gateway = "app-" + name, "gateway-" + name
    if not confirmed:
        compose("rm", "-sf", gateway, app)
        storage.detach(name)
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
        flush_filesystem(state)
        attach(state, name)
    compose("up", "-d", "--no-deps", app, gateway)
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
    applied = bool(names or policy(state / "site"))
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
        # Before the application: whichever comes first in the file is the one that answers.
        if "outside" in route:
            lines.append(f"import key {name} {path}\n")
        # The page is always the portal's. Without lists, a path that nobody has.
        lists = " ".join(route["lists"] or ["/_none"])
        lines.append(f"import application {name} {path} {route['health']} {timeout} {lists}\n")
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
        mounts = [f"{package}/server:/server:ro", f"{package}/credential:/run/secrets/service:ro",
                  f"{keys}/public.jwk:/run/identity.jwk:ro"]
        if (package / storage.IMAGE).is_file():
            mounts.append(f"{storage.MOUNTS / name}:/data")
        owner = user(package)
        services[app] = {
            "extends": {"file": "application.yaml", "service": "application"},
            "environment": {"OIKSYS_APPLICATION": name, "OIKSYS_ORIGIN": "https://${PORTAL}", "TZ": zone},
            "user": f"{owner}:{owner}", "networks": [app], "volumes": mounts,
        }
        if "outside" in route:
            services[app]["environment"]["OIKSYS_OUTSIDE"] = route["outside"]
            networks["out-" + name] = {}
            services[way_out.service(name)] = way_out.configure(state, name, route["outside"], app, keys)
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
