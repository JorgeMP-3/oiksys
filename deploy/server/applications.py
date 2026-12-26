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

MANIFEST = "oiksys-modulo.json"
OPERATOR = "deploy/server/application.mjs"
OVERLAY = "applications.json"


def store(path, content, private=False):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        stream.write(content)
        os.fchmod(stream.fileno(), 0o400 if private else 0o644)
        if private:
            os.fchown(stream.fileno(), 1000, 1000)
        stream.flush()
        os.fsync(stream.fileno())
    Path(stream.name).replace(path)


def read(path):
    return json.loads(path.read_text())


def policy(site):
    return read(site / "roles.json").get("applications", {})


def installed(state):
    return [p.name for p in (state / "applications").glob("*")]


def require_support(release):
    if not (release / OPERATOR).is_file():
        raise ValueError("This release cannot host applications. Use a compatible release.")


def catalogue(site, revision, names):
    routes = json.loads(subprocess.check_output([
        "docker", "run", "--rm", "--network=none", "-v", f"{site}:/site:ro",
        "oiksys-local:" + revision, "node", OPERATOR, "routes"]))
    if set(names) != {route["id"] for route in routes} or set(names) != set(policy(site)):
        raise ValueError("Check the application manifest, route and allowed roles.")
    if len(routes) > 128:
        raise ValueError("The portal signer supports at most 128 application audiences.")
    for route in routes:
        # The source download belongs to Caddy and is not in the portal's reserved list.
        if route["page"] and route["path"] == "source":
            raise ValueError("The server reserves /source/ for release downloads.")
    return routes


def copy_server(source, target):
    if source.is_symlink() or not source.is_dir():
        raise ValueError("Expected a regular server directory.")
    target.mkdir(mode=0o755)
    target.chmod(0o755)
    for file in source.iterdir():
        mode = file.lstat().st_mode
        if stat.S_ISDIR(mode):
            copy_server(file, target / file.name)
        elif stat.S_ISREG(mode):
            shutil.copyfile(file, target / file.name)
            (target / file.name).chmod(0o644)
        else:
            raise ValueError("The server must contain only directories and regular files.")


def prepare(state, revision, args):
    """Check a complete candidate before interrupting any running service."""
    require_support(state / "release")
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
    adding = args.action == "add-app"
    if adding:
        source = args.directory / MANIFEST
        if not stat.S_ISREG(source.lstat().st_mode) or source.stat().st_size > 65536:
            raise ValueError("Expected a regular manifest up to 64 KiB.")
        content = source.read_bytes()
        manifest = json.loads(content.decode("utf8"))
        name = manifest.get("nombre") if isinstance(manifest, dict) else None
        if not isinstance(name, str) or not re.fullmatch("[a-z][a-z0-9-]{1,30}[a-z0-9]", name):
            raise ValueError("Check the application name.")
        module = site / "modules" / name
        if name in policies or module.exists():
            raise ValueError("This name already belongs to an application.")
        module.mkdir(parents=True)
        for directory in (module.parent, module):
            directory.chmod(0o755)
        store(module / MANIFEST, content)
        policies[name] = {"roles": args.roles}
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
        package = pending / "package"
        package.mkdir()
        copy_server(args.directory / "server", package / "server")
        if not (package / "server/index.mjs").is_file():
            raise ValueError("Expected server/index.mjs.")
        if manifest["datos_propios"] is not None:
            data = package / "data"
            data.mkdir()
            os.chown(data, 1000, 1000)
        store(package / "credential", secrets.token_hex(40).encode(), private=True)
    store(pending / "plan", json.dumps({"id": name, "add": adding, "path": route["path"],
                                        "page": route["page"]}).encode())


def apply(state, compose):
    """Resume the same change after interruption. Never restart a withdrawn server."""
    pending = state / ".application-change"
    plan = read(pending / "plan")
    name = plan["id"]
    root = state / "applications"
    root.mkdir(exist_ok=True)
    package = root / name
    module = state / "site/modules" / name
    if not (pending / "stopped").exists():
        targets = [] if plan["add"] else ["gateway-" + name, "app-" + name]
        compose("rm", "-sf", "proxy", "portal", *targets)
        if not plan["add"]:
            compose("up", "-d", "--wait", "--wait-timeout", "180", "postgres")
            compose("run", "--rm", "--no-deps", "-T", "portal", "node", OPERATOR, "revoke", name)
            # Even a targeted Compose run can create every network of the old project.
            subprocess.run(["docker", "network", "rm", "--force", "oiksys_app-" + name], check=True)
        store(pending / "stopped", b"")
    if plan["add"]:
        if not package.exists():
            (pending / "package").rename(package)
        if not module.exists():
            module.parent.mkdir(exist_ok=True)
            module.parent.chmod(0o755)
            (pending / "site/modules" / name).rename(module)
    else:
        if (package / "data").exists():
            retired = state / "retired"
            retired.mkdir(exist_ok=True)
            destination = retired / (name + "-" + secrets.token_hex(8))
            (package / "data").rename(destination)
            print("Private data retained at", destination)
        for folder in (package, module):
            if folder.exists():
                shutil.rmtree(folder)
    store(state / "site/roles.json", (pending / "site/roles.json").read_bytes())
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


def configure(state, revision):
    """Only trusted, validated route fields enter Caddy or Compose. No package supplies deployment code."""
    names = installed(state)
    if not names and not policy(state / "site"):
        (state / OVERLAY).unlink(missing_ok=True)
        for folder in (state / "routes", state / "identity"):
            if folder.exists():
                shutil.rmtree(folder)
        return []
    require_support(state / "release")
    routes = catalogue(state / "site", revision, names)
    keys = identity(state, revision)
    rules = state / "routes"
    rules.mkdir(exist_ok=True)
    peers = {"proxy": ["proxy"]}
    credentials, networks, lines = {}, {}, []
    services = {"proxy": {"volumes": [f"{rules}:/etc/caddy/applications:ro"]}}
    for route in routes:
        name, path, timeout = route["id"], route["path"], route["timeout"]
        pages = f" /{path} /{path}/*" if route["page"] else ""
        lines.append(f"import application {name} {path} {route['health']} {timeout}{pages}\n")
        package = state / "applications" / name
        token = (package / "credential").read_bytes()
        if not re.fullmatch(b"[0-9a-f]{80}", token):
            raise ValueError("Invalid service credential.")
        credentials[name] = {"token_sha256": hashlib.sha256(token).hexdigest(), "apps": [name]}
        app, gateway = "app-" + name, "gateway-" + name
        peers[name] = [gateway]
        networks[app] = {"internal": True}
        services[gateway] = {
            "extends": {"file": "application.yaml", "service": "gateway"},
            "environment": {"APP": app, "TIMEOUT": str(timeout) + "s", "HEALTH": route["health"]},
            "networks": {"front": {}, app: {"aliases": ["proxy"]}},
        }
        mounts = [f"{package}/server:/server:ro", f"{package}/credential:/run/secrets/service:ro",
                  f"{keys}/public.jwk:/run/identity.jwk:ro"]
        if (package / "data").is_dir():
            mounts.append(f"{package}/data:/data")
        services[app] = {
            "extends": {"file": "application.yaml", "service": "application"},
            "environment": {"OIKSYS_APPLICATION": name, "OIKSYS_ORIGIN": "https://${PORTAL}"},
            "networks": [app], "volumes": mounts,
        }
    services["portal"] = {
        "environment": {"OIKSYS_IDENTITY_PEERS": json.dumps(peers), "OIKSYS_IDENTITY_KID": "installation",
                        "OIKSYS_IDENTITY_KEY_FILE": "/identity/signing",
                        "OIKSYS_PERMISOS_SERVICES_FILE": "/identity/services"},
        "volumes": [f"{keys}:/identity:ro"],
    }
    store(keys / "services", json.dumps(credentials).encode(), private=True)
    store(rules / "routes.caddy", "".join(lines).encode())
    store(state / OVERLAY, json.dumps({"networks": networks, "services": services}).encode())
    return routes
